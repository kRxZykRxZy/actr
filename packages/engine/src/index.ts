/**
 * ACTR's deterministic, non-ML reconstruction engine.
 *
 * This engine resamples known pixels, follows coherent local edges and can
 * transfer conservative high-frequency residuals from similar patches in the
 * same image. Patch transfer is plausible texture reconstruction, not recovery
 * of provably lost scene information.
 */

export type UpscaleFactor = 2 | 3 | 4;

export interface EnhanceSettings {
  scale: UpscaleFactor;
  denoise: number;
  edgeStrength: number;
  detailStrength: number;
  sharpen: number;
  contrast: number;
  saturation: number;
}

export interface PixelImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface ImageAnalysis {
  width: number;
  height: number;
  meanLuminance: number;
  edgeDensity: number;
  textureEnergy: number;
}

export const DEFAULT_SETTINGS: EnhanceSettings = {
  scale: 2,
  denoise: 0.12,
  edgeStrength: 0.82,
  detailStrength: 0.12,
  sharpen: 0.22,
  contrast: 0.03,
  saturation: 0.02,
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const LINEAR_LUT = new Float32Array(256);
for (let i = 0; i < 256; i += 1) {
  const c = i / 255;
  LINEAR_LUT[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const toLinear = (v: number): number => LINEAR_LUT[clamp(Math.round(v), 0, 255)] ?? 0;
const toSrgb = (v: number): number => {
  const c = clamp(v, 0, 1);
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
};

function lanczosKernel(x: number): number {
  const a = Math.abs(x);
  if (a < 1e-7) return 1;
  if (a >= 3) return 0;
  const pix = Math.PI * a;
  return (Math.sin(pix) / pix) * (Math.sin(pix / 3) / (pix / 3));
}

function pixelIndex(x: number, y: number, width: number): number {
  return (y * width + x) * 4;
}

function readLuma(data: Uint8ClampedArray, width: number, height: number, x: number, y: number): number {
  const xx = clamp(x, 0, width - 1);
  const yy = clamp(y, 0, height - 1);
  const i = pixelIndex(xx, yy, width);
  return luma(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
}

function bilateralDenoise(image: PixelImage, amount: number): PixelImage {
  if (amount <= 0.001) return image;
  const { data, width, height } = image;
  const out = new Uint8ClampedArray(data.length);
  const rangeSigma = 18 + amount * 42;
  const rangeWeights = new Float32Array(195_076);
  const denominator = 2 * rangeSigma * rangeSigma;
  for (let d = 0; d < rangeWeights.length; d += 1) rangeWeights[d] = Math.exp(-d / denominator);
  const spatial = [
    [0.2780, 0.4868, 0.2780],
    [0.4868, 1, 0.4868],
    [0.2780, 0.4868, 0.2780],
  ];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const center = pixelIndex(x, y, width);
      const cr = data[center] ?? 0;
      const cg = data[center + 1] ?? 0;
      const cb = data[center + 2] ?? 0;
      let sumW = 0;
      let rr = 0;
      let gg = 0;
      let bb = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        const sy = clamp(y + oy, 0, height - 1);
        for (let ox = -1; ox <= 1; ox += 1) {
          const sx = clamp(x + ox, 0, width - 1);
          const si = pixelIndex(sx, sy, width);
          const dr = (data[si] ?? 0) - cr;
          const dg = (data[si + 1] ?? 0) - cg;
          const db = (data[si + 2] ?? 0) - cb;
          const distance = Math.min(195_075, dr * dr + dg * dg + db * db);
          const weight = (spatial[oy + 1]?.[ox + 1] ?? 0) * (rangeWeights[distance] ?? 0);
          sumW += weight;
          rr += (data[si] ?? 0) * weight;
          gg += (data[si + 1] ?? 0) * weight;
          bb += (data[si + 2] ?? 0) * weight;
        }
      }
      out[center] = clamp(cr * (1 - amount) + (rr / sumW) * amount, 0, 255);
      out[center + 1] = clamp(cg * (1 - amount) + (gg / sumW) * amount, 0, 255);
      out[center + 2] = clamp(cb * (1 - amount) + (bb / sumW) * amount, 0, 255);
      out[center + 3] = data[center + 3] ?? 255;
    }
  }
  return { data: out, width, height };
}

interface StructureMap {
  gx: Float32Array;
  gy: Float32Array;
  coherence: Float32Array;
  strength: Float32Array;
}

function buildStructureMap(image: PixelImage): StructureMap {
  const { data, width, height } = image;
  const size = width * height;
  const luminance = new Float32Array(size);
  const gx = new Float32Array(size);
  const gy = new Float32Array(size);
  const coherence = new Float32Array(size);
  const strength = new Float32Array(size);
  for (let i = 0, p = 0; i < size; i += 1, p += 4) {
    luminance[i] = luma(data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0);
  }
  const lum = (x: number, y: number): number => luminance[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)] ?? 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const topLeft = lum(x - 1, y - 1);
      const top = lum(x, y - 1);
      const topRight = lum(x + 1, y - 1);
      const left = lum(x - 1, y);
      const right = lum(x + 1, y);
      const bottomLeft = lum(x - 1, y + 1);
      const bottom = lum(x, y + 1);
      const bottomRight = lum(x + 1, y + 1);
      const index = y * width + x;
      gx[index] = (topRight + 2 * right + bottomRight - topLeft - 2 * left - bottomLeft) / 8;
      gy[index] = (bottomLeft + 2 * bottom + bottomRight - topLeft - 2 * top - topRight) / 8;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let jxx = 0;
      let jyy = 0;
      let jxy = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        const yy = clamp(y + oy, 0, height - 1) * width;
        for (let ox = -1; ox <= 1; ox += 1) {
          const i = yy + clamp(x + ox, 0, width - 1);
          const xg = gx[i] ?? 0;
          const yg = gy[i] ?? 0;
          jxx += xg * xg;
          jyy += yg * yg;
          jxy += xg * yg;
        }
      }
      const trace = jxx + jyy;
      const discriminant = Math.sqrt(Math.max(0, (jxx - jyy) ** 2 + 4 * jxy * jxy));
      const idx = y * width + x;
      coherence[idx] = trace > 1 ? discriminant / (trace + 1e-6) : 0;
      strength[idx] = Math.sqrt(trace / 9);
    }
  }
  return { gx, gy, coherence, strength };
}

