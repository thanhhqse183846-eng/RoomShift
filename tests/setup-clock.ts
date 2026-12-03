import { afterEach, beforeEach, vi } from "vitest";

// Seed sessions are dated 2026-12-02. Keep domain tests independent of wall time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
});

afterEach(() => vi.useRealTimers());
