import { useEffect, useRef, useState } from "react";
import type { CanvasDocument } from "./canvasDocument.js";

const empty = (): CanvasDocument => ({ items: [], links: [] });
type Saved = CanvasDocument & { alias: string; version: string; error?: string };
function unpack(body: Saved): CanvasDocument { const { alias: _alias, version: _version, error: _error, ...doc } = body; return doc; }

export function useCanvasDocument(project: string, revision: number) {
  const [, render] = useState(0);
  const bump = () => render(n => n + 1);
  const session = useRef({ doc: empty(), version: "", saved: "", loading: true, saving: false, error: "", conflict: false, past: [] as CanvasDocument[], future: [] as CanvasDocument[], mergeKey: "", mergeAt: 0, retry: 0 });
  const s = session.current;
  const tabId = useRef("");
  if (!tabId.current) {
    try { tabId.current = sessionStorage.getItem("patchbay:canvas-tab") || crypto.randomUUID(); sessionStorage.setItem("patchbay:canvas-tab", tabId.current); }
    catch { tabId.current = crypto.randomUUID(); }
  }
  const draftKey = `patchbay:canvas-draft:${project}:${tabId.current}`;
  function preserve() {
    try { if (JSON.stringify(s.doc) !== s.saved) localStorage.setItem(draftKey, JSON.stringify({ doc: s.doc, version: s.version })); else localStorage.removeItem(draftKey); }
    catch { /* beforeunload still protects unsaved edits if browser storage is unavailable. */ }
  }
  async function load(recover: boolean) {
    try {
      const res = await fetch(`/api/board/document?alias=${encodeURIComponent(project)}`);
      const body = await res.json() as Saved;
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      // Never replace unsaved edits with an SSE refresh or a slow initial response.
      if (!recover && (s.saving || JSON.stringify(s.doc) !== s.saved)) return;
      const server = unpack(body), serialized = JSON.stringify(server);
      if (!recover && serialized === JSON.stringify(s.doc)) { s.version = body.version; return; }
      let draft: { doc: CanvasDocument; version: string } | null = null;
      try { draft = recover ? JSON.parse(localStorage.getItem(draftKey) ?? "null") : null; } catch { /* Ignore malformed browser draft. */ }
      s.version = body.version; s.saved = serialized;
      s.doc = draft?.doc && Array.isArray(draft.doc.items) && Array.isArray(draft.doc.links) ? draft.doc : server;
      s.conflict = Boolean(draft && draft.version !== body.version && JSON.stringify(s.doc) !== serialized);
      s.error = s.conflict ? "다른 창의 변경과 복구한 편집이 다릅니다. 내 변경을 내보낸 뒤 최신 내용을 불러오세요." : "";
      s.past = []; s.future = []; s.loading = false;
      preserve(); bump();
    } catch (error) { s.loading = false; s.error = error instanceof Error ? error.message : String(error); bump(); }
  }
  useEffect(() => { void load(true); }, [project]); // Component is keyed by project.
  useEffect(() => { if (!s.loading && !s.error && !s.saving && JSON.stringify(s.doc) === s.saved) void load(false); }, [revision]);

  function commit(next: CanvasDocument, mergeKey = "", history = true) {
    if (s.loading || !s.version || JSON.stringify(next) === JSON.stringify(s.doc)) return;
    if (history) {
      if (!mergeKey || mergeKey !== s.mergeKey || Date.now() - s.mergeAt > 900) s.past = [...s.past.slice(-79), s.doc];
      s.future = []; s.mergeKey = mergeKey; s.mergeAt = Date.now();
    }
    s.doc = next; if (!s.conflict) s.error = ""; preserve(); bump();
  }
  function undo() {
    const previous = s.past.pop();
    if (!previous) return;
    s.future.push(s.doc); s.doc = previous; s.mergeKey = ""; preserve(); bump();
  }
  function redo() {
    const next = s.future.pop();
    if (!next) return;
    s.past.push(s.doc); s.doc = next; s.mergeKey = ""; preserve(); bump();
  }
  async function save() {
    if (s.loading || s.saving || s.conflict || !s.version || JSON.stringify(s.doc) === s.saved) return;
    s.saving = true; s.error = ""; bump();
    const doc = s.doc, submitted = JSON.stringify(doc);
    try {
      const res = await fetch("/api/board/document", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: project, version: s.version, board: doc }) });
      const body = await res.json() as Saved;
      if (!res.ok) { s.conflict = res.status === 409; throw new Error(body.error ?? `HTTP ${res.status}`); }
      s.version = body.version; s.saved = JSON.stringify(unpack(body));
      if (JSON.stringify(s.doc) === submitted) s.doc = unpack(body);
      preserve();
    } catch (error) { s.error = error instanceof Error ? error.message : String(error); preserve(); }
    finally { s.saving = false; bump(); }
  }
  useEffect(() => {
    if (s.loading || s.saving || s.error || JSON.stringify(s.doc) === s.saved) return;
    const timer = setTimeout(() => void save(), 450);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (JSON.stringify(s.doc) !== s.saved) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => { preserve(); window.removeEventListener("beforeunload", warn); };
  }, [project]);
  return { doc: s.doc, current: () => s.doc, isDirty: () => JSON.stringify(s.doc) !== s.saved, refresh: () => load(false), loading: s.loading, saving: s.saving, dirty: JSON.stringify(s.doc) !== s.saved, error: s.error, conflict: s.conflict, canUndo: s.past.length > 0, canRedo: s.future.length > 0, commit, undo, redo, save, retry: () => { s.error = ""; bump(); if (!s.version) void load(true); else void save(); }, reload: () => { if (confirm("저장하지 않은 편집을 버리고 최신 내용을 불러올까요? 먼저 내보내기로 보관할 수 있습니다.")) { try { localStorage.removeItem(draftKey); } catch { /* no draft */ } s.loading = true; s.saved = JSON.stringify(s.doc); s.error = ""; s.conflict = false; bump(); void load(true); } } };
}
