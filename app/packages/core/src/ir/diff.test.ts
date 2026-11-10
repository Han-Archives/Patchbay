import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { readIrFile } from "../studio/irStore.js";
import { parseIr, type Ir } from "../types/ir.js";
import { diffIr } from "./diff.js";

let base: Ir;
beforeAll(async () => {
  const read = await readIrFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "__fixtures__/valid.ir.yaml"));
  const parsed = parseIr(read.ok ? read.raw : null);
  if (!parsed.ok) throw Error("fixture");
  base = parsed.ir;
});
const section = (ir: Ir, name: string) => diffIr(base, ir).sections.find((s) => s.section === name);

describe("diffIr", () => {
  it("같으면 차이 없음", () => {
    expect(diffIr(base, structuredClone(base)).identical).toBe(true);
  });

  it("버전 번호만 다르면 차이 없음", () => {
    expect(diffIr(base, { ...base, version: base.version + 1 }).identical).toBe(true);
  });

  it("제약 +1, 미결 질문 -1을 잡는다 (v4→v5 회귀)", () => {
    const current = { ...base, constraints: ["A"], openQuestions: ["Q1", "Q2"] };
    const proposed = { ...base, constraints: ["A", "B"], openQuestions: ["Q1"] };
    const diff = diffIr(current, proposed);
    expect(diff.identical).toBe(false);
    expect(diff.sections).toContainEqual({ section: "constraints", added: ["1줄"], removed: [], changed: [] });
    expect(diff.sections).toContainEqual({ section: "openQuestions", added: [], removed: ["1줄"], changed: [] });
  });

  it("빈 목록에서 항목이 생기면 추가로 센다", () => {
    const diff = diffIr({ ...base, nonGoals: [] }, { ...base, nonGoals: ["X"] });
    expect(diff.sections).toContainEqual({ section: "nonGoals", added: ["1줄"], removed: [], changed: [] });
  });

  it("rules 변경을 잡는다", () => {
    const rules = [...base.rules, { ...(base.rules[0] ?? {}), id: "rule-new" } as Ir["rules"][number]];
    expect(section({ ...base, rules }, "rules")?.added).toEqual(["1줄"]);
  });

  it("목록이 아닌 칸(jobStory) 변경을 scalars로 낸다", () => {
    const diff = diffIr({ ...base, jobStory: "전" }, { ...base, jobStory: "후" });
    expect(diff.scalars).toContain("jobStory: 바뀜");
  });
});
