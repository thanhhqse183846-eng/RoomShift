import { Worker } from "node:worker_threads";
import path from "node:path";
import type { SQLInputValue } from "node:sqlite";
import type { Database } from "./database-contract";

/** Keep domain transaction code synchronous while the worker owns one libSQL transaction. */
export class SharedSqliteDatabase implements Database {
  private readonly worker: Worker;
  private closed = false;
  private termination?: Promise<number>;
  constructor(config: { url: string; authToken?: string }) {
    this.worker = new Worker(path.join(process.cwd(), "src/lib/shared-database-worker.cjs"), { workerData: config });
    this.worker.on("error", () => { this.closed = true; });
    this.worker.unref();
  }

  private call(operation: string, sql = "", args: SQLInputValue[] = []): unknown {
    if (this.closed) throw new Error("Database connection is closed");
    const buffer = new SharedArrayBuffer(8 * 1024 * 1024);
    const signal = new Int32Array(buffer, 0, 2);
    this.worker.postMessage({ operation, sql, args, buffer });
    if (Atomics.wait(signal, 0, 0, 60_000) === "timed-out") {
      this.closed = true;
      void this.worker.terminate();
      throw new Error("Shared database operation timed out; transaction connection closed");
    }
    const length = Atomics.load(signal, 1);
    if (length < 0 || length > buffer.byteLength - 8) throw new Error("Invalid database response length");
    const response = JSON.parse(Buffer.from(buffer, 8, length).toString("utf8"));
    if (response.error) throw new Error(response.error);
    return response.value;
  }

  exec(sql: string): void { this.call("exec", sql); }
  prepare(sql: string) {
    return {
      all: (...args: SQLInputValue[]) => this.call("all", sql, args) as Record<string, unknown>[],
      get: (...args: SQLInputValue[]) => this.call("get", sql, args) as Record<string, unknown> | undefined,
      run: (...args: SQLInputValue[]) => this.call("run", sql, args) as { changes: number; lastInsertRowid: number },
    };
  }
  close(): void {
    if (this.closed) return;
    this.call("close");
    this.closed = true;
    this.termination = this.worker.terminate();
  }
  async dispose(): Promise<void> { this.close(); await this.termination; }
}
