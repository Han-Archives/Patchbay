import { useState } from "react";
import { CanvasEditor } from "./CanvasEditor.js";
import { defaultConsoleSkillSlug } from "./skillContract.js";

/** Existing placement tools remain available alongside the Canvas editor. */
export function BoardPane({ project, revision = 0 }: { project: string; revision?: number }) {
  return <CanvasEditor key={project} project={project} revision={revision} tools={<BoardSkillTools key={project} project={project} />} />;
}
function BoardSkillTools({ project }: { project: string }) {
  const [slug, setSlug] = useState(defaultConsoleSkillSlug(project)), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  async function request(action: "drafts" | "accept" | "patch") {
    setBusy(true);
    try {
      const res = await fetch(`/api/skill/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: project, slug }) });
      const body = await res.json() as { error?: string };
      setMessage(res.ok ? action === "drafts" ? "초안을 만들었습니다." : action === "accept" ? "초안을 확정했습니다." : "프로젝트에 설치했습니다." : body.error ?? `HTTP ${res.status}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <div className="board-skill"><input aria-label="스킬 이름" value={slug} onChange={event => setSlug(event.target.value)} /><button disabled={busy} onClick={() => void request("drafts")}>1 초안 만들기</button><button disabled={busy} onClick={() => void request("accept")}>2 초안 확정</button><button disabled={busy} onClick={() => void request("patch")}>3 프로젝트에 설치</button><p role="status">{message}</p></div>;
}
