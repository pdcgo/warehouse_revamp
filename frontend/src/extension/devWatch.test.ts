import { describe, expect, it } from "vitest";

import { shouldWatchExtension } from "./devWatch";

describe("shouldWatchExtension", () => {
  it("watches on the owner's plain `npm run dev`", () => {
    expect(shouldWatchExtension({ npm_lifecycle_event: "dev" })).toBe(true);
    expect(shouldWatchExtension({ npm_lifecycle_event: "dev", VITE_API_URL: "" })).toBe(true);
  });

  it("never watches on an e2e dev server — they all set VITE_API_URL", () => {
    expect(shouldWatchExtension({ npm_lifecycle_event: "dev", VITE_API_URL: "http://localhost:8081" })).toBe(false);
  });

  it("never watches under Storybook, vitest or a bare vite", () => {
    expect(shouldWatchExtension({ npm_lifecycle_event: "storybook" })).toBe(false);
    expect(shouldWatchExtension({ npm_lifecycle_event: "test:stories" })).toBe(false);
    expect(shouldWatchExtension({})).toBe(false);
  });

  it("is switched off by SWX_WATCH=0", () => {
    expect(shouldWatchExtension({ npm_lifecycle_event: "dev", SWX_WATCH: "0" })).toBe(false);
  });
});
