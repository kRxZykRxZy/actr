import { enhanceImage, type EnhanceSettings } from "../../../packages/engine/src/index";

interface WorkerRequest {
  width: number;
  height: number;
  data: ArrayBuffer;
  settings: EnhanceSettings;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  try {
    const input = event.data;
    const started = performance.now();
    const image = enhanceImage({
      width: input.width,
      height: input.height,
      data: new Uint8ClampedArray(input.data),
    }, input.settings);
    const durationMs = Math.round(performance.now() - started);
    const buffer = image.data.buffer;
    workerScope.postMessage({ width: image.width, height: image.height, data: buffer, durationMs }, [buffer]);
  } catch (error) {
    workerScope.postMessage({ error: error instanceof Error ? error.message : "Image reconstruction failed." });
  }
};
