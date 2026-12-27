import { describe, expect, it } from "vitest";
import { decodeRgbaPng, encodeRgbaPng } from "./png";

describe("PNG codec", () => {
  it("round-trips RGBA pixels without changing dimensions or channels", async () => {
    const source = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 128,
        0, 0, 255, 255, 24, 48, 96, 64,
      ]),
    };
    const encoded = await encodeRgbaPng(source);
    const decoded = await decodeRgbaPng(encoded, 4);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect([...decoded.data]).toEqual([...source.data]);
  });

  it("rejects a corrupt PNG signature", async () => {
    await expect(decodeRgbaPng(new Uint8Array([1, 2, 3]), 100)).rejects.toThrow();
  });
});