const LANCZOS_PHASES = new Map<number, Array<{ weights: Float32Array }>>();
function getLanczosPhases(scale: number): Array<{ weights: Float32Array }> {
  const cached = LANCZOS_PHASES.get(scale);
  if (cached) return cached;
  const phases = Array.from({ length: scale }, (_, phase) => {
    const position = (phase + 0.5) / scale - 0.5;
    const fraction = position - Math.floor(position);
    const weights = new Float32Array(6);
    let total = 0;
    for (let i = 0; i < 6; i += 1) {
      const weight = lanczosKernel(fraction - (i - 2));
      weights[i] = weight;
      total += weight;
    }
    if (Math.abs(total) > 1e-7) for (let i = 0; i < 6; i += 1) weights[i] = (weights[i] ?? 0) / total;
    return { weights };
  });
  LANCZOS_PHASES.set(scale, phases);
  return phases;
}

function sampleLanczos(image: PixelImage, sx: number, sy: number, phaseX: number, phaseY: number, phases: Array<{ weights: Float32Array }>): [number, number, number, number] {
  const { data, width, height } = image;
  const xBase = Math.floor(sx);
  const yBase = Math.floor(sy);
  const wx = phases[phaseX]?.weights;
  const wy = phases[phaseY]?.weights;
  let sumW = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let yi = 0; yi < 6; yi += 1) {
    const y = yBase + yi - 2;
    if (y < 0 || y >= height) continue;
    const vertical = wy?.[yi] ?? 0;
    for (let xi = 0; xi < 6; xi += 1) {
      const x = xBase + xi - 2;
      if (x < 0 || x >= width) continue;
      const weight = vertical * (wx?.[xi] ?? 0);
      const i = (y * width + x) * 4;
      sumW += weight;
      r += toLinear(data[i] ?? 0) * weight;
      g += toLinear(data[i + 1] ?? 0) * weight;
      b += toLinear(data[i + 2] ?? 0) * weight;
      a += (data[i + 3] ?? 255) * weight;
    }
  }
  if (Math.abs(sumW) < 1e-7) {
    const i = pixelIndex(clamp(Math.round(sx), 0, width - 1), clamp(Math.round(sy), 0, height - 1), width);
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0, data[i + 3] ?? 255];
  }
  return [toSrgb(r / sumW), toSrgb(g / sumW), toSrgb(b / sumW), clamp(a / sumW, 0, 255)];
}

