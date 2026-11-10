import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { beforeEach, describe, expect, it } from "vitest";
import { readReviewDecisions, recordReviewDecision, updateReleaseStatus } from "./reviewDecisionStore.js";

let home: string;
const alias = "demo";
const fixture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../ir/__fixtures__/valid.ir.yaml");

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), "pb-review-"));
  const dir = path.join(home, "projects", alias);
  await fs.mkdir(dir, { recursive: true });
  const ir = YAML.parse(await fs.readFile(fixture, "utf8"));
  ir.version = 3;
  await fs.writeFile(path.join(dir, "overlay.yaml"), YAML.stringify({ ir }), "utf8");
});

describe("Review 결정", () => {
  it("보완 요구를 기존 설계를 보존한 초안에 더하고 결정을 기록한다", async () => {
    await recordReviewDecision(home, alias, { irVersion: 3, outcome: "revise", reason: "사용 중 막힘", experience: "버튼 뜻이 모호함", improvements: ["R1의 버튼 이름을 명확히 한다"], at: new Date("2026-11-04T00:00:00Z") });
    const draft = YAML.parse(await fs.readFile(path.join(home, "projects", alias, "ir.proposed.yaml"), "utf8"));
    expect(draft.requirements).toHaveLength(YAML.parse(await fs.readFile(fixture, "utf8")).requirements.length);
    expect(draft.openQuestions).toContain("Review 보완 요구 — R1의 버튼 이름을 명확히 한다");
    expect((await readReviewDecisions(home, alias))[0]).toMatchObject({ outcome: "revise", irVersion: 3 });
  });

  it("보완 없음은 배포·공개 대상과 실행 상태를 기록한다", async () => {
    const row = await recordReviewDecision(home, alias, { irVersion: 3, outcome: "result", reason: "이번 판 기준 충족", releases: [{ kind: "github", target: "org/repo", status: "ready" }, { kind: "site", target: "문서 사이트", status: "planned" }] });
    expect(row.releases).toMatchObject([{ kind: "github", target: "org/repo", status: "ready" }, { kind: "site", target: "문서 사이트", status: "planned" }]);
  });

  it("결정 본문을 다시 기록하지 않고 대상 한 건의 실행 상태만 바꾼다", async () => {
    const row = await recordReviewDecision(home, alias, { irVersion: 3, outcome: "result", reason: "이번 판 기준 충족", experience: "실사용 확인", releases: [{ kind: "github", target: "org/repo", status: "ready" }, { kind: "site", target: "문서 사이트", status: "planned" }] });
    const updated = await updateReleaseStatus(home, alias, { decisionId: row.id, releaseIndex: 1, status: "running" });
    expect(updated).toMatchObject({ id: row.id, reason: "이번 판 기준 충족", experience: "실사용 확인" });
    expect(updated.releases.map(release => release.status)).toEqual(["ready", "running"]);
    expect(await readReviewDecisions(home, alias)).toHaveLength(1);
  });

  it("없는 결정·대상과 결과가 아닌 결정의 상태 변경을 거절한다", async () => {
    const revise = await recordReviewDecision(home, alias, { irVersion: 3, outcome: "revise", reason: "부족", improvements: ["보완"] });
    await expect(updateReleaseStatus(home, alias, { decisionId: "missing", releaseIndex: 0, status: "running" })).rejects.toThrow("결정을 찾지 못했다");
    await expect(updateReleaseStatus(home, alias, { decisionId: revise.id, releaseIndex: 0, status: "running" })).rejects.toThrow("결과 결정");
  });

  it("보완 요구 또는 결과 대상이 없으면 전이를 거절한다", async () => {
    await expect(recordReviewDecision(home, alias, { irVersion: 3, outcome: "revise", reason: "부족" })).rejects.toThrow("한 개 이상");
    await expect(recordReviewDecision(home, alias, { irVersion: 3, outcome: "result", reason: "충족" })).rejects.toThrow("한 개 이상");
  });
});
