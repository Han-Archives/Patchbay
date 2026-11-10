/**
 * 용어 풀이 — 문서 안에서 그 용어를 설명하는 문장이 있을 때만 용어에 밑줄을 달고, 누르면 그 문장을 보여 준다
 * (사용자 결정 2026-11-08). 정의는 규칙으로만 뽑는다 — 모델을 부르지 않는다.
 *
 * 뽑는 모양 세 가지:
 * - `- **용어**: 설명` (목록 정의). 「이름: 값」 목록과 가르려고 괄호 원어가 붙은 세 글자 이상의 용어이거나,
 *   설명이 「…이다.」 같은 정의 문장으로 끝날 때만 (`isListDefinition`)
 * - `**용어**는 …이다.` (굵은 용어 + 조사 + 정의 문장)
 * - `용어(English)는 …이다.` (괄호 원어가 붙은 정의 문장)
 *
 * 같은 문서의 정의가 다른 문서의 정의보다 앞선다 (`mergeGlossary`).
 */

export interface GlossaryEntry {
  /** 밑줄을 다는 글자. 괄호 원어가 있으면 한글 이름과 원어가 따로 한 항목씩이다. */
  term: string;
  /** 창에 보이는 설명. 마크다운 강조 기호는 뺀다. */
  meaning: string;
  /** 정의가 나온 문서. 프로젝트 기준 상대 경로, 같은 문서에서 뽑았으면 빈 글자. */
  source: string;
}

const LIST_DEF = /^\s*[-*] \*\*([^*\n]{2,40})\*\*\s*(?::|：|—|–| - )\s*([^\n]{8,400})$/gm;
const BOLD_DEF = /\*\*([^*\n]{2,40})\*\*(?:\s?\([^)\n]{1,40}\))?(?:은|는|이란|란) ((?:(?!\.\s)[^\n]){5,400}?(?:이다|한다|말한다|뜻한다|의미한다|가리킨다)\.)/g;
const PAREN_DEF = /(?:^|[\s(])([가-힣][가-힣A-Za-z0-9 -]{1,24}\([A-Za-z][A-Za-z0-9 ,-]{1,40}\))(?:은|는|이란|란) ((?:(?!\.\s)[^\n]){5,400}?(?:이다|한다|말한다|뜻한다|의미한다|가리킨다)\.)/g;
const MEANING_MAX = 240;
const DEF_END = /(?:이다|것|말한다|뜻한다|의미한다|가리킨다)\.?$/;

function isListDefinition(rawTerm: string, meaning: string): boolean {
  const paren = /^([^(]+?)\s*\([^)]*[A-Za-z][^)]*\)$/.exec(rawTerm.replace(/`/g, "").trim());
  return (!!paren && paren[1]!.length >= 3) || DEF_END.test(meaning.split(/(?<=\.)\s/)[0]!.trim());
}

/**
 * `코사인 유사도(Cosine Similarity)` → 한글 이름과 원어. 수식 · 숫자 · 날짜가 든 이름, 중간에 괄호가 낀 이름,
 * 두 글자 이하 영문 약어는 용어로 보지 않는다.
 */
export function termNames(raw: string): string[] {
  const text = raw.replace(/`/g, "").trim();
  if (/\$|\/|\+|^\d/.test(text)) return [];
  const paren = /^(.+?)\s*\(([^)]+)\)$/.exec(text);
  if (paren && /[()]/.test(paren[1]!)) return [];
  const names = paren ? [paren[1]!.trim(), ...paren[2]!.split(/,\s*/).map(s => s.trim()).filter(s => /^[A-Za-z][A-Za-z0-9 .-]+$/.test(s))] : [text];
  return names.filter(name => name.length >= 2 && name.length <= 30 && /[가-힣A-Za-z]/.test(name)
    && !/[()]|\d$|\d{4}/.test(name) && !/^[A-Za-z]{1,2}$/.test(name));
}

function cleanMeaning(text: string): string {
  const plain = text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  return plain.length > MEANING_MAX ? `${plain.slice(0, MEANING_MAX - 1)}…` : plain;
}

/** 글 한 편에서 정의를 뽑는다. 같은 용어가 여러 번 정의되면 처음 것. */
export function extractDefinitions(text: string, source = ""): GlossaryEntry[] {
  const found = new Map<string, GlossaryEntry>();
  for (const pattern of [LIST_DEF, BOLD_DEF, PAREN_DEF]) {
    for (const match of text.matchAll(pattern)) {
      if (pattern === LIST_DEF && !isListDefinition(match[1]!, match[2]!)) continue;
      const meaning = cleanMeaning(match[2]!);
      for (const term of termNames(match[1]!)) if (!found.has(term)) found.set(term, { term, meaning, source });
    }
  }
  return [...found.values()];
}

/** 앞 목록이 이긴다 — 같은 문서 정의를 먼저 넘긴다. */
export function mergeGlossary(...lists: GlossaryEntry[][]): GlossaryEntry[] {
  const merged = new Map<string, GlossaryEntry>();
  for (const list of lists) for (const entry of list) if (!merged.has(entry.term)) merged.set(entry.term, entry);
  return [...merged.values()];
}

export type TermPart = { text: string; entry?: GlossaryEntry };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 글을 일반 글 · 용어 조각으로 나눈다. 긴 용어가 먼저 맞는다. 앞뒤가 다른 글자에 붙은 영문 · 숫자면 용어로 보지 않는다
 * (한글 뒤의 조사는 허용). `seen` 에 이미 있는 용어는 밑줄을 다시 달지 않는다 — 한 글에서 처음 나올 때만.
 */
export function splitTerms(text: string, entries: GlossaryEntry[], seen?: Set<string>): TermPart[] {
  if (!entries.length || !text) return [{ text }];
  const byTerm = new Map(entries.map(e => [e.term, e]));
  const pattern = new RegExp(`(?<![가-힣A-Za-z0-9])(${[...byTerm.keys()].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![A-Za-z0-9])`, "g");
  const parts: TermPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const term = match[1]!;
    if (seen?.has(term)) continue;
    seen?.add(term);
    if (match.index! > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: term, entry: byTerm.get(term)! });
    last = match.index! + term.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