function sampleEdgeDirected(image: PixelImage, structure: StructureMap, sx: number, sy: number): [number, number, number, number] {
  const { data, width, height } = image;
  const cx = clamp(Math.round(sx), 0, width - 1);
  const cy = clamp(Math.round(sy), 0, height - 1);
  const center = cy * width + cx;
  const nx = structure.gx[center] ?? 0;
  const ny = structure.gy[center] ?? 0;
  const sigma = Math.max(12, Math.hypot(nx, ny) * 0.5);
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  let sumW = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let oy = 0; oy <= 1; oy += 1) {
    const y = y0 + oy;
    if (y < 0 || y >= height) continue;
    const dy = y - sy;
    for (let ox = 0; ox <= 1; ox += 1) {
      const x = x0 + ox;
      if (x < 0 || x >= width) continue;
      const dx = x - sx;
      const normalDistance = nx * dx + ny * dy;
      const weight = (1 / (1 + dx * dx + dy * dy)) / (1 + (normalDistance * normalDistance) / (sigma * sigma));
      const i = (y * width + x) * 4;
      sumW += weight;
      r += toLinear(data[i] ?? 0) * weight;
      g += toLinear(data[i + 1] ?? 0) * weight;
      b += toLinear(data[i + 2] ?? 0) * weight;
      a += (data[i + 3] ?? 255) * weight;
    }
  }
  if (sumW <= 1e-7) {
    const nearest = pixelIndex(clamp(Math.round(sx), 0, width - 1), clamp(Math.round(sy), 0, height - 1), width);
    return [data[nearest] ?? 0, data[nearest + 1] ?? 0, data[nearest + 2] ?? 0, data[nearest + 3] ?? 255];
  }
  return [toSrgb(r / sumW), toSrgb(g / sumW), toSrgb(b / sumW), clamp(a / sumW, 0, 255)];
}

interface Donor {
  x: number;
  y: number;
  confidence: number;
}

