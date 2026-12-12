import { describe, expect, it } from "vitest";
import { alignItems, deleteItems, duplicateItems, exportCanvas, groupItems, importCanvas, itemSize, mergeCanvas, moveItems } from "./canvasDocument.js";

const fixture = { customRoot: { preserved: true }, nodes: [
  { id: "g", type: "group", label: "자료", x: -30, y: -50, width: 600, height: 400, background: "images/bg.png", backgroundStyle: "ratio", color: "6", plugin: { retained: 1 } },
  { id: "a", type: "text", text: "# 메모\n한글 본문", x: 0, y: 0, width: 200, height: 100, color: "#123456" },
  { id: "b", type: "file", file: "docs/note.md", subpath: "#제목", x: 250, y: 0, width: 200, height: 100 },
  { id: "c", type: "link", url: "https://example.com", x: 800, y: 0, width: 300, height: 180 },
], edges: [{ id: "edge", fromNode: "a", toNode: "b", fromSide: "bottom", toSide: "top", fromEnd: "arrow", toEnd: "none", label: "근거", color: "2", pluginEdge: true }] };

describe("Canvas document behavior", () => {
  it("round-trips every JSON Canvas type, edge property, ordering and extension", () => {
    const result = exportCanvas(importCanvas(fixture));
    expect(result).toMatchObject(fixture);
    expect(result.nodes.map(n => n.id)).toEqual(["g", "a", "b", "c"]);
    expect(result.edges[0]).toMatchObject(fixture.edges[0]!);
  });
  it("clears removed colors and labels instead of resurrecting imported values", () => {
    const doc = importCanvas(fixture);
    doc.items[0]!.color = undefined; doc.links[0]!.label = "";
    const result = exportCanvas(doc);
    expect(result.nodes[0]).not.toHaveProperty("color");
    expect(result.edges[0]).not.toHaveProperty("label");
  });
  it("moves only cards fully inside the dragged group and translates them once", () => {
    const doc = importCanvas(fixture), next = moveItems(doc, ["g", "a"], 100, 40);
    expect(next.items.map(i => [i.id, i.x, i.y])).toEqual([["g", 70, -10], ["a", 100, 40], ["b", 350, 40], ["c", 800, 0]]);
    expect(doc.items[1]!.x).toBe(0);
  });
  it("duplicates groups and internal edges independently; deleting a group leaves its cards", () => {
    const doc = importCanvas(fixture), copied = duplicateItems(doc, ["g"]);
    expect(copied.selected).toHaveLength(3);
    expect(copied.doc.items).toHaveLength(7);
    const edge = copied.doc.links[1]!;
    expect(copied.selected).toContain(edge.from); expect(copied.selected).toContain(edge.to);
    expect(edge.id).not.toBe("edge");
    expect(deleteItems(doc, ["g"]).items.map(i => i.id)).toEqual(["a", "b", "c"]);
    expect(deleteItems(doc, ["a"]).links).toEqual([]);
  });
  it("merges colliding imported IDs without damaging existing endpoints or extension fields", () => {
    const doc = importCanvas(fixture), merged = mergeCanvas(doc, importCanvas(fixture));
    expect(new Set(merged.items.map(i => i.id)).size).toBe(8);
    expect(new Set(merged.links.map(i => i.id)).size).toBe(2);
    expect(merged.links[0]).toEqual(doc.links[0]);
    expect(merged.items.slice(4).map(i => i.id)).toContain(merged.links[1]!.from);
    expect(exportCanvas(merged)).toMatchObject({ customRoot: { preserved: true } });
  });
  it("aligns selected cards only and builds a group around their full bounds", () => {
    const doc = importCanvas(fixture), aligned = alignItems(doc, ["a", "b"], "left");
    expect(aligned.items.find(i => i.id === "b")!.x).toBe(0);
    expect(aligned.items.find(i => i.id === "c")!.x).toBe(800);
    const grouped = groupItems(doc, ["a", "b"]);
    expect(grouped.doc.items[0]).toMatchObject({ kind: "group", x: -32, y: -48, width: 514, height: 180 });
  });
  it("rejects malformed imports and missing endpoints instead of dropping data", () => {
    expect(() => importCanvas({ nodes: [fixture.nodes[1], fixture.nodes[1]] })).toThrow(/중복/);
    expect(() => importCanvas({ nodes: [], edges: fixture.edges })).toThrow(/없는/);
    expect(() => importCanvas({ nodes: [{ ...fixture.nodes[1], type: "unknown" }] })).toThrow();
    expect(() => importCanvas({ nodes: [{ ...fixture.nodes[1], text: undefined }] })).toThrow(/본문/);
  });
  it("preserves legacy Patchbay references through a portable text representation", () => {
    const doc = { items: [{ id: "port:x", kind: "port" as const, title: "원본", ref: "source:app/index.ts", x: 1, y: 2 }], links: [] };
    expect(importCanvas(exportCanvas(doc)).items[0]).toMatchObject(doc.items[0]!);
    // Existing architecture rows are 92px apart and placement columns 220px.
    expect(itemSize(doc.items[0]!).height).toBeLessThan(92);
    expect(itemSize(doc.items[0]!).width).toBeLessThan(220);
  });
});
