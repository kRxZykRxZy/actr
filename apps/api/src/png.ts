const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export interface DecodedPng {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0;
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 255;
  bytes[offset + 1] = (value >>> 16) & 255;
  bytes[offset + 2] = (value >>> 8) & 255;
  bytes[offset + 3] = value & 255;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  writeU32(out, 0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  writeU32(out, 8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function copyArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function transformStream(bytes: Uint8Array, mode: "inflate" | "deflate"): Promise<Uint8Array> {
  const source = new Blob([copyArrayBuffer(bytes)]).stream();
  const transformed = source.pipeThrough(mode === "inflate" ? new DecompressionStream("deflate") : new CompressionStream("deflate"));
  const result = await new Response(transformed).arrayBuffer();
  return new Uint8Array(result);
}

async function inflateBounded(bytes: Uint8Array, maximumBytes: number): Promise<Uint8Array> {
  const source = new Blob([copyArrayBuffer(bytes)]).stream();
  const reader = source.pipeThrough(new DecompressionStream("deflate")).getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new Error("PNG decompressed data exceeds the dimensions declared in its header.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let position = 0;
  for (const part of parts) { output.set(part, position); position += part.byteLength; }
  return output;
}

export async function decodeRgbaPng(bytes: Uint8Array, maxPixels: number): Promise<DecodedPng> {
  if (bytes.length < 33 || !PNG_SIGNATURE.every((value, i) => bytes[i] === value)) {
    throw new Error("The upload is not a valid PNG file.");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colourType = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  let offset = 8;
  let sawIend = false;

  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    const type = String.fromCharCode(bytes[offset + 4] ?? 0, bytes[offset + 5] ?? 0, bytes[offset + 6] ?? 0, bytes[offset + 7] ?? 0);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > bytes.length) throw new Error("PNG chunk is truncated.");
    const chunk = bytes.subarray(start, end);
    if (crc32(bytes.subarray(offset + 4, end)) !== readU32(bytes, end)) throw new Error(`PNG ${type} chunk has an invalid CRC.`);

    if (type === "IHDR") {
      if (length !== 13) throw new Error("Invalid PNG header.");
      width = readU32(chunk, 0);
      height = readU32(chunk, 4);
      bitDepth = chunk[8] ?? 0;
      colourType = chunk[9] ?? 0;
      const compression = chunk[10] ?? 0;
      const filter = chunk[11] ?? 0;
      interlace = chunk[12] ?? 0;
      if (compression !== 0 || filter !== 0) throw new Error("Unsupported PNG compression or filter method.");
      if (bitDepth !== 8 || ![2, 6].includes(colourType) || interlace !== 0) {
        throw new Error("API PNG uploads must be 8-bit RGB or RGBA, non-interlaced PNGs. The website converts other formats automatically.");
      }
      if (!width || !height || width * height > maxPixels) throw new Error(`Image dimensions exceed the ${maxPixels.toLocaleString()} pixel API limit.`);
    } else if (type === "IDAT") {
      idat.push(chunk.slice());
    } else if (type === "IEND") {
      sawIend = true;
      break;
    }
    offset = end + 4;
  }

  if (!width || !height || !sawIend || idat.length === 0) throw new Error("PNG is missing required image data.");
  const channels = colourType === 6 ? 4 : 3;
  const bytesPerPixel = channels;
  const stride = width * channels;
  const expected = height * (stride + 1);
  const raw = await inflateBounded(concat(idat), expected);
  if (raw.length !== expected) throw new Error("PNG decompressed data length does not match its dimensions.");

  const decoded = new Uint8Array(height * stride);
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src++] ?? 0;
    const rowStart = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[src++] ?? 0;
      const left = x >= bytesPerPixel ? decoded[rowStart + x - bytesPerPixel] ?? 0 : 0;
      const above = y > 0 ? decoded[rowStart - stride + x] ?? 0 : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel ? decoded[rowStart - stride + x - bytesPerPixel] ?? 0 : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = above;
      else if (filter === 3) predictor = Math.floor((left + above) / 2);
      else if (filter === 4) {
        const p = left + above - upperLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - above);
        const pc = Math.abs(p - upperLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? above : upperLeft;
      } else if (filter !== 0) throw new Error("Unsupported PNG row filter.");
      decoded[rowStart + x] = (value + predictor) & 255;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (channels === 4) rgba.set(decoded);
  else {
    for (let pixel = 0, srcIndex = 0; pixel < width * height; pixel += 1, srcIndex += 3) {
      const dst = pixel * 4;
      rgba[dst] = decoded[srcIndex] ?? 0;
      rgba[dst + 1] = decoded[srcIndex + 1] ?? 0;
      rgba[dst + 2] = decoded[srcIndex + 2] ?? 0;
      rgba[dst + 3] = 255;
    }
  }
  return { width, height, data: rgba };
}

export async function encodeRgbaPng(image: DecodedPng): Promise<Uint8Array> {
  const { width, height, data } = image;
  if (data.length !== width * height * 4) throw new Error("RGBA buffer length does not match output dimensions.");
  const raw = new Uint8Array(height * (width * 4 + 1));
  const stride = width * 4;
  for (let y = 0; y < height; y += 1) {
    const target = y * (stride + 1);
    raw[target] = 0;
    raw.set(data.subarray(y * stride, (y + 1) * stride), target + 1);
  }
  const compressed = await transformStream(raw, "deflate");
  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return concat([
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", new Uint8Array()),
  ]);
}
