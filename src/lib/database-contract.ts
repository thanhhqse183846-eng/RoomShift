import type { SQLInputValue } from "node:sqlite";

/** SQL operations used by the existing synchronous domain transactions. */
export interface Database {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...args: SQLInputValue[]): Record<string, unknown>[];
    get(...args: SQLInputValue[]): Record<string, unknown> | undefined;
    run(...args: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
  close(): void;
}
