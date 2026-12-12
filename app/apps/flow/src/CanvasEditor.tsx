import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Background, Controls, MiniMap, ReactFlow, ReactFlowProvider, ConnectionMode, MarkerType, SelectionMode, applyNodeChanges, applyEdgeChanges, type Edge, type Connection, type ReactFlowInstance } from "@xyflow/react";
import { CanvasCard, type CanvasNode } from "./CanvasCard.js";
import { FilePeek } from "./FilePeek.js";
import { useCanvasDocument } from "./useCanvasDocument.js";
import { alignItems, bounds, canvasColor, canvasId, CANVAS_COLORS, deleteItems, duplicateItems, exportCanvas, groupItems, importCanvas, itemSize, linkId, makeItem, mediaUrl, mergeCanvas, moveItems, type Alignment, type CanvasDocument, type CanvasItem, type CanvasLink } from "./canvasDocument.js";
import "@xyflow/react/dist/style.css";
import "./canvasEditor.css";

const nodeTypes = { canvas: CanvasCard };
type Dialog = { kind: "file" | "link"; value: string };
const sideNames = { top: "위", right: "오른쪽", bottom: "아래", left: "왼쪽" };
function sourcePath(item: CanvasItem) {
  if (item.kind === "file") return item.ref.startsWith("attachment:") ? null : item.ref;
  if (item.kind === "neo4j") return item.ref;
  if (item.kind === "port") return item.ref.match(/^(?:source|skill|artifact):(.+)$/)?.[1] ?? null;
  return null;
}
function targetIsInput(target: EventTarget | null) { return target instanceof Element && Boolean(target.closest("input,textarea,select,[contenteditable=true],dialog")); }

