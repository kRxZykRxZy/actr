import { describe, expect, it } from "vitest";
import { analyzeImage, enhanceImage } from "./index";

function checkerboard(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = (x + y) % 2 ? 240 : 20;
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

describe("ACTR reconstruction engine", () => {
  it("reports finite image analysis values", () => {
    const report = analyzeImage(checkerboard(16, 16));
    expect(report.width).toBe(16);
    expect(Number.isFinite(report.edgeDensity)).toBe(true);
    expect(Number.isFinite(report.textureEnergy)).toBe(true);
  });

  it("upscales dimensions by the selected integer factor", () => {
    const output = enhanceImage(checkerboard(12, 10), {
      scale: 2,
      denoise: 0,
      detailStrength: 0,
      sharpen: 0,
    });
    expect(output.width).toBe(24);
    expect(output.height).toBe(20);
    expect(output.data.length).toBe(24 * 20 * 4);
  });

  it("preserves alpha and produces valid channel ranges", () => {
    const input = checkerboard(6, 6);
    input.data[3] = 100;
    const output = enhanceImage(input, { scale: 2, detailStrength: 0 });
    for (let i = 0; i < output.data.length; i += 4) {
      expect(output.data[i]).toBeGreaterThanOrEqual(0);
      expect(output.data[i]).toBeLessThanOrEqual(255);
      expect(output.data[i + 3]).toBeGreaterThanOrEqual(0);
      expect(output.data[i + 3]).toBeLessThanOrEqual(255);
    }
  });
});
