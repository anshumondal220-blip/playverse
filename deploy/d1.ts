// Minimal D1 surface shared by the worker modules.
export interface D1Result {
  meta?: { changes?: number };
}
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<D1Result>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}
export interface D1Database {
  prepare(sql: string): D1Statement;
}
export interface WorkerEnv {
  DB?: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}
