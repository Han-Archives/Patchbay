import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withFileLock } from "../rooms/store.js";

export const ANTIGRAVITY_RATE_FILE_NAME = "llm-quota-antigravity.json";
export const ARGON_QUOTA_BUCKET = "gemini-argon-wtu-weekly";
export const ARGON_QUOTA_STALE_MS = 5 * 60_000;
const weeklySchema = z.object({
  at: z.string().datetime(), remainingFraction: z.number().min(0).max(1),
  resetsAt: z.string().datetime({ offset: true }),
});
const recordSchema = z.object({ at: z.string().datetime(), available: z.boolean(), weekly: weeklySchema.optional() });
export type AntigravityRateLimits = z.infer<typeof recordSchema>;

export async function readAntigravityRateLimits(studioHome: string): Promise<AntigravityRateLimits | null> {
  try {
    const parsed = recordSchema.safeParse(JSON.parse(await fs.readFile(path.join(studioHome, ANTIGRAVITY_RATE_FILE_NAME), "utf8")));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

/** Official statusLine input only. Discard account, transcript and other model data. */
export async function recordAntigravityRateLimits(studioHome: string, input: unknown, now = new Date()): Promise<AntigravityRateLimits | null> {
  if (!input || typeof input !== "object" || (input as { product?: unknown }).product !== "antigravity") return null;
  const quota = (input as { quota?: Record<string, unknown> }).quota;
  const row = quota && typeof quota === "object" ? quota[ARGON_QUOTA_BUCKET] as Record<string, unknown> | undefined : undefined;
  const parsed = weeklySchema.safeParse({ at: now.toISOString(), remainingFraction: row?.remaining_fraction, resetsAt: row?.reset_time });
  const weekly = row?.disabled === true || !parsed.success ? undefined : parsed.data;
  const file = path.join(studioHome, ANTIGRAVITY_RATE_FILE_NAME);
  await fs.mkdir(studioHome, { recursive: true });
  return withFileLock(file, async () => {
    const previous = await readAntigravityRateLimits(studioHome);
    if (previous && Date.parse(previous.at) > now.getTime()) return previous;
    const next: AntigravityRateLimits = {
      at: now.toISOString(), available: !!weekly,
      ...((weekly ?? previous?.weekly) ? { weekly: weekly ?? previous!.weekly } : {}),
    };
    const temp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(temp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
    await fs.rename(temp, file);
    return next;
  });
}

export function argonQuotaObservation(record: AntigravityRateLimits | null, now = new Date()) {
  const weekly = record?.weekly;
  const stale = !record?.available || !weekly || Date.parse(weekly.at) > now.getTime() + 60_000 ||
    now.getTime() - Date.parse(weekly.at) > ARGON_QUOTA_STALE_MS || Date.parse(weekly.resetsAt) <= now.getTime();
  const remainingPct = weekly ? weekly.remainingFraction * 100 : null;
  return {
    bucketId: ARGON_QUOTA_BUCKET, model: "Gemini 4 Argon", remainingPct,
    usedPct: remainingPct === null ? null : 100 - remainingPct,
    observedAt: weekly?.at, resetsAt: weekly?.resetsAt, stale,
    rateStatus: !record?.available || !weekly ? "missing" as const : stale ? "stale" as const : "fresh" as const,
  };
}
