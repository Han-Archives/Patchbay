import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { registerProject } from "@patchbay/core";
import { afterEach, describe, expect, it } from "vitest";
import { ChatText } from "./ChatText.js";
import { extractDefinitions, mergeGlossary, splitTerms, termNames } from "./glossary.js";
import { readGlossary } from "./glossaryView.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe("정의 뽑기", () => {
  it("목록 정의 · 굵은 용어 정의 문장 · 괄호 원어 정의 문장을 뽑는다", () => {
    const text = [
      "- **코사인 유사도(Cosine Similarity)**: 두 벡터를 정규화한 뒤 내적한다.",
      "**경사 하강법**은 손실이 줄어드는 방향으로 파라미터를 조금씩 옮기는 방법이다.",
      "자동미분(Automatic Differentiation)은 연쇄 법칙으로 도함수를 정확히 계산하는 기법이다.",
    ].join("\n");
    expect(extractDefinitions(text, "docs/a.md")).toEqual([
      { term: "코사인 유사도", meaning: "두 벡터를 정규화한 뒤 내적한다.", source: "docs/a.md" },
      { term: "Cosine Similarity", meaning: "두 벡터를 정규화한 뒤 내적한다.", source: "docs/a.md" },
      { term: "경사 하강법", meaning: "손실이 줄어드는 방향으로 파라미터를 조금씩 옮기는 방법이다.", source: "docs/a.md" },
      { term: "자동미분", meaning: "연쇄 법칙으로 도함수를 정확히 계산하는 기법이다.", source: "docs/a.md" },
      { term: "Automatic Differentiation", meaning: "연쇄 법칙으로 도함수를 정확히 계산하는 기법이다.", source: "docs/a.md" },
    ]);
  });

  it("설명 문장이 없으면 용어로 보지 않는다", () => {
    expect(extractDefinitions("**경사 하강법**을 다음 장에서 다룬다.\n- **목표**")).toEqual([]);
  });

  it("수식 · 숫자 · 기호로 된 이름은 용어가 아니다", () => {
    expect(termNames("$L_1$ 노름")).toEqual([]);
    expect(termNames("2 failed / 36 passed")).toEqual([]);
    expect(termNames("아인슈타인 합 규약 (`einsum`)")).toEqual(["아인슈타인 합 규약", "einsum"]);
  });

  it("같은 문서 정의가 다른 문서 정의보다 앞선다", () => {
    const local = [{ term: "벡터", meaning: "이 문서의 뜻", source: "" }];
    const project = [{ term: "벡터", meaning: "다른 문서의 뜻", source: "docs/b.md" }, { term: "행렬", meaning: "수의 표", source: "docs/b.md" }];
    expect(mergeGlossary(local, project).map((e) => e.meaning)).toEqual(["이 문서의 뜻", "수의 표"]);
  });
});

describe("용어 조각 나누기", () => {
  const entries = [
    { term: "경사 하강법", meaning: "m", source: "" },
    { term: "SGD", meaning: "m", source: "" },
  ];

  it("조사는 붙어도 용어로, 영문 단어 안의 글자는 용어가 아니다", () => {
    expect(splitTerms("경사 하강법은 SGD와 다르고 SGDR은 아니다", entries).filter((p) => p.entry).map((p) => p.text)).toEqual(["경사 하강법", "SGD"]);
  });

  it("한 글에서 처음 나올 때만 밑줄을 단다", () => {
    const seen = new Set<string>();
    expect(splitTerms("SGD와 SGD", entries, seen).filter((p) => p.entry)).toHaveLength(1);
    expect(splitTerms("다음 줄의 SGD", entries, seen).filter((p) => p.entry)).toHaveLength(0);
  });
});

describe("대화 · 문서 글에 붙이기", () => {
  it("같은 글에 정의가 있는 용어에 밑줄 버튼을 달고, 정의한 굵은 글자 자체와 코드 안은 건드리지 않는다", () => {
    const text = "- **경사 하강법**: 손실을 줄이는 방향으로 조금씩 옮기는 방법이다.\n\n이 장은 경사 하강법으로 학습한다. `경사 하강법`";
    const html = renderToStaticMarkup(createElement(ChatText, { text, project: "", bold: true }));
    expect(html.match(/class="term"/g)).toHaveLength(1);
    expect(html).toContain('<button type="button" class="term" aria-expanded="false">경사 하강법</button>으로 학습한다');
  });
});

describe("프로젝트 문서 전체에서 정의 모으기", () => {
  it("마크다운만 읽고 의존성 폴더는 건너뛴다", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "pb-glossary-"));
    roots.push(root);
    const home = path.join(root, "home");
    const repo = path.join(root, "repo");
    await fs.mkdir(path.join(repo, "docs"), { recursive: true });
    await fs.mkdir(path.join(repo, "node_modules", "x"), { recursive: true });
    await fs.writeFile(path.join(repo, "docs", "a.md"), "- **임베딩**: 글을 숫자 벡터로 바꾼 것이다.\n");
    await fs.writeFile(path.join(repo, "docs", "b.txt"), "- **토큰**: 글의 조각이다.\n");
    await fs.writeFile(path.join(repo, "node_modules", "x", "c.md"), "- **패키지**: 의존성이다.\n");
    await registerProject(home, { alias: "demo", kind: "local_repo", path: repo });

    await expect(readGlossary(home, "demo")).resolves.toEqual({
      ok: true,
      entries: [{ term: "임베딩", meaning: "글을 숫자 벡터로 바꾼 것이다.", source: "docs/a.md" }],
    });
    await expect(readGlossary(home, "nope")).resolves.toMatchObject({ ok: false, status: 404 });
  });
});
