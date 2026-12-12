import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ANTIGRAVITY_RATE_FILE_NAME, ARGON_QUOTA_BUCKET, recordAntigravityRateLimits, readAntigravityRateLimits } from "./antigravityQuota.js";
import { loadLlmQuotaSnapshot, updateLlmQuotaConfig } from "./llmQuotaStore.js";
import { writeStudio } from "./studioStore.js";

const dirs: string[] = [];
const now = new Date("2026-11-12T05:21:00Z");
const reset = "2026-11-18T13:22:21Z";
async function home() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pb-argon-")); dirs.push(dir);
  await writeStudio(dir, { name: "test", projects: [] }); return dir;
}
const input = (fraction = 0.4067364) => ({ product: "antigravity", quota: {
  [ARGON_QUOTA_BUCKET]: { remaining_fraction: fraction, reset_time: reset },
  "gemini-weekly": { remaining_fraction: 0.98998094, reset_time: reset },
  "gemini-5h": { remaining_fraction: 1, reset_time: reset },
} });
async function health(dir: string, at = now) { return (await loadLlmQuotaSnapshot(dir, at, { hostHome: null })).providers.find(p => p.provider === "gemini")!; }
afterEach(async () => { for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true, force: true }); });

describe("Antigravity Argon quota", () => {
  it("uses only the dedicated Argon bucket, retains precision, and saves no account or transcript data", async () => {
    const dir = await home();
    await recordAntigravityRateLimits(dir, { ...input(), email: "private@example.test", transcript_path: "/private/transcript", model: { id: "another model" } }, now);
    const p = await health(dir);
    expect(p).toMatchObject({ code: "AG", label: "Antigravity", hpPct: 41, rateStatus: "fresh", session: { remainingPct: null } });
    expect(p.modelQuota?.remainingPct).toBeCloseTo(40.67364);
    expect(p.modelQuota?.usedPct).toBeCloseTo(59.32636);
    const saved = await fs.readFile(path.join(dir, ANTIGRAVITY_RATE_FILE_NAME), "utf8");
    expect(JSON.parse(saved)).toEqual({ at: now.toISOString(), available: true, weekly: { at: now.toISOString(), remainingFraction: 0.4067364, resetsAt: reset } });
    expect(saved).not.toMatch(/private|email|transcript|another|gemini-weekly/);
  });

  it.each([0, 1])("preserves a valid boundary fraction %s", async fraction => {
    const dir = await home(); await recordAntigravityRateLimits(dir, input(fraction), now);
    expect(await health(dir)).toMatchObject({ hpPct: fraction * 100, rateStatus: "fresh" });
  });

  it("does not invent 100% or apply Gemini manual locks when Argon is missing", async () => {
    const dir = await home();
    await updateLlmQuotaConfig(dir, cfg => ({ ...cfg, exhausted: { gemini: { at: now.toISOString() } } }));
    expect(await health(dir)).toMatchObject({ hpPct: null, rateStatus: "missing", exhausted: null });
    await recordAntigravityRateLimits(dir, { product: "antigravity", quota: { "gemini-weekly": input().quota["gemini-weekly"] } }, now);
    expect(await health(dir)).toMatchObject({ hpPct: null, rateStatus: "missing", session: { usedTokens: 0 }, weekly: { usedTokens: 0 } });
  });

  it.each([
    undefined,
    { remaining_fraction: -0.1, reset_time: reset },
    { remaining_fraction: 1.1, reset_time: reset },
    { remaining_fraction: NaN, reset_time: reset },
    { remaining_fraction: "0.5", reset_time: reset },
    { remaining_fraction: 0.5, reset_time: "invalid" },
    { remaining_fraction: 0.5, reset_time: reset, disabled: true },
  ])("keeps the last valid observation separate from a missing or invalid bucket: %j", async bucket => {
    const dir = await home(); await recordAntigravityRateLimits(dir, input(), now);
    const previous = (await readAntigravityRateLimits(dir))!.weekly;
    const later = new Date(now.getTime() + 1000);
    await recordAntigravityRateLimits(dir, { product: "antigravity", quota: { [ARGON_QUOTA_BUCKET]: bucket } }, later);
    expect((await readAntigravityRateLimits(dir))?.weekly).toEqual(previous);
    expect(await health(dir, later)).toMatchObject({ hpPct: null, rateStatus: "missing", modelQuota: { stale: true, observedAt: now.toISOString() } });
  });

  it("waits after expiration and reset, without converting the old observation to 100%", async () => {
    const dir = await home(); await recordAntigravityRateLimits(dir, input(), now);
    for (const at of [new Date(now.getTime() + 6 * 60_000), new Date(reset)]) {
      expect(await health(dir, at)).toMatchObject({ hpPct: null, rateStatus: "stale" });
    }
    expect((await health(dir, new Date(reset))).modelQuota?.remainingPct).toBeCloseTo(40.67364);
  });

  it("ignores unrelated payloads and out-of-order observations, and recovers on a valid update", async () => {
    const dir = await home(); const original = await recordAntigravityRateLimits(dir, input(), now);
    expect(await recordAntigravityRateLimits(dir, { ...input(), product: "other" }, now)).toBeNull();
    expect(await recordAntigravityRateLimits(dir, input(0), new Date(now.getTime() - 1000))).toEqual(original);
    const later = new Date(now.getTime() + 1000);
    await recordAntigravityRateLimits(dir, input(0.2), later);
    expect(await health(dir, later)).toMatchObject({ hpPct: 20, rateStatus: "fresh" });
  });
});
