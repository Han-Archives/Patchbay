import { z } from "zod";
import type { Board, BoardItem, BoardLink } from "@patchbay/core";
import { youtubeEmbedUrl } from "./canvasEmbeds.js";

export type CanvasDocument = Board;
export type CanvasItem = BoardItem;
export type CanvasLink = BoardLink;
export const CANVAS_COLORS = ["", "1", "2", "3", "4", "5", "6"];
export const COLOR_VALUES: Record<string, string> = { "1": "#d45b60", "2": "#df9051", "3": "#c3a844", "4": "#66a889", "5": "#62a4c4", "6": "#a486c7" };
export function canvasColor(color?: string) { return color ? COLOR_VALUES[color] ?? color : "#9ba5b2"; }
export function itemSize(item: CanvasItem) {
  const legacy = item.kind === "port" || item.kind === "neo4j" || item.kind === "langgraph";
  if (item.kind === "link" && youtubeEmbedUrl(item.ref)) return { width: Math.max(item.width ?? 480, 320), height: Math.max(item.height ?? 340, 300) };
  return { width: item.width ?? (item.kind === "group" ? 600 : legacy ? 200 : 300), height: item.height ?? (item.kind === "group" ? 400 : legacy ? 72 : 200) };
}
export function linkId(link: CanvasLink) { return link.id ?? `${link.from}->${link.to}`; }
export function canvasId() { return crypto.randomUUID(); }
export function makeItem(kind: CanvasItem["kind"], x: number, y: number, ref = ""): CanvasItem {
  const id = canvasId();
  const names: Record<CanvasItem["kind"], string> = { text: "새 메모", file: ref.split("/").pop() || "문서", link: "웹 페이지", group: "새 그룹", port: "항목", neo4j: "지식", langgraph: "흐름" };
  return { id, kind, ref: ref || id, title: names[kind], x: Math.round(x), y: Math.round(y), width: kind === "group" ? 600 : 300, height: kind === "group" ? 400 : 200, ...(kind === "text" ? { text: "" } : {}) };
}
export function bounds(items: CanvasItem[]) {
  if (!items.length) return { x: 0, y: 0, width: 600, height: 400 };
  const x = Math.min(...items.map(i => i.x)), y = Math.min(...items.map(i => i.y));
  return { x, y, width: Math.max(...items.map(i => i.x + itemSize(i).width)) - x, height: Math.max(...items.map(i => i.y + itemSize(i).height)) - y };
}
export function groupMembers(doc: CanvasDocument, group: CanvasItem): string[] {
  const box = itemSize(group);
  return doc.items.filter(item => item.id !== group.id && item.x >= group.x && item.y >= group.y && item.x + itemSize(item).width <= group.x + box.width && item.y + itemSize(item).height <= group.y + box.height).map(item => item.id);
}
export function expandGroups(doc: CanvasDocument, selected: string[]) {
  const ids = new Set(selected);
  for (const group of doc.items.filter(i => i.kind === "group" && ids.has(i.id))) for (const id of groupMembers(doc, group)) ids.add(id);
  return ids;
}
export function moveItems(doc: CanvasDocument, selected: string[], dx: number, dy: number) {
  const ids = expandGroups(doc, selected);
  return { ...doc, items: doc.items.map(i => ids.has(i.id) ? { ...i, x: Math.round(i.x + dx), y: Math.round(i.y + dy) } : i) };
}
export function duplicateItems(doc: CanvasDocument, selected: string[], offset = 40) {
  const ids = expandGroups(doc, selected), copies = new Map([...ids].map(id => [id, canvasId()]));
  const items = doc.items.filter(i => ids.has(i.id)).map(i => ({ ...structuredClone(i), id: copies.get(i.id)!, x: i.x + offset, y: i.y + offset }));
  const links = doc.links.filter(l => ids.has(l.from) && ids.has(l.to)).map(l => ({ ...structuredClone(l), id: canvasId(), from: copies.get(l.from)!, to: copies.get(l.to)! }));
  return { doc: { ...doc, items: [...doc.items, ...items], links: [...doc.links, ...links] }, selected: items.map(i => i.id) };
}
export function deleteItems(doc: CanvasDocument, ids: string[], edgeIds: string[] = []) {
  const selected = new Set(ids), edges = new Set(edgeIds);
  return { ...doc, items: doc.items.filter(i => !selected.has(i.id)), links: doc.links.filter(l => !selected.has(l.from) && !selected.has(l.to) && !edges.has(linkId(l))) };
}
export function groupItems(doc: CanvasDocument, ids: string[]) {
  const box = bounds(doc.items.filter(i => ids.includes(i.id)));
  const group = { ...makeItem("group", box.x - 32, box.y - 48), width: box.width + 64, height: box.height + 80 };
  return { doc: { ...doc, items: [group, ...doc.items] }, id: group.id };
}
export type Alignment = "left" | "center" | "right" | "top" | "middle" | "bottom" | "horizontal" | "vertical";
export function alignItems(doc: CanvasDocument, ids: string[], mode: Alignment) {
  const items = doc.items.filter(i => ids.includes(i.id) && i.kind !== "group");
  if (items.length < 2) return doc;
  const box = bounds(items), positions = new Map<string, { x: number; y: number }>();
  const distribution = mode === "horizontal" || mode === "vertical";
  if (distribution) {
    const axis = mode === "horizontal" ? "x" : "y", size = axis === "x" ? "width" : "height";
    const sorted = [...items].sort((a, b) => a[axis] - b[axis]);
    const gap = (box[size] - items.reduce((sum, i) => sum + itemSize(i)[size], 0)) / (items.length - 1);
    let cursor = box[axis];
    for (const item of sorted) { positions.set(item.id, { x: item.x, y: item.y, [axis]: Math.round(cursor) }); cursor += itemSize(item)[size] + gap; }
  } else for (const item of items) {
    const size = itemSize(item);
    positions.set(item.id, { x: Math.round(mode === "left" ? box.x : mode === "center" ? box.x + (box.width - size.width) / 2 : mode === "right" ? box.x + box.width - size.width : item.x), y: Math.round(mode === "top" ? box.y : mode === "middle" ? box.y + (box.height - size.height) / 2 : mode === "bottom" ? box.y + box.height - size.height : item.y) });
  }
  return { ...doc, items: doc.items.map(i => positions.has(i.id) ? { ...i, ...positions.get(i.id)! } : i) };
}

