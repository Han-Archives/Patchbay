import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renameDocPathRefs } from "./docPathRefs.js";

describe("renameDocPathRefs", () => {
  it("옮긴 문서 폴더의 경로를 조각 단위로 바꾸고, 없는 파일은 건너뛴다", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-docrefs-"));
    const dir = path.join(home, "projects", "demo");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "overlay.yaml"),
      [
        "process:",
        "  folders:",
        "    - docs/기획",
        "wires:",
        "  - from: skill:skills/a/SKILL.md",
        "    to: source:docs/기획/실행.md",
        "  - from: source:docs/기획서.md",
        "    to: source:docs/절차/01.md",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(path.join(dir, "board.yaml"), "items:\n  - ref: \"source:archive/docs/기획/a.md\"\n");

    const changed = await renameDocPathRefs(home, "demo", [
      ["docs/기획", "docs/planning"],
      ["docs/절차", "docs/procedures"],
      ["archive/docs/기획", "archive/docs/planning"],
    ]);

    expect(changed).toEqual([
      { file: "overlay.yaml", count: 3 },
      { file: "board.yaml", count: 1 },
    ]);
    const overlay = fs.readFileSync(path.join(dir, "overlay.yaml"), "utf8");
    expect(overlay).toContain("    - docs/planning\n");
    expect(overlay).toContain("source:docs/planning/실행.md");
    expect(overlay).toContain("source:docs/기획서.md");
    expect(overlay).toContain("source:docs/procedures/01.md");
    expect(fs.readFileSync(path.join(dir, "board.yaml"), "utf8")).toContain("source:archive/docs/planning/a.md");
    expect(await renameDocPathRefs(home, "demo", [["docs/기획", "docs/planning"]])).toEqual([]);
  });
});
