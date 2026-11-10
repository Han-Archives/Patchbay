import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { projectStudioDir } from "./studioStore.js";
import { withFileLock } from "../rooms/store.js";

/** 문서 경로를 담는 작업 공간 원문 — 선언된 연결 · 배치도 · 설계 초안. */
export const DOC_PATH_REF_FILES = ["overlay.yaml", "board.yaml", "ir.proposed.yaml"] as const;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 문서 폴더를 옮긴 뒤 `projects/<alias>/` 의 원문 속 경로를 맞춘다 (2026-11-10 폴더 이름 영어로).
 * `pairs` 는 레포 기준 [옛 경로, 새 경로]. 경로 조각 단위로만 바꾼다 — `docs/기획` 이면 `docs/기획` · `docs/기획/a.md` 는
 * 바꾸고 `docs/기획서.md` 는 그대로 둔다. 바꾼 뒤 YAML로 읽히는지 확인하고 임시 파일 교체로 쓴다.
 * 바뀐 파일 이름과 바꾼 개수를 돌려준다.
 */
export async function renameDocPathRefs(
  studioHome: string,
  alias: string,
  pairs: readonly (readonly [string, string])[],
): Promise<{ file: string; count: number }[]> {
  const dir = projectStudioDir(studioHome, alias);
  const changed: { file: string; count: number }[] = [];
  for (const name of DOC_PATH_REF_FILES) {
    const file = path.join(dir, name);
    await withFileLock(file, async () => {
      let raw: string;
      try {
        raw = await fs.readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      let count = 0;
      let next = raw;
      for (const [from, to] of pairs) {
        const pattern = new RegExp(`(^|[\\s:"'\\[,(])${escape(from)}(?=/|$|[\\s"',\\])])`, "gm");
        next = next.replace(pattern, (_match, lead: string) => {
          count += 1;
          return `${lead}${to}`;
        });
      }
      if (count === 0) return;
      YAML.parse(next);
      const tmp = `${file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, next, "utf8");
      await fs.rename(tmp, file);
      changed.push({ file: name, count });
    });
  }
  return changed;
}
