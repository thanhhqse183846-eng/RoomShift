import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveDefaultDbPath } from "../src/lib/db";

describe("Vercel runtime SQLite path resolution", () => {
  const originalDbPath = process.env.ROOMSHIFT_DB_PATH;
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    if (originalDbPath === undefined) delete process.env.ROOMSHIFT_DB_PATH;
    else process.env.ROOMSHIFT_DB_PATH = originalDbPath;

    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it("uses local data/roomshift.db when not on Vercel", () => {
    delete process.env.ROOMSHIFT_DB_PATH;
    delete process.env.VERCEL;
    expect(resolveDefaultDbPath()).toBe(path.join(process.cwd(), "data", "roomshift.db"));
  });

  it("switches to writable tmpdir on Vercel when ROOMSHIFT_DB_PATH is unset", () => {
    delete process.env.ROOMSHIFT_DB_PATH;
    process.env.VERCEL = "1";
    expect(resolveDefaultDbPath()).toBe(path.join(os.tmpdir(), "roomshift.db"));
  });

  it("respects explicit ROOMSHIFT_DB_PATH even on Vercel", () => {
    process.env.VERCEL = "1";
    process.env.ROOMSHIFT_DB_PATH = "/custom/roomshift.db";
    expect(resolveDefaultDbPath()).toBe("/custom/roomshift.db");
  });
});
