import type { EvalEvidence, EvalScore, ReleaseStatus, ReleaseTarget, ReviewDecision } from "@patchbay/core";

export interface ReviewView {
  status: "no-design" | "ok";
  alias: string;
  irVersion?: number;
  evaluation?: { score: EvalScore; ranAt: string; how: string } | null;
  experience: { evalId: string; observed: string; evidence: EvalEvidence }[];
  current: ReviewDecision | null;
}

export interface ReviewDecisionInput {
  alias: string;
  irVersion: number;
  outcome: "revise" | "result";
  reason: string;
  experience?: string;
  improvements?: string[];
  releases?: ReleaseTarget[];
}

export interface ReleaseStatusInput {
  alias: string;
  decisionId: string;
  releaseIndex: number;
  status: ReleaseStatus;
}
