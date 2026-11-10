import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureStudioInitialized, writeEvalEvidence, parseIr, readCurrentEvalRun, readIrFile, readReviewDecisions, registerProject, setOverlayIr, writeOverlayIfAbsent } from "@patchbay/core";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowApp, type FlowApp } from "./server.js";
import type { EvalsReviewResponse } from "./evalsContract.js";
import type { ReviewView } from "./reviewContract.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_IR = path.resolve(HERE, "..", "..", "..", "packages", "core", "src", "ir", "__fixtures__", "valid.ir.yaml");

let app: FlowApp | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

async function adopted(): Promise<string> {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-evals-api-"));
  await ensureStudioInitialized(home);
  await registerProject(home, { alias: "demo", kind: "local_repo", path: "/tmp/a" });
  await writeOverlayIfAbsent(home, "demo");
  const read = await readIrFile(FIXTURE_IR);
  if (!read.ok) throw new Error(read.error);
  const parsed = parseIr(read.raw);
  if (!parsed.ok) throw new Error(parsed.error);
  await setOverlayIr(home, "demo", parsed.ir);
  return home;
}

const post = (body: unknown) => app!.request("/api/evals/record", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const run = (irVersion: number) => ({ irVersion, ranAt: "2026-10-31T00:00:00.000Z", how: "사람 채점", results: [{ evalId: "E1", kind: "deterministic", status: "pass" }, { evalId: "E2", kind: "deterministic", status: "fail", note: "다시 정하지 않음" }] });

describe("Review 화면 평가 결과 받기", () => {
  it("승인된 판의 평가를 보여 주고, 받은 결과를 그 판에 붙인다", async () => {
    const home = await adopted();
    app = createFlowApp({ studioHome: home });
    const before = await (await app.request("/api/evals?alias=demo")).json() as EvalsReviewResponse;
    expect(before.status).toBe("ok");
    if (before.status !== "ok") return;
    expect(before.irVersion).toBe(1);
    expect(before.evals.map(e => e.id)).toContain("E1");
    expect(before.current).toBeNull();

    const res = await post({ alias: "demo", run: run(1) });
    expect(res.status).toBe(200);
    const body = await res.json() as { score: { passed: number; failed: number }; missing: string[] };
    expect(body.score).toMatchObject({ passed: 1, failed: 1 });
    expect(body.missing.length).toBe(before.evals.length - 2);

    const stored = await readCurrentEvalRun(home, "demo");
    expect(stored.ok && stored.run.results[1]?.note).toBe("다시 정하지 않음");
    const after = await (await app.request("/api/evals?alias=demo")).json() as EvalsReviewResponse;
    expect(after.status === "ok" && after.current?.score.passed).toBe(1);
  });

  it("다른 판의 결과는 CLI와 같은 이유로 거절하고 아무것도 쓰지 않는다", async () => {
    const home = await adopted();
    app = createFlowApp({ studioHome: home });
    const res = await post({ alias: "demo", run: run(9) });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain("v9");
    expect((await readCurrentEvalRun(home, "demo")).ok).toBe(false);
  });

  it("형식이 틀린 결과는 받지 않는다", async () => {
    app = createFlowApp({ studioHome: await adopted() });
    const res = await post({ alias: "demo", run: { irVersion: 1, results: [{ evalId: "E1", status: "maybe" }] } });
    expect(res.status).toBe(400);
  });
});

describe("평가 근거 보이기", () => {
  it("근거를 평가 옆에 싣고, 첨부는 적힌 이름만 내준다", async () => {
    const home = await adopted();
    const shot = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pb-evidence-src-")), "shot.png");
    fs.writeFileSync(shot, "png");
    await writeEvalEvidence(home, "demo", { evalId: "E1", irVersion: 1, how: "눌러 봄", observed: "열림", files: [shot], screen: "test" });
    app = createFlowApp({ studioHome: home });
    const view = await (await app.request("/api/evals?alias=demo")).json() as EvalsReviewResponse;
    const e1 = view.status === "ok" ? view.evals.find(e => e.id === "E1") : undefined;
    expect(e1?.evidence).toMatchObject({ observed: "열림", files: ["shot.png"], screen: "test" });
    const img = await app.request("/api/evals/evidence-file?alias=demo&version=1&eval=E1&name=shot.png");
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect((await app.request("/api/evals/evidence-file?alias=demo&version=1&eval=E1&name=evidence.json")).status).toBe(404);
  });

  it("지금 화면 링크는 작업 화면 · 대화방만 만든다", async () => {
    const { screenLink } = await import("./EvalReviewPanel.js");
    expect(screenLink("test")).toMatchObject({ kind: "place", place: "test", label: "테스트" });
    expect(screenLink("room:abc")).toMatchObject({ kind: "room", id: "abc" });
    expect(screenLink("javascript:alert(1)")).toBeNull();
    expect(screenLink(undefined)).toBeNull();
  });
});

describe("Review 보완 결정과 결과 전이", () => {
  it("평가와 사용 경험을 읽고 보완 요구를 설계 초안에 남긴다", async () => {
    const home = await adopted();
    await writeEvalEvidence(home, "demo", { evalId: "E1", irVersion: 1, observed: "버튼 뜻이 모호했다" });
    app = createFlowApp({ studioHome: home });
    await post({ alias: "demo", run: run(1) });
    const before = await (await app.request("/api/review?alias=demo")).json() as ReviewView;
    expect(before.status).toBe("ok");
    expect(before.experience[0]).toMatchObject({ evalId: "E1", observed: "버튼 뜻이 모호했다" });
    const response = await app.request("/api/review/decision", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: "demo", irVersion: 1, outcome: "revise", reason: "사용 중 혼동", experience: "처음에 멈춤", improvements: ["R1 버튼 이름을 명확히 한다"] }) });
    expect(await response.json()).toMatchObject({ ok: true, next: "design" });
    expect((await readReviewDecisions(home, "demo"))[0]).toMatchObject({ outcome: "revise", evalSummary: { passed: 1, failed: 1 } });
    expect(fs.readFileSync(path.join(home, "projects", "demo", "ir.proposed.yaml"), "utf8")).toContain("Review 보완 요구");
  });

  it("보완 없음이면 프로젝트별 공개 대상과 상태를 남기고 결과로 보낸다", async () => {
    const home = await adopted();
    app = createFlowApp({ studioHome: home });
    const response = await app.request("/api/review/decision", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: "demo", irVersion: 1, outcome: "result", reason: "이번 판 기준 충족", releases: [{ kind: "site", target: "Patchbay 문서", status: "running", url: "https://example.com" }, { kind: "github", target: "org/repo", status: "ready" }] }) });
    const recorded = await response.json() as { ok: boolean; next: string; decision: { id: string } };
    expect(recorded).toMatchObject({ ok: true, next: "result" });
    const view = await (await app.request("/api/review?alias=demo")).json() as ReviewView;
    expect(view.current?.releases).toMatchObject([{ kind: "site", status: "running" }, { kind: "github", status: "ready" }]);

    const status = await app.request("/api/review/release-status", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: "demo", decisionId: recorded.decision.id, releaseIndex: 1, status: "succeeded" }) });
    expect(await status.json()).toMatchObject({ ok: true, decision: { id: recorded.decision.id, reason: "이번 판 기준 충족", releases: [{ status: "running" }, { status: "succeeded" }] } });
    expect(await readReviewDecisions(home, "demo")).toHaveLength(1);
  });

  it("여러 배포·공개 대상 입력을 빈 주소 없이 직렬화한다", async () => {
    const { releaseTargetsFromDrafts } = await import("./ReviewDecisionPanel.js");
    expect(releaseTargetsFromDrafts([
      { key: "a", kind: "github", target: " org/repo ", status: "ready", url: "" },
      { key: "b", kind: "site", target: " 문서 ", status: "planned", url: " https://example.com " },
    ])).toEqual([
      { kind: "github", target: "org/repo", status: "ready" },
      { kind: "site", target: "문서", status: "planned", url: "https://example.com" },
    ]);
  });
});
