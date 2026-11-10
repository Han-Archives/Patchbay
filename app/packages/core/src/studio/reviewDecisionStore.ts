import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { readProposedIr, PROPOSED_IR_FILE_NAME } from "./irStore.js";
import { readOverlay } from "./projectFiles.js";
import { projectStudioDir } from "./studioStore.js";
import { withFileLock } from "../rooms/store.js";
import { parseIr, type Ir } from "../types/ir.js";

export const REVIEW_DECISIONS_FILE_NAME = "review-decisions.json";

export const releaseTargetSchema = z.object({
  kind: z.enum(["docker", "github", "site", "other"]),
  target: z.string().trim().min(1).max(300),
  status: z.enum(["planned", "ready", "running", "succeeded", "failed"]),
  url: z.string().url().optional(),
  note: z.string().trim().max(1000).optional(),
});
export type ReleaseTarget = z.infer<typeof releaseTargetSchema>;
export type ReleaseStatus = ReleaseTarget["status"];

const evalSummarySchema = z.object({
  ranAt: z.string(),
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export const reviewDecisionSchema = z.object({
  id: z.string().min(1),
  irVersion: z.number().int().positive(),
  outcome: z.enum(["revise", "result"]),
  reason: z.string().trim().min(1).max(4000),
  experience: z.string().trim().max(4000).default(""),
  improvements: z.array(z.string().trim().min(1).max(1000)).default([]),
  releases: z.array(releaseTargetSchema).default([]),
  evalSummary: evalSummarySchema.optional(),
  at: z.string(),
});
export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;

const fileSchema = z.object({ decisions: z.array(reviewDecisionSchema).default([]) });

export function reviewDecisionsPath(studioHome: string, alias: string): string {
  return path.join(projectStudioDir(studioHome, alias), REVIEW_DECISIONS_FILE_NAME);
}

export async function readReviewDecisions(studioHome: string, alias: string): Promise<ReviewDecision[]> {
  try {
    return fileSchema.parse(JSON.parse(await fs.readFile(reviewDecisionsPath(studioHome, alias), "utf8"))).decisions;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function currentReviewDecision(decisions: readonly ReviewDecision[], irVersion: number): ReviewDecision | null {
  return [...decisions].reverse().find(row => row.irVersion === irVersion) ?? null;
}

async function writeDraftWithImprovements(studioHome: string, alias: string, improvements: string[]): Promise<void> {
  const target = path.join(projectStudioDir(studioHome, alias), PROPOSED_IR_FILE_NAME);
  await withFileLock(target, async () => {
    const draft = await readProposedIr(studioHome, alias);
    let base: Ir;
    if (draft.ok) {
      const parsed = parseIr(draft.raw);
      if (!parsed.ok) throw new Error(`기존 설계 초안을 읽지 못했다 — ${parsed.error}`);
      base = parsed.ir;
    } else {
      const approved = (await readOverlay(studioHome, alias)).ir;
      if (!approved) throw new Error("승인된 설계가 없어 보완 초안을 만들 수 없다.");
      base = approved;
    }
    const prefix = "Review 보완 요구 — ";
    const additions = improvements.map(text => `${prefix}${text}`);
    const openQuestions = [...base.openQuestions, ...additions.filter(text => !base.openQuestions.includes(text))];
    const temporary = `${target}.${process.pid}.tmp`;
    await fs.writeFile(temporary, YAML.stringify({ ...base, openQuestions }), "utf8");
    await fs.rename(temporary, target);
  });
}

export interface RecordReviewDecisionInput {
  irVersion: number;
  outcome: "revise" | "result";
  reason: string;
  experience?: string;
  improvements?: string[];
  releases?: ReleaseTarget[];
  evalSummary?: z.infer<typeof evalSummarySchema>;
  at?: Date;
}

/** Review 결정을 이력으로 남기고, 보완이면 승인 설계를 보존한 초안에 보완 요구를 붙인다. */
export async function recordReviewDecision(studioHome: string, alias: string, input: RecordReviewDecisionInput): Promise<ReviewDecision> {
  const overlay = await readOverlay(studioHome, alias);
  if (!overlay.ir || overlay.ir.version !== input.irVersion) throw new Error("현재 승인된 설계 판과 Review 대상 판이 다르다.");
  const improvements = (input.improvements ?? []).map(value => value.trim()).filter(Boolean);
  const releases = (input.releases ?? []).map(value => releaseTargetSchema.parse(value));
  if (input.outcome === "revise" && improvements.length === 0) throw new Error("보완할 요구를 한 개 이상 적는다.");
  if (input.outcome === "result" && releases.length === 0) throw new Error("결과의 배포·공개 대상을 한 개 이상 적는다.");
  const at = (input.at ?? new Date()).toISOString();
  const decision = reviewDecisionSchema.parse({
    id: `review-${input.irVersion}-${at}`,
    irVersion: input.irVersion,
    outcome: input.outcome,
    reason: input.reason,
    experience: input.experience ?? "",
    improvements,
    releases,
    evalSummary: input.evalSummary,
    at,
  });
  const file = reviewDecisionsPath(studioHome, alias);
  return withFileLock(file, async () => {
    if (decision.outcome === "revise") await writeDraftWithImprovements(studioHome, alias, decision.improvements);
    const decisions = await readReviewDecisions(studioHome, alias);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify({ decisions: [...decisions, decision] }, null, 2)}\n`, "utf8");
    await fs.rename(temporary, file);
    return decision;
  });
}

/** 결정 본문은 보존하고 결과 대상 한 건의 실행 상태만 바꾼다. */
export async function updateReleaseStatus(studioHome: string, alias: string, input: { decisionId: string; releaseIndex: number; status: ReleaseStatus }): Promise<ReviewDecision> {
  const status = releaseTargetSchema.shape.status.parse(input.status);
  if (!Number.isInteger(input.releaseIndex) || input.releaseIndex < 0) throw new Error("배포·공개 대상 순번이 맞지 않는다.");
  const file = reviewDecisionsPath(studioHome, alias);
  return withFileLock(file, async () => {
    const decisions = await readReviewDecisions(studioHome, alias);
    const decisionIndex = decisions.findIndex(row => row.id === input.decisionId);
    if (decisionIndex < 0) throw new Error("Review 결정을 찾지 못했다.");
    const decision = decisions[decisionIndex]!;
    if (decision.outcome !== "result") throw new Error("결과 결정의 대상만 상태를 바꿀 수 있다.");
    if (!decision.releases[input.releaseIndex]) throw new Error("배포·공개 대상을 찾지 못했다.");
    const updated = reviewDecisionSchema.parse({
      ...decision,
      releases: decision.releases.map((row, index) => index === input.releaseIndex ? { ...row, status } : row),
    });
    const next = decisions.map((row, index) => index === decisionIndex ? updated : row);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify({ decisions: next }, null, 2)}\n`, "utf8");
    await fs.rename(temporary, file);
    return updated;
  });
}
