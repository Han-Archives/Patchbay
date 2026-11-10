import { Fragment, useMemo, useState } from "react";
import { chatTokens, imageHref, isChatImage, projectFileHref } from "./chatLinks.js";
import { extractDefinitions, mergeGlossary } from "./glossary.js";
import { TermContext, TermText, useGlossary } from "./TermText.js";

/**
 * 대화방 · 상담 창의 메시지 글. 웹 주소는 새 탭으로 열고, 산출물 경로는 「열기 · 받기」 둘을 단다.
 * 사진·문서 이미지와 마크다운 이미지는 본문에서 미리 보고 원본을 열거나 받는다 (2026-10-30).
 * `bold` 는 상담자 · 대화방 Agent 답처럼 `**강조**` 를 쓰는 글에만 켠다. 강조는 `.chat-strong` 으로 따로 보인다 (2026-10-26).
 * 마크다운 표(머리 줄 · `---` 구분 줄 · 본문 줄)는 표로 그린다 (사용자 요청 2026-10-26).
 * `bold` 인 글은 `#` 제목 줄과 `` `코드` `` 도 기호 대신 모양으로 보인다. 목록(`-`)은 그대로 둔다 (사용자 결정 2026-10-26).
 * `highlightRequests`는 모델 답에서 사용자가 직접 해야 할 요청 문장을 빨간색으로 표시한다.
 * 정의가 있는 용어는 점선 밑줄 · 풀이 창으로 보인다. 같은 글의 정의가 프로젝트 문서의 정의보다 앞선다 (2026-11-08).
 */
