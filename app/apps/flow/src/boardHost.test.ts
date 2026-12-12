import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { registerProject } from "@patchbay/core";
import { createFlowApp } from "./server.js";

describe("Canvas HTTP integration", () => {
  it("persists documents, reports stale versions, and applies the existing write guard", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "canvas-http-"));
    await registerProject(home, { alias: "demo", kind: "local_repo", path: home });
    const app = createFlowApp({ studioHome: home });
    try {
      const initial = await (await app.request("/api/board/document?alias=demo")).json();
      const input = { alias: "demo", version: initial.version, board: { items: [{ id: "memo", kind: "text", ref: "memo", title: "텍스트", text: "내용", x: 1, y: 2 }], links: [] } };
      const put = (origin?: string) => app.request("/api/board/document", { method: "PUT", headers: { "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(input) });
      expect((await put("https://foreign.example")).status).toBe(403);
      expect((await put()).status).toBe(200);
      const conflict = await put(); expect(conflict.status).toBe(409);
      expect(await conflict.json()).toMatchObject({ error: expect.stringContaining("다른 창") });
      expect((await (await app.request("/api/board/document?alias=demo")).json()).items[0].text).toBe("내용");
      expect((await app.request("/api/board/document", { method: "PUT", headers: { "content-type": "application/json" }, body: "null" })).status).toBe(400);
    } finally { await app.close(); }
  });
  it("serves uploaded media safely and isolates project attachments", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "canvas-media-http-"));
    await registerProject(home, { alias: "demo", kind: "local_repo", path: home });
    await registerProject(home, { alias: "other", kind: "local_repo", path: home });
    const app = createFlowApp({ studioHome: home });
    try {
      const uploaded = await app.request("/api/board/attachments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: "demo", name: "image.svg", data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64") }) });
      expect(uploaded.status).toBe(200);
      const id = (await uploaded.json()).ref.slice(11);
      const media = await app.request(`/api/board/attachments/demo/${id}`);
      expect(media.status).toBe(200);
      expect(media.headers.get("content-security-policy")).toContain("sandbox");
      expect(media.headers.get("x-content-type-options")).toBe("nosniff");
      expect((await app.request(`/api/board/attachments/other/${id}`)).status).toBe(404);
    } finally { await app.close(); }
  });
});
