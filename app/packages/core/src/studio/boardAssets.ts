import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { projectStudioDir, readStudio } from "./studioStore.js";

export const BOARD_ASSET_MAX_BYTES = 20 * 1024 * 1024;
const mediaTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", pdf: "application/pdf",
  md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", json: "application/json",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav",
};
export function boardAssetDir(home: string, alias: string): string {
  return path.join(projectStudioDir(home, alias), "board-assets");
}
async function registered(home: string, alias: string) {
  if (!(await readStudio(home)).projects.some(project => project.alias === alias)) throw new Error("등록된 프로젝트가 아닙니다.");
}
/** Content-addressed attachments stay in the project's workspace. */
export async function saveBoardAsset(home: string, alias: string, name: string, base64: string) {
  await registered(home, alias);
  const rawExtension = path.extname(name).slice(1).toLowerCase();
  const extension = /^[a-z0-9]{1,16}$/.test(rawExtension) ? rawExtension : "bin";
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length > Math.ceil(BOARD_ASSET_MAX_BYTES / 3) * 4) throw new Error("첨부 파일은 20MB 이하여야 합니다.");
  const data = Buffer.from(base64, "base64");
  if (!data.length || data.length > BOARD_ASSET_MAX_BYTES) throw new Error("비어 있거나 20MB보다 큰 첨부입니다.");
  const id = `${createHash("sha256").update(data).digest("hex")}.${extension}`;
  const dir = boardAssetDir(home, alias);
  await fs.mkdir(dir, { recursive: true });
  try { await fs.writeFile(path.join(dir, id), data, { flag: "wx" }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  return { ref: `attachment:${id}`, name, contentType: mediaTypes[extension] ?? "application/octet-stream" };
}
export async function readBoardAsset(home: string, alias: string, id: string) {
  await registered(home, alias);
  if (!/^[a-f0-9]{64}\.[a-z0-9]+$/.test(id)) throw new Error("첨부 주소가 올바르지 않습니다.");
  const extension = id.split(".").pop()!;
  const file = path.join(boardAssetDir(home, alias), id);
  const real = await fs.realpath(file);
  const root = await fs.realpath(boardAssetDir(home, alias));
  if (!real.startsWith(`${root}${path.sep}`)) throw new Error("프로젝트 밖의 첨부입니다.");
  return { data: await fs.readFile(real), contentType: mediaTypes[extension] ?? "application/octet-stream", name: id };
}
