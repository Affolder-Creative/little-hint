import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

it("uses WebP when the browser cannot decode AVIF", async () => {
  vi.stubGlobal(
    "Image",
    class {
      onerror?: () => void;
      set src(_: string) {
        queueMicrotask(() => this.onerror?.());
      }
    },
  );
  const { productImageAccept } = await import("../src/client/image-format");
  expect(await productImageAccept()).toBe("image/webp");
});

it("bounds the capability check when the browser never finishes loading", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", class {});
  const { productImageAccept } = await import("../src/client/image-format");
  const result = productImageAccept();
  await vi.advanceTimersByTimeAsync(1000);
  expect(await result).toBe("image/webp");
});

it("deduplicates successful capability checks", async () => {
  let checks = 0;
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 1;
      onload?: () => void;
      set src(_: string) {
        checks++;
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  const { productImageAccept } = await import("../src/client/image-format");
  expect(
    await Promise.all([productImageAccept(), productImageAccept()]),
  ).toEqual(["image/avif,image/webp", "image/avif,image/webp"]);
  expect(checks).toBe(1);
});
