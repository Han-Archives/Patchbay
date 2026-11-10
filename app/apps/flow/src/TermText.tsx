import { createContext, Fragment, useContext, useEffect, useRef, useState } from "react";
import { splitTerms, type GlossaryEntry } from "./glossary.js";

/**
 * 용어 풀이 창. 정의가 있는 용어에만 점선 밑줄을 달고, 누르면 단어 바로 옆에 작은 창을 띄운다 (사용자 결정 2026-11-08).
 * 창은 오른쪽 대화창(`.workspace-side`) 안에서는 단어 왼쪽, 그 밖에서는 오른쪽. 그쪽에 자리가 모자라면 반대쪽.
 */

export const TermContext = createContext<{ entries: GlossaryEntry[]; seen: Set<string> } | null>(null);

const cache = new Map<string, Promise<GlossaryEntry[]>>();

/** 프로젝트 문서 전체에서 뽑은 정의. 프로젝트마다 한 번만 받는다. */
export function useGlossary(project: string): GlossaryEntry[] {
  const [entries, setEntries] = useState<GlossaryEntry[]>([]);
  useEffect(() => {
    if (!project) return;
    let alive = true;
    let pending = cache.get(project);
    if (!pending) {
      pending = fetch(`/api/glossary?${new URLSearchParams({ alias: project })}`)
        .then(async (res) => (res.ok ? ((await res.json()) as { entries?: GlossaryEntry[] }).entries ?? [] : []))
        .catch(() => []);
      cache.set(project, pending);
    }
    void pending.then((list) => { if (alive) setEntries(list); });
    return () => { alive = false; };
  }, [project]);
  return entries;
}

/** 글 조각에서 용어를 찾아 밑줄을 단다. `TermContext` 가 없으면 글 그대로. */
export function TermText({ text }: { text: string }) {
  const ctx = useContext(TermContext);
  if (!ctx) return <>{text}</>;
  return <>{splitTerms(text, ctx.entries, ctx.seen).map((part, i) => part.entry ? <Term key={i} entry={part.entry} text={part.text} /> : <Fragment key={i}>{part.text}</Fragment>)}</>;
}

const POP_WIDTH = 280;
const GAP = 8;

function Term({ entry, text }: { entry: GlossaryEntry; text: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ side: "left" | "right"; top: number; x: number } | null>(null);

  useEffect(() => {
    if (!place) return;
    const close = (event: Event) => {
      const target = event.target as Node | null;
      if (target && (button.current?.contains(target) || pop.current?.contains(target))) return;
      setPlace(null);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setPlace(null); button.current?.focus(); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", key);
    };
  }, [place]);

  const toggle = () => {
    if (place || !button.current) { setPlace(null); return; }
    const r = button.current.getBoundingClientRect();
    let side: "left" | "right" = button.current.closest(".workspace-side") ? "left" : "right";
    if (side === "right" && r.right + GAP + POP_WIDTH > window.innerWidth) side = "left";
    else if (side === "left" && r.left - GAP - POP_WIDTH < 0) side = "right";
    const top = Math.max(GAP, Math.min(r.top - 6, window.innerHeight - 180));
    setPlace({ side, top, x: side === "right" ? r.right + GAP : window.innerWidth - r.left + GAP });
  };

  return (
    <>
      <button ref={button} type="button" className="term" aria-expanded={!!place} onClick={toggle}>{text}</button>
      {place ? (
        <span ref={pop} role="dialog" aria-label={`${entry.term} 풀이`} className={`term-pop is-${place.side}`}
          style={{ top: place.top, ...(place.side === "right" ? { left: place.x } : { right: place.x }) }}>
          <b>{entry.term}</b>
          <span>{entry.meaning}</span>
          {entry.source ? <small>{entry.source}</small> : null}
        </span>
      ) : null}
    </>
  );
}
