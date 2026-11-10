import fs from "node:fs/promises";
import { readStudio, walk } from "@patchbay/core";
import { extractDefinitions, mergeGlossary, type GlossaryEntry } from "./glossary.js";

const MAX_BYTES = 512 * 1024;

/**
 * `GET /api/glossary` — 등록 프로젝트의 모든 마크다운 문서에서 뽑은 용어 정의 (사용자 결정 2026-11-08).
 * 스캔과 같은 제외 목록(`walk`)에 숨김 폴더를 더한다 — 보관 판 · 원문층 · 의존성 · 도구 설정 폴더는 읽지 않는다. 경로 순서로 먼저 나온 정의가 이긴다.
 */
export async function readGlossary(
  studioHome: string,
  alias: string | undefined,
): Promise<{ ok: true; entries: GlossaryEntry[] } | { ok: false; status: 400 | 404; error: string }> {
  if (!alias?.trim()) return { ok: false, status: 400, error: "glossary: alias is required." };
  const registered = (await readStudio(studioHome)).projects.find((project) => project.alias === alias.trim());
  if (!registered) return { ok: false, status: 404, error: `No project registered with alias "${alias.trim()}".` };
  const lists: GlossaryEntry[][] = [];
  for (const file of walk(registered.path)) {
    if (!file.relativePath.endsWith(".md") || file.relativePath.split("/").some((part) => part.startsWith("."))) continue;
    const stat = await fs.stat(file.absolutePath).catch(() => null);
    if (!stat || stat.size > MAX_BYTES) continue;
    lists.push(extractDefinitions(await fs.readFile(file.absolutePath, "utf8"), file.relativePath));
  }
  return { ok: true, entries: mergeGlossary(...lists) };
}
