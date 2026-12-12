import type { Hono } from "hono";
import { BoardConflictError, readBoardSnapshot, saveBoardSnapshot, saveBoardAsset, readBoardAsset } from "@patchbay/core";

export function registerBoardRoutes(app: Hono, home: string) {
  app.get("/api/board/document", async c => {
    try {
      const alias = c.req.query("alias");
      if (!alias) return c.json({ error: "프로젝트를 선택하세요." }, 400);
      const snapshot = await readBoardSnapshot(home, alias);
      return c.json({ alias, ...snapshot.board, version: snapshot.version });
    } catch (error) { return c.json({ error: message(error) }, 400); }
  });
  app.put("/api/board/document", async c => {
    try {
      const payload = await c.req.json();
      if (typeof payload?.alias !== "string" || typeof payload?.version !== "string") return c.json({ error: "프로젝트와 저장 판이 필요합니다." }, 400);
      const snapshot = await saveBoardSnapshot(home, payload.alias, payload.board, payload.version);
      return c.json({ alias: payload.alias, ...snapshot.board, version: snapshot.version });
    } catch (error) { return c.json({ error: message(error) }, error instanceof BoardConflictError ? 409 : 400); }
  });
  app.post("/api/board/attachments", async c => {
    try {
      const payload = await c.req.json();
      if (typeof payload?.alias !== "string" || typeof payload?.name !== "string" || typeof payload?.data !== "string") return c.json({ error: "첨부 정보가 필요합니다." }, 400);
      return c.json(await saveBoardAsset(home, payload.alias, payload.name, payload.data));
    } catch (error) { return c.json({ error: message(error) }, 400); }
  });
  app.get("/api/board/attachments/:alias/:id", async c => {
    try {
      const asset = await readBoardAsset(home, c.req.param("alias"), c.req.param("id"));
      return new Response(new Uint8Array(asset.data), { headers: {
        "content-type": asset.contentType, "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        ...(c.req.query("download") === "1" ? { "content-disposition": `attachment; filename="${asset.name}"` } : {}),
      } });
    } catch (error) { return c.json({ error: message(error) }, 404); }
  });
}
function message(error: unknown) { return error instanceof Error ? error.message : String(error); }