export function ChatText({ text, project, bold = false, highlightRequests = false }: { text: string; project: string; bold?: boolean; highlightRequests?: boolean }) {
  const projectTerms = useGlossary(project);
  const entries = useMemo(() => mergeGlossary(extractDefinitions(text), projectTerms), [text, projectTerms]);
  return (
    <TermContext.Provider value={{ entries, seen: new Set() }}>
      {chatBlocks(text, bold).map((block, i) =>
        typeof block === "string" ? (
          // 한 덩이로 감싼다 — 메시지 칸이 세로 flex라 강조 · 링크가 따로 떨어져 줄이 끊기지 않게.
          <span key={i}><RequestInline text={block} project={project} bold={bold} enabled={highlightRequests} /></span>
        ) : "heading" in block ? (
          <div key={i} className={`chat-heading is-h${block.level}`}><RequestInline text={block.heading} project={project} bold enabled={highlightRequests} /></div>
        ) : (
          <div key={i} className="chat-table-wrap">
            <table className="chat-table">
              <thead>
                <tr>{block.head.map((cell, j) => <th key={j}><RequestInline text={cell} project={project} bold enabled={highlightRequests} /></th>)}</tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>{block.head.map((_, j) => <td key={j}><RequestInline text={row[j] ?? ""} project={project} bold enabled={highlightRequests} /></td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </TermContext.Provider>
  );
}

type ChatTable = { head: string[]; rows: string[][] };
type ChatHeading = { heading: string; level: 1 | 2 | 3 };
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const tableCells = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));

/** 글을 일반 글 · 표 · 제목 줄로 나눈다. 표 · 제목 앞뒤 줄바꿈 하나는 그 칸이 대신한다. 제목은 `headings` 일 때만, ``` 울타리 안은 빼고. */
export function chatBlocks(text: string, headings = false): (string | ChatTable | ChatHeading)[] {
  const lines = text.split("\n");
  const blocks: (string | ChatTable | ChatHeading)[] = [];
  let plain: string[] = [];
  let fence: string | null = null;
  const flush = () => { if (plain.length) blocks.push(plain.join("\n")); plain = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line.trimEnd());
    if (marker) {
      if (!fence) fence = marker[1]!;
      else if (marker[1]![0] === fence[0] && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = null;
      plain.push(line);
      continue;
    }
    const heading = headings && !fence ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (heading) {
      if (plain.length && plain[plain.length - 1] === "") plain.pop();
      flush();
      blocks.push({ heading: heading[2]!, level: Math.min(heading[1]!.length, 3) as 1 | 2 | 3 });
      if (lines[i + 1] === "") i++;
      continue;
    }
    if (!fence && line.trim().startsWith("|") && TABLE_RULE.test(lines[i + 1] ?? "") && lines[i + 1]!.includes("-")) {
      const head = tableCells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim().startsWith("|")) rows.push(tableCells(lines[i++]!));
      i--;
      if (plain.length && plain[plain.length - 1] === "") plain.pop();
      flush();
      blocks.push({ head, rows });
      if (lines[i + 1] === "") i++;
      continue;
    }
    plain.push(line);
  }
  flush();
  return blocks;
}

/** 명시한 요청과 요청형 문장을 강조한다. 코드·인용은 판정에서 제외하며 원문은 보존한다. */
function requestParts(text: string): { text: string; request: boolean }[] {
  const parts: { text: string; request: boolean }[] = [];
  const push = (text: string, request: boolean) => {
    const previous = parts.at(-1);
    if (previous?.request === request) previous.text += text;
    else parts.push({ text, request });
  };
  let fence: string | null = null;
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line.trimEnd());
    if (marker) {
      if (!fence) fence = marker[1]!;
      else if (marker[1]![0] === fence[0] && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = null;
      push(line, false);
      continue;
    }
    if (fence || /^\s*>/.test(line) || /^(?: {4}|\t)/.test(line)) {
      push(line, false);
      continue;
    }
    // 원래 글자 위치를 유지해 코드·URL 안의 마침표에서 문장이 끊기지 않게 한다.
    const visible = line.replace(/`+[^`\n]*`+|"[^"\n]*"|“[^”\n]*”|「[^」\n]*」|https?:\/\/\S+/g, value => " ".repeat(value.length));
    const ends = [...visible.matchAll(/[.!?。！？]+(?=\s|$)/g)].map(match => match.index! + match[0].length);
    if (ends.at(-1) !== line.length) ends.push(line.length);
    let start = 0;
    for (const end of ends) {
      const sentence = visible.slice(start, end).replace(/\*\*|__/g, "").trim();
      const request = /(?:주\s*세요|주십시오|주시겠(?:어요|습니까)|주실\s*수\s*있(?:나요|을까요|습니까)|하시겠(?:어요|습니까)|하세요|하십시오|부탁(?:드립니다|드려요)|바랍니다|(?:하|주)시면\s*됩니다)[.!?。！？]*$/.test(sentence)
        || /^(?:[-*+]\s+|\d+[.)]\s+)?직접 하실 일\s*[:：]\s*\S/.test(sentence);
      push(line.slice(start, end), request);
      start = end;
    }
  }
  return parts;
}

function RequestInline({ text, project, bold, enabled }: { text: string; project: string; bold: boolean; enabled: boolean }) {
  if (!enabled) return <Inline text={text} project={project} bold={bold} />;
  return <>{requestParts(text).map((part, i) => part.request
    ? <span key={i} className="chat-user-request"><Inline text={part.text} project={project} bold={bold} /></span>
    : <Inline key={i} text={part.text} project={project} bold={bold} />)}</>;
}

function Inline({ text, project, bold }: { text: string; project: string; bold: boolean }) {
  const parts = bold ? text.split(/(\*\*[^*\n]+\*\*)/g) : [text];
  return (
    <>
      {parts.map((part, i) =>
        bold && /^\*\*[^*\n]+\*\*$/.test(part) ? (
          <b key={i} className="chat-strong">
            <Coded text={part.slice(2, -2)} project={project} terms={false} />
          </b>
        ) : bold ? (
          <Coded key={i} text={part} project={project} />
        ) : (
          <Linked key={i} text={part} project={project} />
        ),
      )}
    </>
  );
}

/** `` `코드` `` 는 고정폭 글자로. 안의 경로 · 주소는 그대로 열린다. */
function Coded({ text, project, terms = true }: { text: string; project: string; terms?: boolean }) {
  return (
    <>
      {text.split(/(`[^`\n]+`)/g).map((part, i) =>
        /^`[^`\n]+`$/.test(part) ? (
          <code key={i} className="chat-code"><Linked text={part.slice(1, -1)} project={project} terms={false} /></code>
        ) : (
          <Linked key={i} text={part} project={project} terms={terms} />
        ),
      )}
    </>
  );
}

function Linked({ text, project, terms = true }: { text: string; project: string; terms?: boolean }) {
  return (
    <>
      {chatTokens(text).map((token, i) => {
        if (token.kind === "image") {
          const href = imageHref(project, token.target);
          return href ? <ChatImage key={i} href={href} label={token.alt || "이미지"} /> : <Fragment key={i}>{token.text}</Fragment>;
        }
        if (token.kind === "url") {
          if (isChatImage(token.href)) return <ChatImage key={i} href={token.href} label={token.text} />;
          return (
            <a key={i} className="chat-link" href={token.href} target="_blank" rel="noreferrer">
              {token.text}
            </a>
          );
        }
        if (token.kind === "file") {
          if (isChatImage(token.path)) return <ChatImage key={i} href={projectFileHref(project, token.path)} label={token.label || token.path} />;
          return (
            <span key={i} className="chat-file">
              <a href={projectFileHref(project, token.path)} target="_blank" rel="noreferrer" title="새 탭에서 열기">
                {token.label || token.path}
              </a>
              <a className="chat-file-get" href={projectFileHref(project, token.path, true)} download aria-label={`${token.path} 받기`}>
                받기
              </a>
            </span>
          );
        }
        return terms ? <TermText key={i} text={token.text} /> : <Fragment key={i}>{token.text}</Fragment>;
      })}
    </>
  );
}

/** 문서 캡처·사진을 메시지 폭 안에서 보여 주고, 실패해도 원본 링크를 남긴다. */
function ChatImage({ href, label }: { href: string; label: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const local = href.startsWith("/api/project-file/") || href.startsWith("/api/refs/raw?");
  const download = local ? `${href}${href.includes("?") ? "&" : "?"}download=1` : null;
  return <span className="chat-media">
    {failed !== href ? <a className="chat-media-open" href={href} target="_blank" rel="noreferrer" aria-label={`${label} 원본 열기`}>
      <img src={href} alt={label} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(href)} />
    </a> : <span className="chat-media-error" role="status">이미지 미리보기를 불러오지 못했습니다.</span>}
    <span className="chat-media-caption"><a href={href} target="_blank" rel="noreferrer">{label}</a>
      {download ? <a className="chat-file-get" href={download} download aria-label={`${label} 받기`}>받기</a> : null}
    </span>
  </span>;
}