function buildSelfSimilarityDonors(image: PixelImage): { donors: Donor[]; columns: number; tile: number } {
  const { data, width, height } = image;
  const tile = 12;
  const columns = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const donors: Donor[] = new Array(columns * rows).fill(null).map(() => ({ x: 0, y: 0, confidence: 0 }));
  const radius = 12;
  const patch = 1;
  for (let ty = 0; ty < rows; ty += 1) {
    for (let tx = 0; tx < columns; tx += 1) {
      const cx = Math.min(width - 2, tx * tile + Math.floor(tile / 2));
      const cy = Math.min(height - 2, ty * tile + Math.floor(tile / 2));
      if (cx < 2 || cy < 2 || cx >= width - 2 || cy >= height - 2) continue;
      let textureEnergy = 0;
      for (let py = -1; py <= 1; py += 1) {
        for (let px = -1; px <= 1; px += 1) {
          textureEnergy += Math.abs(readLuma(data, width, height, cx + px, cy + py) - readLuma(data, width, height, cx + px + 1, cy + py));
        }
      }
      if (textureEnergy < 18) continue;
      let best = Number.POSITIVE_INFINITY;
      let bestX = cx;
      let bestY = cy;
      for (let oy = -radius; oy <= radius; oy += 3) {
        for (let ox = -radius; ox <= radius; ox += 3) {
          if (Math.abs(ox) + Math.abs(oy) < 8) continue;
          const qx = cx + ox;
          const qy = cy + oy;
          if (qx < 2 || qy < 2 || qx >= width - 2 || qy >= height - 2) continue;
          let cost = 0;
          let count = 0;
          for (let py = -patch; py <= patch; py += 1) {
            for (let px = -patch; px <= patch; px += 1) {
              const a = readLuma(data, width, height, cx + px, cy + py);
              const b = readLuma(data, width, height, qx + px, qy + py);
              const delta = a - b;
              cost += delta * delta;
              count += 1;
            }
          }
          const score = cost / count;
          if (score < best) {
            best = score;
            bestX = qx;
            bestY = qy;
          }
        }
      }
      const confidence = clamp(1 - best / 900, 0, 0.65) * clamp(textureEnergy / 90, 0, 1);
      donors[ty * columns + tx] = { x: bestX, y: bestY, confidence };
    }
  }
  return { donors, columns, tile };
}

function localHighPass(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, channel: number): number {
  const center = data[pixelIndex(x, y, width) + channel] ?? 0;
  let sum = 0;
  let count = 0;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      sum += data[pixelIndex(clamp(x + ox, 0, width - 1), clamp(y + oy, 0, height - 1), width) + channel] ?? 0;
      count += 1;
    }
  }
  return center - sum / count;
}

function sharpen(image: PixelImage, amount: number): PixelImage {
  if (amount <= 0.001) return image;
  const { data, width, height } = image;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = pixelIndex(x, y, width);
      for (let c = 0; c < 3; c += 1) {
        let blur = 0;
        let total = 0;
        for (let oy = -1; oy <= 1; oy += 1) {
          for (let ox = -1; ox <= 1; ox += 1) {
            const weight = ox === 0 && oy === 0 ? 4 : ox === 0 || oy === 0 ? 2 : 1;
            blur += (data[pixelIndex(clamp(x + ox, 0, width - 1), clamp(y + oy, 0, height - 1), width) + c] ?? 0) * weight;
            total += weight;
          }
        }
        const original = data[i + c] ?? 0;
        const high = original - blur / total;
        out[i + c] = clamp(original + high * amount, 0, 255);
      }
      out[i + 3] = data[i + 3] ?? 255;
    }
  }
  return { data: out, width, height };
}

export function analyzeImage(image: PixelImage): ImageAnalysis {
  validateImage(image);
  const { data, width, height } = image;
  const structure = buildStructureMap(image);
  let luminance = 0;
  let edgeCount = 0;
  let texture = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 50000)));
  let samples = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = pixelIndex(x, y, width);
      const idx = y * width + x;
      luminance += luma(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
      const strength = structure.strength[idx] ?? 0;
      if (strength > 16) edgeCount += 1;
      texture += Math.abs(readLuma(data, width, height, x, y) - readLuma(data, width, height, x + 1, y));
      samples += 1;
    }
  }
  return {
    width,
    height,
    meanLuminance: samples ? luminance / samples : 0,
    edgeDensity: samples ? edgeCount / samples : 0,
    textureEnergy: samples ? texture / samples : 0,
  };
}

function validateImage(image: PixelImage): void {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1) {
    throw new Error("Image dimensions must be positive integers.");
  }
  if (image.width * image.height > 4_000_000) {
    throw new Error("Source images are limited to 4 megapixels for this engine build.");
  }
  if (image.data.length !== image.width * image.height * 4) {
    throw new Error("RGBA pixel buffer length does not match image dimensions.");
  }
}