export function CanvasEditor({ project, revision, tools }: { project: string; revision: number; tools?: ReactNode }) {
  return <ReactFlowProvider><Editor project={project} revision={revision} tools={tools} /></ReactFlowProvider>;
}
function Editor({ project, revision, tools }: { project: string; revision: number; tools?: ReactNode }) {
  const session = useCanvasDocument(project, revision), { doc } = session;
  const [selected, setSelected] = useState<string[]>([]), [selectedEdges, setSelectedEdges] = useState<string[]>([]);
  const [nodes, setNodes] = useState<CanvasNode[]>([]), [edges, setEdges] = useState<Edge[]>([]);
  const [editing, setEditing] = useState<string | null>(null), [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState(""), [error, setError] = useState(""), [peek, setPeek] = useState<string | null>(null);
  const [sourceRevision, setSourceRevision] = useState(0);
  const [busy, setBusy] = useState(false), [search, setSearch] = useState("");
  const [projectFiles, setProjectFiles] = useState<string[]>([]);
  useEffect(() => {
    if (dialog?.kind !== "file") return;
    const controller = new AbortController();
    void fetch(`/api/room/files?alias=${encodeURIComponent(project)}`, { signal: controller.signal }).then(res => res.json()).then(body => setProjectFiles(Array.isArray(body.files) ? body.files : [])).catch(() => undefined);
    return () => controller.abort();
  }, [project, dialog?.kind]);
  const flow = useRef<ReactFlowInstance<CanvasNode> | null>(null), stage = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<{ doc: CanvasDocument; id: string; ids: string[] } | null>(null);
  const inputFiles = useRef<HTMLInputElement | null>(null), inputCanvas = useRef<HTMLInputElement | null>(null);

  function patch(id: string, changes: Partial<CanvasItem>, key = "") {
    const current = session.current();
    session.commit({ ...current, items: current.items.map(item => item.id === id ? { ...item, ...changes } : item) }, key);
  }
  function patchLink(id: string, changes: Partial<CanvasLink>, key = "") {
    const current = session.current();
    session.commit({ ...current, links: current.links.map(link => linkId(link) === id ? { ...link, ...changes } : link) }, key);
  }
  function edit(id: string) { setSelected([id]); setSelectedEdges([]); setEditing(id); }
  function resize(id: string, box: { x: number; y: number; width: number; height: number }) { patch(id, { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) }); }
  // Saved geometry is authoritative; transient changes stay in React Flow until gesture end.
  const canvasNodes = useMemo(() => doc.items.map((item, index): CanvasNode => ({ id: item.id, type: "canvas", position: { x: item.x, y: item.y }, data: { item, project, edit, resize, sourceRevision }, style: { ...itemSize(item), ...(item.kind === "group" ? { pointerEvents: "none" as const } : {}) }, zIndex: item.kind === "group" ? index : 1000 + index, selected: selected.includes(item.id), dragHandle: item.kind === "group" ? ".canvas-group-drag" : ".canvas-card-head" })), [doc.items, project, selected, sourceRevision]);
  const canvasEdges = useMemo(() => doc.links.map((link): Edge => ({ id: linkId(link), source: link.from, target: link.to, sourceHandle: link.fromSide ?? "right", targetHandle: link.toSide ?? "left", label: link.label, type: "default", selected: selectedEdges.includes(linkId(link)), style: { stroke: canvasColor(link.color), strokeWidth: 2 }, ...(link.fromEnd === "arrow" ? { markerStart: { type: MarkerType.ArrowClosed, color: canvasColor(link.color) } } : {}), ...(link.toEnd !== "none" ? { markerEnd: { type: MarkerType.ArrowClosed, color: canvasColor(link.color) } } : {}), reconnectable: true })), [doc.links, selectedEdges]);
  useEffect(() => setNodes(canvasNodes), [canvasNodes]);
  useEffect(() => setEdges(canvasEdges), [canvasEdges]);
  useEffect(() => { if (doc.viewport && flow.current && !gesture.current) void flow.current.setViewport(doc.viewport); }, [session.loading]);
  const item = doc.items.find(i => i.id === (editing ?? selected[0]));
  const edge = doc.links.find(l => linkId(l) === selectedEdges[0]);
  const inspectorOpen = Boolean(item || edge || selected.length > 1);
  function closeInspector() { setSelected([]); setSelectedEdges([]); setEditing(null); }

  function center() {
    const rect = stage.current?.getBoundingClientRect();
    return rect && flow.current ? flow.current.screenToFlowPosition({ x: rect.left + rect.width / 2 - 150, y: rect.top + rect.height / 2 - 100 }) : { x: 0, y: 0 };
  }
  function add(kind: CanvasItem["kind"], ref = "", position = center()) {
    const created = makeItem(kind, position.x, position.y, ref), current = session.current();
    session.commit({ ...current, items: kind === "group" ? [created, ...current.items] : [...current.items, created] });
    edit(created.id);
    return created;
  }
  function duplicate() {
    const result = duplicateItems(session.current(), selected);
    session.commit(result.doc); setSelected(result.selected); setEditing(null);
  }
  function remove() { session.commit(deleteItems(session.current(), selected, selectedEdges)); setSelected([]); setSelectedEdges([]); setEditing(null); }
  function group() { const result = groupItems(session.current(), selected); session.commit(result.doc); edit(result.id); }
  function connect(connection: Connection) {
    if (!connection.source || !connection.target) return;
    const current = session.current();
    session.commit({ ...current, links: [...current.links, { id: canvasId(), from: connection.source, to: connection.target, fromSide: connection.sourceHandle as CanvasLink["fromSide"] ?? "right", toSide: connection.targetHandle as CanvasLink["toSide"] ?? "left", fromEnd: "none", toEnd: "arrow" }] });
  }
  function startDrag(node: CanvasNode) { gesture.current = { doc: session.current(), id: node.id, ids: selected.includes(node.id) ? selected : [node.id] }; }
  function drag(node: CanvasNode, stop: boolean) {
    const start = gesture.current, original = start?.doc.items.find(i => i.id === start.id);
    if (!start || !original) return;
    const next = moveItems(start.doc, start.ids, node.position.x - original.x, node.position.y - original.y);
    if (stop) { gesture.current = null; session.commit(next); }
    else setNodes(current => current.map(n => { const moved = next.items.find(i => i.id === n.id); return moved ? { ...n, position: { x: moved.x, y: moved.y } } : n; }));
  }
  function download() {
    const blob = new Blob([JSON.stringify(exportCanvas(session.current()), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${project}.canvas`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(".canvas를 내보냈습니다. 첨부는 파일 카드의 ‘첨부 받기’로 받아 attachments 폴더에 함께 보관하세요.");
  }
  async function importFile(file: File) {
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error(".canvas 파일은 10MB 이하여야 합니다.");
      const imported = importCanvas(JSON.parse(await file.text()));
      session.commit(mergeCanvas(session.current(), imported)); setNotice(`${imported.items.length}개 카드를 합쳤습니다. 파일 카드는 현재 프로젝트의 상대 경로로 열며 첨부 파일은 별도입니다.`);
      setTimeout(() => void flow.current?.fitView({ padding: 0.15 }), 100);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }
  async function upload(files: File[], point = center()) {
    setBusy(true); setError("");
    try {
      for (const [index, file] of files.entries()) {
        if (file.name.endsWith(".canvas")) { await importFile(file); continue; }
        if (file.size > 20 * 1024 * 1024) throw new Error("첨부 파일은 20MB 이하여야 합니다.");
        const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] ?? ""); reader.onerror = reject; reader.readAsDataURL(file); });
        const res = await fetch("/api/board/attachments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: project, name: file.name, data }) });
        const body = await res.json() as { ref?: string; error?: string };
        if (!res.ok || !body.ref) throw new Error(body.error ?? "첨부를 저장하지 못했습니다.");
        const created = add("file", body.ref, { x: point.x + index * 40, y: point.y + index * 40 });
        patch(created.id, { title: file.name });
      }
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  function pasteText(text: string, point = center()) {
    try {
      const raw = JSON.parse(text) as { patchbayClipboard?: boolean; document?: CanvasDocument };
      if (raw.patchbayClipboard && raw.document) {
        const copied = duplicateItems(raw.document, raw.document.items.map(i => i.id), 0).doc;
        const box = bounds(copied.items);
        const moved = moveItems(copied, copied.items.map(i => i.id), point.x - box.x, point.y - box.y);
        const current = session.current(); session.commit({ ...current, items: [...current.items, ...moved.items], links: [...current.links, ...moved.links] }); setSelected(moved.items.map(i => i.id)); return;
      }
    } catch { /* Ordinary pasted text becomes a memo. */ }
    if (/^https?:\/\/\S+$/i.test(text.trim())) add("link", text.trim(), point);
    else { const created = add("text", "", point); patch(created.id, { title: text.split("\n")[0]?.slice(0, 80) || "메모", text }); }
  }
  function copiedDocument() { const result = duplicateItems(session.current(), selected, 0).doc; return { items: result.items.slice(doc.items.length), links: result.links.slice(doc.links.length) }; }
  async function architecture() {
    setBusy(true); setError("");
    try {
      await session.save();
      if (session.isDirty()) throw new Error("현재 편집을 먼저 저장하거나 내보내세요.");
      const res = await fetch("/api/board/architecture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: project }) });
      const body = await res.json() as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "아키텍처를 불러오지 못했습니다.");
      await session.refresh(); setNotice("아키텍처 구조를 채웠습니다. 기존 카드와 배치 위치를 보존했습니다.");
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  const matches = search ? doc.items.filter(i => `${i.title}\n${i.text ?? ""}\n${i.ref}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())) : [];
  return <section className="canvas-editor" aria-label="배치도 편집기" tabIndex={0}
    onKeyDown={event => {
      if (targetIsInput(event.target)) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === "z") { event.preventDefault(); event.shiftKey ? session.redo() : session.undo(); }
      else if (command && event.key.toLowerCase() === "y") { event.preventDefault(); session.redo(); }
      else if (command && event.key.toLowerCase() === "a") { event.preventDefault(); setSelected(doc.items.map(i => i.id)); }
      else if (command && event.key.toLowerCase() === "d") { event.preventDefault(); duplicate(); }
      else if (command && event.key.toLowerCase() === "s") { event.preventDefault(); void session.save(); }
      else if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); remove(); }
      else if (event.key === "Escape") { setEditing(null); setSelected([]); setSelectedEdges([]); }
      else if (event.key.startsWith("Arrow") && selected.length) { event.preventDefault(); const step = event.shiftKey ? 20 : 2; session.commit(moveItems(session.current(), selected, event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0, event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0), "keyboard-move"); }
    }}
    onCopy={event => { if (targetIsInput(event.target) || !selected.length || window.getSelection()?.toString()) return; event.preventDefault(); event.clipboardData.setData("text/plain", JSON.stringify({ patchbayClipboard: true, document: copiedDocument() })); }}
    onPaste={event => { if (targetIsInput(event.target)) return; event.preventDefault(); const files = [...event.clipboardData.files]; if (files.length) void upload(files); else pasteText(event.clipboardData.getData("text/plain")); }}>
    <header className="canvas-heading"><div><h2>배치도</h2><p>메모와 자료를 놓고, 생각을 연결하세요.</p></div><span className={`canvas-save-status ${session.error ? "is-error" : ""}`} role="status">{session.loading ? "불러오는 중" : session.saving ? "저장 중…" : session.error ? "저장 확인 필요" : session.dirty ? "저장 대기" : "모든 변경 저장됨"}</span></header>
    <div className="canvas-toolbar" role="toolbar" aria-label="카드와 파일">
      <button disabled={session.loading} onClick={() => add("text")}>＋ 메모</button><button disabled={session.loading} onClick={() => setDialog({ kind: "file", value: "" })}>문서 · 파일</button><button disabled={session.loading || busy} onClick={() => inputFiles.current?.click()}>이미지 · 미디어</button><button disabled={session.loading} onClick={() => setDialog({ kind: "link", value: "https://" })}>웹 링크</button><button disabled={session.loading} onClick={() => selected.length ? group() : add("group")}>그룹</button>
      <span className="canvas-toolbar-separator" /><button disabled={!session.canUndo} onClick={session.undo} title="⌘/Ctrl Z">↶ 실행 취소</button><button disabled={!session.canRedo} onClick={session.redo} title="⌘/Ctrl Shift Z">↷ 다시 실행</button>
      <span className="canvas-toolbar-spacer" /><button disabled={session.loading} onClick={() => inputCanvas.current?.click()}>가져오기</button><button onClick={download}>내보내기</button>
      <input ref={inputFiles} type="file" multiple hidden onChange={event => { void upload([...event.target.files ?? []]); event.target.value = ""; }} />
      <input ref={inputCanvas} type="file" accept=".canvas,application/json" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void importFile(file); event.target.value = ""; }} />
    </div>
    {(error || session.error) ? <div className="canvas-alert" role="alert"><span>{error || session.error}</span>{session.error ? <><button onClick={session.retry} disabled={session.saving || session.conflict}>저장 다시 시도</button><button onClick={download}>내 변경 내보내기</button><button onClick={session.reload}>최신 불러오기</button></> : <button onClick={() => setError("")}>닫기</button>}</div> : null}
    {notice ? <div className="canvas-notice" role="status">{notice}<button onClick={() => setNotice("")}>닫기</button></div> : null}
    <div className="canvas-workspace">
      <div ref={stage} className="canvas-stage" data-canvas="board" onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }} onDrop={event => { event.preventDefault(); if (session.loading) return; const point = flow.current?.screenToFlowPosition({ x: event.clientX, y: event.clientY }) ?? center(); const files = [...event.dataTransfer.files]; if (files.length) void upload(files, point); else { const text = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain"); if (text) pasteText(text, point); } }}>
        {!session.loading ? <ReactFlow<CanvasNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} connectionMode={ConnectionMode.Loose} defaultViewport={doc.viewport} fitView={!doc.viewport} minZoom={0.05} maxZoom={4} selectionOnDrag selectionMode={SelectionMode.Partial} panOnDrag={[1, 2]} panActivationKeyCode="Space" deleteKeyCode={null} multiSelectionKeyCode={["Meta", "Control", "Shift"]} selectNodesOnDrag onInit={instance => { flow.current = instance; }}
          onNodesChange={changes => { setNodes(current => applyNodeChanges(changes, current)); const selections = changes.filter(c => c.type === "select"); if (selections.length) { setEditing(null); setSelected(current => { const ids = new Set(current); for (const change of selections) { if (change.type === "select") { if (change.selected) ids.add(change.id); else ids.delete(change.id); } } return [...ids]; }); } }}
          onEdgesChange={changes => { setEdges(current => applyEdgeChanges(changes, current)); const selections = changes.filter(c => c.type === "select"); if (selections.length) setSelectedEdges(current => { const ids = new Set(current); for (const change of selections) { if (change.type === "select") { if (change.selected) ids.add(change.id); else ids.delete(change.id); } } return [...ids]; }); }}
          onConnect={connect} onReconnect={(old, connection) => { if (connection.source && connection.target) patchLink(old.id, { from: connection.source, to: connection.target, fromSide: connection.sourceHandle as CanvasLink["fromSide"], toSide: connection.targetHandle as CanvasLink["toSide"] }); }}
          onNodeDragStart={(_event, node) => startDrag(node)} onNodeDrag={(_event, node) => drag(node, false)} onNodeDragStop={(_event, node) => drag(node, true)}
          onSelectionDragStart={(_event, moving) => { if (moving[0]) startDrag(moving[0]); }} onSelectionDrag={(_event, moving) => { if (moving[0]) drag(moving[0], false); }} onSelectionDragStop={(_event, moving) => { if (moving[0]) drag(moving[0], true); }}
          onNodeDoubleClick={(_event, node) => { const path = sourcePath(node.data.item); if (path) setPeek(path); else edit(node.id); }} onEdgeDoubleClick={(_event, e) => { setSelected([]); setSelectedEdges([e.id]); }}
          onPaneClick={event => { closeInspector(); if (event.detail === 2) { const point = flow.current!.screenToFlowPosition({ x: event.clientX, y: event.clientY }); add("text", "", point); } }}
          onMoveEnd={(_event, viewport) => { if (session.loading) return; const current = session.current(); session.commit({ ...current, viewport }, "", false); }} proOptions={{ hideAttribution: true }}>
          <Background gap={24} size={1} color="#b4bdc7" /><Controls showInteractive={false} /><MiniMap<CanvasNode> pannable zoomable nodeColor={node => canvasColor(node.data.item.color)} />
        </ReactFlow> : <div className="canvas-empty">배치도를 불러오는 중…</div>}
        {!session.loading && !doc.items.length ? <div className="canvas-empty"><strong>첫 생각을 놓아보세요</strong><p>빈 곳을 두 번 누르면 메모가 생깁니다.<br />이미지와 파일은 여기로 끌어다 놓으세요.</p></div> : null}
        <div className="canvas-search nodrag"><input aria-label="배치도 검색" placeholder="카드 검색…" value={search} onChange={event => setSearch(event.target.value)} />{search ? <div className="canvas-search-results">{matches.length ? matches.slice(0, 30).map(i => <button key={i.id} onClick={() => { edit(i.id); void flow.current?.fitView({ nodes: [{ id: i.id }], padding: 0.8, maxZoom: 1 }); }}>{i.title || "제목 없음"}</button>) : <span>검색 결과 없음</span>}</div> : null}</div>
      </div>
      {inspectorOpen ? <aside className="canvas-inspector" aria-label="선택 편집"><button type="button" className="canvas-inspector-close" aria-label="선택 편집 닫기" onClick={closeInspector}>×</button>
        {selected.length > 1 ? <><h3>{selected.length}개 카드 선택</h3><div className="canvas-action-grid"><button onClick={duplicate}>복제</button><button onClick={group}>그룹으로 묶기</button><button onClick={remove}>선택 삭제</button></div><label>정렬<select defaultValue="" onChange={event => { if (event.target.value) session.commit(alignItems(session.current(), selected, event.target.value as Alignment)); event.target.value = ""; }}><option value="">정렬 선택</option>{Object.entries({ left: "왼쪽", center: "가로 가운데", right: "오른쪽", top: "위", middle: "세로 가운데", bottom: "아래", horizontal: "가로 간격 맞춤", vertical: "세로 간격 맞춤" }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><ColorPicker value="" onChange={color => { const current = session.current(); session.commit({ ...current, items: current.items.map(i => selected.includes(i.id) ? { ...i, color: color || undefined } : i) }); }} /></> : item && selectedEdges.length === 0 ? <>
          <h3>{item.kind === "group" ? "그룹 편집" : "카드 편집"}</h3><label>제목<input aria-label="카드 제목" value={item.title} onChange={event => patch(item.id, { title: event.target.value || " " }, `title:${item.id}`)} /></label>
          {item.kind === "text" ? <label>메모<textarea aria-label="메모 내용" placeholder="Markdown으로 작성할 수 있습니다." value={item.text ?? ""} onChange={event => patch(item.id, { text: event.target.value }, `text:${item.id}`)} rows={10} /></label> : null}
          {item.kind === "file" || item.kind === "link" ? <label>{item.kind === "link" ? "웹 주소" : "파일 경로"}<input aria-label="카드 주소" value={item.ref} onChange={event => patch(item.id, { ref: event.target.value || " " }, `ref:${item.id}`)} /></label> : null}
          {item.kind === "file" ? <label>제목 · 블록 참조<input placeholder="#제목 또는 #^블록" value={item.subpath ?? ""} onChange={event => { const value = event.target.value; patch(item.id, { subpath: value ? value.startsWith("#") ? value : `#${value}` : undefined }, `subpath:${item.id}`); }} /></label> : null}
          {item.kind === "group" ? <><label>배경 이미지 경로<input value={item.background ?? ""} onChange={event => patch(item.id, { background: event.target.value || undefined }, `background:${item.id}`)} /></label><label>배경 표시<select value={item.backgroundStyle ?? "cover"} onChange={event => patch(item.id, { backgroundStyle: event.target.value as CanvasItem["backgroundStyle"] })}><option value="cover">채우기</option><option value="ratio">비율 유지</option><option value="repeat">반복</option></select></label><p className="canvas-help">안에 완전히 들어간 카드가 그룹과 함께 이동합니다. 그룹을 삭제해도 안의 카드는 남습니다.</p></> : null}
          <ColorPicker value={item.color ?? ""} onChange={color => patch(item.id, { color: color || undefined })} />
          <div className="canvas-dimensions">{(["x", "y", "width", "height"] as const).map(key => <label key={key}>{({ x: "X", y: "Y", width: "너비", height: "높이" })[key]}<input type="number" aria-label={`카드 ${key}`} value={key === "width" || key === "height" ? itemSize(item)[key] : item[key]} onChange={event => { const value = Math.round(Number(event.target.value)); if (Number.isFinite(value) && (!(key === "width" || key === "height") || value > 0)) { if ((key === "x" || key === "y") && item.kind === "group") session.commit(moveItems(session.current(), [item.id], key === "x" ? value - item.x : 0, key === "y" ? value - item.y : 0), `geometry:${item.id}`); else patch(item.id, { [key]: value }, `geometry:${item.id}`); } }} /></label>)}</div>
          {item.id.startsWith("arch:") ? <ArchitectureDetails project={project} id={item.id.slice(5)} /> : null}<div className="canvas-action-grid">{sourcePath(item) ? <button onClick={() => setPeek(sourcePath(item))}>문서 열기 · 편집</button> : null}{item.ref.startsWith("attachment:") ? <a href={`${mediaUrl(project, item.ref)}?download=1`} download>첨부 받기</a> : null}<button onClick={duplicate}>복제</button><button onClick={remove}>{item.kind === "group" ? "그룹 해제" : "카드 삭제"}</button></div>
        </> : edge ? <><h3>연결 편집</h3><label>라벨<input aria-label="연결 라벨" value={edge.label ?? ""} onChange={event => patchLink(linkId(edge), { label: event.target.value }, `edge:${linkId(edge)}`)} /></label><label>방향<select aria-label="연결 방향" value={`${edge.fromEnd ?? "none"}:${edge.toEnd ?? "arrow"}`} onChange={event => { const [fromEnd, toEnd] = event.target.value.split(":") as ["none" | "arrow", "none" | "arrow"]; patchLink(linkId(edge), { fromEnd, toEnd }); }}><option value="none:arrow">→ 한 방향</option><option value="arrow:arrow">↔ 양방향</option><option value="none:none">— 방향 없음</option><option value="arrow:none">← 반대 방향</option></select></label>{(["from", "to"] as const).map(end => <div key={end}><label>{end === "from" ? "시작 카드" : "끝 카드"}<select aria-label={`연결 ${end}`} value={edge[end]} onChange={event => patchLink(linkId(edge), { [end]: event.target.value })}>{doc.items.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label><label>접속 면<select aria-label={`연결 ${end} 면`} value={edge[`${end}Side`] ?? (end === "from" ? "right" : "left")} onChange={event => patchLink(linkId(edge), { [`${end}Side`]: event.target.value })}>{Object.entries(sideNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>)}<ColorPicker value={edge.color ?? ""} onChange={color => patchLink(linkId(edge), { color: color || undefined })} /><button onClick={remove}>연결 삭제</button></> : null}
      </aside> : null}
    </div>
    <footer className="canvas-footer"><span>{doc.items.length}개 카드 · {doc.links.length}개 연결 {selected.length ? `· ${selected.length}개 선택` : ""}</span><span>연결은 관계 표시입니다.</span><button disabled={busy || session.loading} onClick={() => void architecture()}>아키텍처 구조 채우기</button>{tools ? <details><summary>스킬로 만들기</summary>{tools}</details> : null}</footer>
    {dialog ? <div className="canvas-modal" role="dialog" aria-modal="true" aria-label={dialog.kind === "file" ? "문서 추가" : "웹 링크 추가"}><form onSubmit={event => { event.preventDefault(); const ref = dialog.value.trim(); if (!ref) return; if (dialog.kind === "link" && !/^https?:\/\//i.test(ref)) { setError("http 또는 https 주소를 입력하세요."); return; } if (dialog.kind === "file" && (ref.startsWith("/") || ref.split("/").includes("..") || ref.includes("\\"))) { setError("프로젝트 안의 상대 경로를 입력하세요."); return; } add(dialog.kind, ref); setDialog(null); }}><h3>{dialog.kind === "file" ? "프로젝트 문서 · 파일 추가" : "웹 링크 추가"}</h3><label>{dialog.kind === "file" ? "프로젝트 기준 상대 경로" : "웹 주소"}<input list={dialog.kind === "file" ? "canvas-project-files" : undefined} autoFocus aria-label="추가할 주소" value={dialog.value} placeholder={dialog.kind === "file" ? "knowledge/메모.md" : "https://example.com"} onChange={event => setDialog({ ...dialog, value: event.target.value })} /></label><datalist id="canvas-project-files">{projectFiles.filter(path => !dialog.value || path.toLocaleLowerCase().includes(dialog.value.toLocaleLowerCase())).slice(0, 200).map(path => <option key={path} value={path} />)}</datalist><p>{dialog.kind === "file" ? "문서·이미지·PDF·오디오·동영상을 열 수 있습니다." : "사이트가 미리보기를 제한하면 링크로 열 수 있습니다."}</p><div><button type="button" onClick={() => setDialog(null)}>취소</button><button type="submit">추가</button></div></form></div> : null}
    {peek ? <FilePeek alias={project} path={peek} onClose={() => { setPeek(null); setSourceRevision(value => value + 1); }} /> : null}
  </section>;
}
function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return <div className="canvas-colors" role="group" aria-label="색상"><span>색상</span>{CANVAS_COLORS.map(color => <button key={color} aria-label={color ? `색상 ${color}` : "기본 색상"} aria-pressed={value === color} style={{ background: canvasColor(color) }} onClick={() => onChange(color)} />)}<input type="color" aria-label="직접 색상 선택" value={canvasColor(value)} onChange={event => onChange(event.target.value)} /></div>;
}


function ArchitectureDetails({ project, id }: { project: string; id: string }) {
  const [rows, setRows] = useState<string[][]>([]);
  useEffect(() => {
    const abort = new AbortController();
    void fetch(`/api/board/architecture?alias=${encodeURIComponent(project)}`, { signal: abort.signal }).then(res => res.json()).then(body => {
      const nodes = Array.isArray(body.map?.nodes) ? body.map.nodes as Array<{ id: string; detail?: unknown }> : [];
      const detail = nodes.find(node => node.id === id)?.detail;
      setRows(Array.isArray(detail) ? detail.filter((row): row is string[] => Array.isArray(row) && row.length >= 2 && row.every(cell => typeof cell === "string")) : []);
    }).catch(() => setRows([]));
    return () => abort.abort();
  }, [project, id]);
  return rows.length ? <dl className="canvas-architecture-detail" aria-label="구조 항목 상세">{rows.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : null;
}
