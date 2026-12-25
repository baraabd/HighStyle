import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { z } from "zod";
export type Db = PGlite;
export type Tx = Pick<Db, "query">;
export async function connect(path?: string) {
  const db = new PGlite(path);
  await db.exec(
    await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
  );
  return db;
}
export type Feature = {
  title: string;
  description: string;
  example: unknown;
  run: (input: unknown, db: Db) => Promise<unknown>;
};
export const code = z.string().regex(/^[A-Za-z0-9._-]{1,100}$/);
export const cents = z.int().min(0).max(1_000_000_000);
export const country = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
export const https = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
});
export class RuleError extends Error {}