export function enhanceImage(source: PixelImage, settings: Partial<EnhanceSettings> = {}): PixelImage {
  validateImage(source);
  const options: EnhanceSettings = { ...DEFAULT_SETTINGS, ...settings };
  if (![2, 3, 4].includes(options.scale)) throw new Error("Scale must be 2, 3 or 4.");
  for (const [name, value] of Object.entries(options)) {
    if (name !== "scale" && (!Number.isFinite(value) || value < 0 || value > 1.2)) {
      throw new Error(`Invalid ${name} setting.`);
    }
  }
  const width = source.width * options.scale;
  const height = source.height * options.scale;
  if (width * height > 8_000_000) throw new Error("Enhanced output would exceed the 8-megapixel output limit.");

  const clean = bilateralDenoise(source, options.denoise);
  const structure = buildStructureMap(clean);
  const donorMap = options.detailStrength > 0.001 ? buildSelfSimilarityDonors(clean) : null;
  const lanczosPhases = getLanczosPhases(options.scale);
  const out = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const sy = (y + 0.5) / options.scale - 0.5;
    for (let x = 0; x < width; x += 1) {
      const sx = (x + 0.5) / options.scale - 0.5;
      const ix = clamp(Math.round(sx), 0, clean.width - 1);
      const iy = clamp(Math.round(sy), 0, clean.height - 1);
      const si = iy * clean.width + ix;
      const coherence = structure.coherence[si] ?? 0;
      const edgeConfidence = clamp((coherence - 0.12) / 0.78, 0, 1) * clamp(((structure.strength[si] ?? 0) - 5) / 38, 0, 1);
      const base = sampleLanczos(clean, sx, sy, x % options.scale, y % options.scale, lanczosPhases);
      const edge = edgeConfidence > 0.06 ? sampleEdgeDirected(clean, structure, sx, sy) : base;
      const alpha = edgeConfidence * options.edgeStrength;
      let r = base[0] * (1 - alpha) + edge[0] * alpha;
      let g = base[1] * (1 - alpha) + edge[1] * alpha;
      let b = base[2] * (1 - alpha) + edge[2] * alpha;

      if (donorMap) {
        const tx = Math.min(donorMap.columns - 1, Math.floor(ix / donorMap.tile));
        const ty = Math.floor(iy / donorMap.tile);
        const donor = donorMap.donors[ty * donorMap.columns + tx];
        if (donor && donor.confidence > 0.02) {
          const tileCenterX = Math.min(clean.width - 2, tx * donorMap.tile + Math.floor(donorMap.tile / 2));
          const tileCenterY = Math.min(clean.height - 2, ty * donorMap.tile + Math.floor(donorMap.tile / 2));
          const dx = ix - tileCenterX;
          const dy = iy - tileCenterY;
          const px = clamp(donor.x + dx, 1, clean.width - 2);
          const py = clamp(donor.y + dy, 1, clean.height - 2);
          const confidence = donor.confidence * options.detailStrength * 0.45;
          r += localHighPass(clean.data, clean.width, clean.height, px, py, 0) * confidence;
          g += localHighPass(clean.data, clean.width, clean.height, px, py, 1) * confidence;
          b += localHighPass(clean.data, clean.width, clean.height, px, py, 2) * confidence;
        }
      }

      const contrast = 1 + options.contrast * 0.8;
      const midR = (r - 127.5) * contrast + 127.5;
      const midG = (g - 127.5) * contrast + 127.5;
      const midB = (b - 127.5) * contrast + 127.5;
      const gray = luma(midR, midG, midB);
      const sat = 1 + options.saturation * 0.8;
      const oi = pixelIndex(x, y, width);
      out[oi] = clamp(gray + (midR - gray) * sat, 0, 255);
      out[oi + 1] = clamp(gray + (midG - gray) * sat, 0, 255);
      out[oi + 2] = clamp(gray + (midB - gray) * sat, 0, 255);
      out[oi + 3] = base[3];
    }
  }

  return sharpen({ data: out, width, height }, options.sharpen);
}