const side = z.enum(["top", "right", "bottom", "left"]);
const color = z.string().regex(/^(#[0-9a-fA-F]{6}|[1-6])$/);
const node = z.object({ id: z.string().min(1), type: z.enum(["text", "file", "link", "group"]), x: z.number().int(), y: z.number().int(), width: z.number().int().positive().max(100000), height: z.number().int().positive().max(100000), color: color.optional(), text: z.string().optional(), file: z.string().optional(), url: z.string().optional(), subpath: z.string().startsWith("#").optional(), label: z.string().optional(), background: z.string().optional(), backgroundStyle: z.enum(["cover", "ratio", "repeat"]).optional() }).passthrough();
const edge = z.object({ id: z.string().min(1), fromNode: z.string().min(1), toNode: z.string().min(1), fromSide: side.optional(), toSide: side.optional(), fromEnd: z.enum(["none", "arrow"]).optional(), toEnd: z.enum(["none", "arrow"]).optional(), color: color.optional(), label: z.string().optional() }).passthrough();
const jsonCanvas = z.object({ nodes: z.array(node).max(5000).default([]), edges: z.array(edge).max(20000).default([]) }).passthrough();
function importedRef(ref: string) { return /^attachments\/[a-f0-9]{64}\.[a-z0-9]+$/.test(ref) ? ref.replace("attachments/", "attachment:") : ref; }
function exportedRef(ref: string) { return ref.startsWith("attachment:") ? ref.replace("attachment:", "attachments/") : ref; }
export function importCanvas(raw: unknown): CanvasDocument {
  const canvas = jsonCanvas.parse(raw);
  if (new Set(canvas.nodes.map(n => n.id)).size !== canvas.nodes.length || new Set(canvas.edges.map(e => e.id)).size !== canvas.edges.length) throw new Error("파일의 카드 또는 연결 ID가 중복됩니다.");
  const ids = new Set(canvas.nodes.map(n => n.id));
  if (canvas.edges.some(e => !ids.has(e.fromNode) || !ids.has(e.toNode))) throw new Error("연결 대상 카드가 없는 파일입니다.");
  const items: CanvasItem[] = canvas.nodes.map(n => {
    if ((n.type === "text" && n.text === undefined) || (n.type === "file" && !n.file) || (n.type === "link" && !n.url)) throw new Error("카드에 필요한 본문·파일·주소가 없습니다.");
    const extension = n.patchbay && typeof n.patchbay === "object" ? n.patchbay as Record<string, unknown> : {};
    const legacy = ["port", "neo4j", "langgraph"].includes(String(extension.kind));
    const ref = n.type === "file" ? importedRef(n.file!) : n.type === "link" ? n.url! : n.id;
    return { id: n.id, kind: legacy ? extension.kind as CanvasItem["kind"] : n.type, ref: legacy && typeof extension.ref === "string" ? extension.ref : ref, title: typeof extension.title === "string" ? extension.title : n.label ?? n.file?.split("/").pop() ?? (n.type === "link" ? n.url : n.text?.split("\n")[0]?.replace(/^#+\s*/, "")) ?? "그룹", x: n.x, y: n.y, width: n.width, height: n.height, ...(n.text !== undefined ? { text: n.text } : {}), ...(n.color ? { color: n.color } : {}), ...(n.subpath ? { subpath: n.subpath } : {}), ...(n.background ? { background: importedRef(n.background) } : {}), ...(n.backgroundStyle ? { backgroundStyle: n.backgroundStyle } : {}), canvasData: n };
  });
  return { items, links: canvas.edges.map(e => ({ id: e.id, from: e.fromNode, to: e.toNode, label: e.label, color: e.color, fromSide: e.fromSide, toSide: e.toSide, fromEnd: e.fromEnd, toEnd: e.toEnd, canvasData: e })), canvasData: Object.fromEntries(Object.entries(canvas).filter(([key]) => key !== "nodes" && key !== "edges")) };
}
export function exportCanvas(doc: CanvasDocument) {
  return { ...doc.canvasData, nodes: doc.items.map(i => {
    const type = ["text", "file", "link", "group"].includes(i.kind) ? i.kind : "text";
    const extra = { ...i.canvasData };
    // Clear standard fields before applying the current values (including removals).
    for (const key of ["text", "file", "url", "label", "color", "subpath", "background", "backgroundStyle"]) delete extra[key];
    return { ...extra, id: i.id, type, x: i.x, y: i.y, ...itemSize(i), ...(i.color ? { color: i.color } : {}), ...(type === "text" ? { text: i.kind === "text" ? i.text ?? "" : i.title } : {}), ...(type === "file" ? { file: exportedRef(i.ref), ...(i.subpath ? { subpath: i.subpath } : {}) } : {}), ...(type === "link" ? { url: i.ref } : {}), ...(type === "group" ? { label: i.title, ...(i.background ? { background: exportedRef(i.background) } : {}), ...(i.backgroundStyle ? { backgroundStyle: i.backgroundStyle } : {}) } : {}), patchbay: { kind: i.kind, ref: i.ref, title: i.title } };
  }), edges: doc.links.map(l => {
    const extra = { ...l.canvasData };
    for (const key of ["label", "color", "fromSide", "toSide", "fromEnd", "toEnd"]) delete extra[key];
    return { ...extra, id: linkId(l), fromNode: l.from, toNode: l.to, ...(l.label ? { label: l.label } : {}), ...(l.color ? { color: l.color } : {}), ...(l.fromSide ? { fromSide: l.fromSide } : {}), ...(l.toSide ? { toSide: l.toSide } : {}), fromEnd: l.fromEnd ?? "none", toEnd: l.toEnd ?? "arrow" };
  }) };
}
export function mergeCanvas(doc: CanvasDocument, imported: CanvasDocument) {
  const existing = new Set(doc.items.map(i => i.id)), map = new Map(imported.items.map(i => [i.id, existing.has(i.id) ? canvasId() : i.id]));
  const right = doc.items.length ? bounds(doc.items).x + bounds(doc.items).width + 80 - bounds(imported.items).x : 0;
  const edgeIds = new Set(doc.links.map(linkId));
  return { ...doc, canvasData: { ...imported.canvasData, ...doc.canvasData }, items: [...doc.items, ...imported.items.map(i => ({ ...i, id: map.get(i.id)!, x: i.x + right }))], links: [...doc.links, ...imported.links.map(l => ({ ...l, id: edgeIds.has(linkId(l)) ? canvasId() : linkId(l), from: map.get(l.from)!, to: map.get(l.to)! }))] };
}
export function mediaUrl(project: string, ref: string) {
  return ref.startsWith("attachment:") ? `/api/board/attachments/${encodeURIComponent(project)}/${encodeURIComponent(ref.slice(11))}` : `/api/project-file/${encodeURIComponent(project)}/${ref.split("/").map(encodeURIComponent).join("/")}`;
}
