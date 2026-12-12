import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { registerProject } from "./studioStore.js";
import { BoardConflictError, placeOnBoard, readBoardSnapshot, saveBoardSnapshot } from "./boardStore.js";
import { readBoardAsset, saveBoardAsset } from "./boardAssets.js";
import { workspaceFileGrade } from "./workspaceFiles.js";

async function setup() { const home = await fs.mkdtemp(path.join(os.tmpdir(), "patchbay-canvas-")); await registerProject(home, { alias: "demo", kind: "local_repo", path: "/tmp/demo" }); return home; }
const card = { id: "memo", kind: "text", ref: "memo", title: "메모", text: "한글", x: 0, y: 0, width: 320, height: 240, color: "5" };
describe("Canvas durable storage", () => {
  it("preserves all fields, viewport and root extensions across editor and legacy placement", async () => {
    const home = await setup(), initial = await readBoardSnapshot(home, "demo");
    await saveBoardSnapshot(home, "demo", { items: [card], links: [], viewport: { x: 9, y: 8, zoom: 0.7 }, canvasData: { source: "test" } }, initial.version);
    await placeOnBoard(home, "demo", { id: "legacy", kind: "port", ref: "source:readme.md", title: "Readme" });
    const loaded = await readBoardSnapshot(home, "demo");
    expect(loaded.board.items[0]).toEqual(card);
    expect(loaded.board.viewport).toEqual({ x: 9, y: 8, zoom: 0.7 });
    expect(loaded.board.canvasData).toEqual({ source: "test" });
  });
  it("accepts only one of two concurrent stale saves and protects CLI changes", async () => {
    const home = await setup(), initial = await readBoardSnapshot(home, "demo");
    const results = await Promise.allSettled([saveBoardSnapshot(home, "demo", { items: [card], links: [] }, initial.version), saveBoardSnapshot(home, "demo", { items: [{ ...card, title: "다른 창" }], links: [] }, initial.version)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: expect.any(BoardConflictError) });
    const snapshot = await readBoardSnapshot(home, "demo");
    await placeOnBoard(home, "demo", { id: "external", kind: "port", ref: "x", title: "X" });
    await expect(saveBoardSnapshot(home, "demo", snapshot.board, snapshot.version)).rejects.toBeInstanceOf(BoardConflictError);
    expect((await readBoardSnapshot(home, "demo")).board.items).toHaveLength(2);
  });
  it("rejects invalid URLs, paths and references without changing the saved board", async () => {
    const home = await setup(), initial = await readBoardSnapshot(home, "demo");
    for (const bad of [{ ...card, kind: "link", ref: "javascript:alert(1)" }, { ...card, kind: "file", ref: "../outside.md" }, { ...card, kind: "file", ref: "file:///etc/passwd" }]) await expect(saveBoardSnapshot(home, "demo", { items: [bad], links: [] }, initial.version)).rejects.toThrow();
    await expect(saveBoardSnapshot(home, "demo", { items: [card], links: [{ from: "memo", to: "missing" }] }, initial.version)).rejects.toThrow(/없/);
    expect((await readBoardSnapshot(home, "demo")).version).toBe(initial.version);
  });
  it("stores attachments by content inside each project and refuses traversal", async () => {
    const home = await setup(), data = Buffer.from("test media").toString("base64");
    const saved = await saveBoardAsset(home, "demo", "picture.png", data);
    expect((await readBoardAsset(home, "demo", saved.ref.slice(11))).data.toString()).toBe("test media");
    expect(await saveBoardAsset(home, "demo", "picture.png", data)).toEqual(saved);
    expect(workspaceFileGrade(`board-assets/${saved.ref.slice(11)}`)).toBe("live");
    await expect(readBoardAsset(home, "demo", "../studio.yaml")).rejects.toThrow();
    const opaque = await saveBoardAsset(home, "demo", "script.html", data);
    expect(opaque.contentType).toBe("application/octet-stream");
  });
});
