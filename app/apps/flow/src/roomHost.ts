import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ROOM_SPEAKERS,
  ROOM_SPEAKER_LABEL,
  appendRoomMessage,
  deleteRoom,
  listRooms,
  newRoomId,
  readRoom,
  displayRoomTitle,
  readAgents,
  readModes,
  readRoomMeta,
  readStudio,
  roomStatus,
  roundKind,
  roundPrompt,
  todosPath,
  readTodos,
  readTodoHistory,
  readTodoPreparations,
  latestPreparations,
  cycleItemsPath,
  updateTodos,
  recordLlmQuotaExhausted,
  writeAgents,
  writeModes,
  type RoundKind,
  writeRoomMeta,
  type RoomMember,
  type TodoItem,
  listProjectRules,
  listProjectSkills,
  rulesPrompt,
  pickedRules,
  type RoomMeta,
  type RoomMode,
  type RoomSpeaker,
} from "@patchbay/core";
import { resolveBin } from "./processHost.js";
import { applyTodoAction } from "./todoActions.js";

/**
 * 대화방 한 턴 — 오른쪽 대화 칸.
 *
 * 모델을 부르는 곳은 상담(`consultHost.ts`)과 여기뿐이다. API 키는 없다. 사용자가 로그인한 CLI를 부른다.
 * 상담과 달리 초안을 쓰지 않고, 호스트 세션을 이어 가지 않는다. 한 방의 기록 전체를 이번 모델에게 넘긴다.
 *
 * Grok은 Grok Build CLI다 (`grok --no-auto-update -p --output-format json`, 문서 2026-10).
 * Gemini는 Gemini CLI 헤드리스다 (`gemini -p --output-format json --skip-trust`, 0.67.0 실측 2026-11-10).
 * 로컬은 LM Studio `lms chat -p` 다. 실행 파일이 없으면 그 차례는 「없음」이고 한 바퀴는 이어 간다.
 */

export const ROOM_TURN_TIMEOUT_MS = 5 * 60_000;
/** Claude · Codex는 요청이면 파일을 고치고 검사까지 돌려서 말만 하는 것보다 오래 걸린다. */
export const ROOM_ACT_TIMEOUT_MS = 40 * 60_000;

const BIN: Record<RoomSpeaker, { name: string; env: string }> = {
  "claude-code": { name: "claude", env: "PATCHBAY_CLAUDE_BIN" },
  codex: { name: "codex", env: "PATCHBAY_CODEX_BIN" },
  gemini: { name: "gemini", env: "PATCHBAY_GEMINI_BIN" },
  grok: { name: "grok", env: "PATCHBAY_GROK_BIN" },
  local: { name: "lms", env: "PATCHBAY_LMS_BIN" },
};

export function resolveRoomBin(speaker: RoomSpeaker): string | null {
  const spec = BIN[speaker];
  const fallbacks = speaker === "local" ? [path.join(os.homedir(), ".lmstudio", "bin", "lms")] : [];
  return resolveBin(spec.name, spec.env, fallbacks);
}

export interface RoomTurnRequest {
  speaker: RoomSpeaker;
  model: string;
  role: string;
  /** Claude `--effort`. medium 또는 high. */
  effort?: "low" | "medium" | "high";
  /**
   * 일반 토의는 기본 권한. 테스트 모델 호출은 명시적으로 읽기/편집 범위를 제한한다.
   * `apply` 는 대화방 보내기 — 요청이면 그 LLM이 직접 프로젝트를 고치고 검사 명령까지 돌린다. 커밋은 열고, 푸시 · 삭제는 막는다.
   */
  execution?: "read" | "edit" | "apply" | "text";
  bin: string;
  prompt: string;
  cwd: string;
  timeoutMs: number;
  /** 사람이 「중단하기」를 누르면 끊긴다. */
  signal?: AbortSignal;
  /** 작업 폴더 밖에서 이번 차례에 고칠 수 있는 디렉터리. */
  writeDirs?: string[];
  /** 호스트 프로세스에 더할 환경 변수. 할일 CLI가 같은 작업 공간을 보게 한다. */
  env?: Record<string, string>;
}

export type RoomTurnResult =
  | { ok: true; text: string; ms: number; usage?: { input: number; output: number } }
  | { ok: false; kind: "error" | "timeout" | "stopped"; text: string; ms: number };

export type RoomRunner = (req: RoomTurnRequest) => Promise<RoomTurnResult>;

export function claudeRoomArgs(prompt: string, model: string, effort?: string): string[] {
  const level = effort === "low" || effort === "medium" || effort === "high" ? effort : "";
  return ["-p", prompt, "--output-format", "json", ...(model ? ["--model", model] : []), ...(level ? ["--effort", level] : [])];
}

/**
 * `apply` 는 네트워크를 열고(`npm install`), `gitDir` 를 주면 샌드박스가 잠그는 `.git` 도 열어 커밋하게 한다.
 * 작업 폴더 밖은 `writeDirs` 로 넘긴 프로젝트 상태 디렉터리만 추가로 연다.
 */
export function codexRoomArgs(prompt: string, model: string, effort?: string, execution?: "read" | "edit" | "apply" | "text", gitDir?: string, writeDirs: string[] = []): string[] {
  const apply = execution === "apply" ? ["-c", "sandbox_workspace_write.network_access=true", ...[...(gitDir ? [gitDir] : []), ...writeDirs].flatMap((dir) => ["--add-dir", dir])] : [];
  return ["exec", "--json", "--skip-git-repo-check", "--sandbox", execution === "edit" || execution === "apply" ? "workspace-write" : "read-only", ...apply, ...(model ? ["-m", model] : []), ...(["low", "medium", "high"].includes(effort ?? "") ? ["-c", `model_reasoning_effort=${JSON.stringify(effort)}`] : []), prompt];
}

/** Grok Build 헤드리스. 답은 JSON의 `text`. 도구 자동 승인은 켜지 않는다. */
export function grokRoomArgs(prompt: string, model: string): string[] {
  return ["--no-auto-update", "-p", prompt, "--output-format", "json", ...(model ? ["-m", model] : [])];
}

/** Gemini CLI 헤드리스. 신뢰하지 않은 폴더는 `--skip-trust` 없이 거절된다. 도구 자동 승인은 켜지 않는다. */
export function geminiRoomArgs(prompt: string, model: string): string[] {
  return ["-p", prompt, "--output-format", "json", "--skip-trust", ...(model ? ["-m", model] : [])];
}

/** LM Studio. `-p` 는 한 번 답하고 끝난다. */
export function lmsRoomArgs(prompt: string, role: string, model: string): string[] {
  return ["chat", "-p", prompt, "--system-prompt", role.trim() || "짧게 답한다.", model.trim()];
}

export function isEmbeddingModel(model: string): boolean {
  return /embed/i.test(model);
}

/** 답이 입력·출력 양을 같이 주면 그 숫자만 남긴다. 없으면 양을 만들지 않는다. */
export function parseRoomStdout(stdout: string): { text: string; usage?: { input: number; output: number } } {
  // LM Studio `lms chat` 은 터미널 제어 문자(\x1b[K, \x1b[?25h 등)를 답 앞에 붙인다.
  const text = parseLoose(stdout).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
  const usage = readUsage(stdout);
  return usage ? { text, usage } : { text };
}

function readUsage(stdout: string): { input: number; output: number } | undefined {
  const gemini = readGeminiUsage(stdout);
  if (gemini) return gemini;
  for (const line of stdout.trim().split("\n").reverse()) {
    try {
      const body = JSON.parse(line) as {
        usage?: { input_tokens?: unknown; output_tokens?: unknown; cached_input_tokens?: unknown };
      };
      const rawInput = body.usage?.input_tokens;
      const output = body.usage?.output_tokens;
      const cached = body.usage?.cached_input_tokens;
      if (typeof rawInput === "number" && typeof output === "number" && rawInput >= 0 && output >= 0) {
        const input =
          typeof cached === "number" && cached > 0 && cached <= rawInput
            ? rawInput - cached
            : rawInput;
        return { input, output };
      }
    } catch {
      // 평문 줄.
    }
  }
  return undefined;
}

/** Gemini `--output-format json` 은 여러 줄 JSON 하나다. 모델별 `stats.models.*.tokens` 를 더한다. 생각 토큰은 출력에 넣는다. */
function readGeminiUsage(stdout: string): { input: number; output: number } | undefined {
  const body = parseWholeJson(stdout);
  const models = (body?.stats as { models?: unknown } | undefined)?.models;
  if (!models || typeof models !== "object") return undefined;
  let input = 0;
  let output = 0;
  let found = false;
  for (const entry of Object.values(models as Record<string, { tokens?: Record<string, unknown> }>)) {
    const t = entry?.tokens;
    const prompt = t?.prompt;
    const candidates = t?.candidates;
    if (typeof prompt !== "number" || typeof candidates !== "number") continue;
    const cached = typeof t?.cached === "number" && t.cached > 0 && t.cached <= prompt ? t.cached : 0;
    const thoughts = typeof t?.thoughts === "number" && t.thoughts > 0 ? t.thoughts : 0;
    input += prompt - cached;
    output += candidates + thoughts;
    found = true;
  }
  return found ? { input, output } : undefined;
}

function parseWholeJson(stdout: string): Record<string, unknown> | null {
  const trimmed = stdout.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const body = JSON.parse(trimmed) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * 실패해도 `error.message` 가 든 JSON을 주는 CLI(Gemini)가 있다 — 모델 오류는 stdout,
 * 한도 초과는 재시도 스택 뒤 stderr 끝에 붙는다. 스택은 길어서 이 한 줄만 남긴다.
 */
export function readJsonError(stdout: string, stderr = ""): string {
  const tailStart = stderr.lastIndexOf("\n{");
  for (const candidate of [stdout, tailStart >= 0 ? stderr.slice(tailStart) : ""]) {
    const message = (parseWholeJson(candidate)?.error as { message?: unknown } | undefined)?.message;
    if (typeof message === "string" && message) return message;
  }
  return "";
}

function parseLoose(stdout: string): string {
  const trimmed = stdout.trim();
  if (!trimmed) return "";
  const whole = parseWholeJson(trimmed);
  if (typeof whole?.response === "string") return whole.response;
  const last = trimmed.split("\n").at(-1) ?? "";
  try {
    const body = JSON.parse(last) as Record<string, unknown>;
    if (typeof body.text === "string") return body.text;
    if (typeof body.result === "string") return body.result;
    if (typeof body.response === "string") return body.response;
  } catch {
    // 평문 답.
  }
  try {
    let text = "";
    for (const line of trimmed.split("\n")) {
      const event = JSON.parse(line) as Record<string, unknown>;
      const item = event.item as Record<string, unknown> | undefined;
      if (event.type === "item.completed" && item?.type === "agent_message" && typeof item.text === "string") text = item.text;
    }
    if (text) return text;
  } catch {
    // 평문.
  }
  return trimmed;
}

function runProcess(
  bin: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  stdin?: string,
  signal?: AbortSignal,
  env?: Record<string, string>,
): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      stdio: [stdin !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
      env: env ? { ...process.env, ...env } : process.env,
      detached: true,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const killGroup = (signal: NodeJS.Signals) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        child.kill(signal);
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup("SIGTERM");
      setTimeout(() => killGroup("SIGKILL"), 2000).unref();
      setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ code: null, stdout, stderr, timedOut });
        }
      }, 100).unref();
    }, timeoutMs);
    const stop = () => {
      killGroup("SIGTERM");
      setTimeout(() => killGroup("SIGKILL"), 2000).unref();
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
    if (stdin !== undefined && child.stdin) {
      child.stdin.write(stdin);
      child.stdin.end();
    }
    child.stdout?.on("data", (chunk) => (stdout += chunk));
    child.stderr?.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      resolve({ code: -1, stdout, stderr: stderr || error.message, timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

/** 대화방에서 Claude가 묻지 않고 쓰는 도구. 셸은 검사 · 빌드 · 상태 보기 · 스크립트 · 설치 · 커밋 — 목록에 없는 명령은 거절된다. */
export const APPLY_ALLOWED = [
  "Read", "Grep", "Glob", "Edit", "Write",
  "Bash(cd:*)", "Bash(ls:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)",
  "Bash(npx tsc:*)", "Bash(npx vitest:*)", "Bash(npx vite build:*)", "Bash(npm run:*)", "Bash(npm test:*)",
  "Bash(node:*)", "Bash(python3:*)", "Bash(python:*)", "Bash(npm install:*)", "Bash(git add:*)", "Bash(git commit:*)",
  "Bash(ps:*)", "Bash(lsof:*)", "Bash(kill -0:*)", "Bash(kill -TERM:*)",
  "Bash(pnpm run:*)", "Bash(nohup node:*)", "Bash(nohup npm run:*)", "Bash(nohup pnpm run:*)",
].join(",");
export const APPLY_DENIED = ["Bash(git push:*)", "Bash(git reset:*)", "Bash(git checkout:*)", "Bash(rm:*)"].join(",");

/** 직접 고칠 수 있는 사람 — 편집 권한을 제한할 수 있는 Claude · Codex. Grok · 로컬 모델은 말만 한다. */
export function canApply(member: RoomMember): boolean {
  return member.speaker === "claude-code" || member.speaker === "codex";
}

export const defaultRoomRunner: RoomRunner = async (req) => {
  const started = Date.now();
  if (req.execution === "text" && req.speaker !== "claude-code" && req.speaker !== "local") return { ok: false, kind: "error", text: "이 공급자의 도구 없는 실행은 아직 지원하지 않습니다.", ms: 0 };
  const args =
    req.speaker === "claude-code"
      ? claudeRoomArgs(req.prompt, req.model, req.effort)
      : req.speaker === "codex"
        ? codexRoomArgs(req.prompt, req.model, req.effort, req.execution, req.execution === "apply" && (await fs.stat(path.join(req.cwd, ".git")).then((s) => s.isDirectory(), () => false)) ? path.join(req.cwd, ".git") : undefined, req.writeDirs)
        : req.speaker === "grok"
          ? grokRoomArgs(req.prompt, req.model)
          : req.speaker === "gemini"
            ? geminiRoomArgs(req.prompt, req.model)
            : lmsRoomArgs(req.prompt, req.role, req.model);
  if (req.execution === "text" && req.speaker === "claude-code") {
    args.push("--safe-mode", "--tools", "", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--no-session-persistence", "--system-prompt", req.role);
  } else if (req.execution === "text" && req.speaker === "local") {
    args.push("--dont-fetch-catalog");
  } else if (req.execution === "apply" && req.speaker === "claude-code") {
    args.push("--tools", "Read,Grep,Glob,Edit,Write,Bash", "--allowedTools", APPLY_ALLOWED, "--disallowedTools", APPLY_DENIED, "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}');
    for (const dir of req.writeDirs ?? []) args.push("--add-dir", dir);
  } else if (req.execution && req.speaker === "claude-code") {
    const tools = req.execution === "edit" ? "Read,Grep,Glob,Edit,Write" : "Read,Grep,Glob";
    args.push("--tools", tools, "--allowedTools", tools, "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}');
  }
  if (req.execution && req.speaker === "grok") return { ok: false, kind: "error", text: "Grok의 테스트 도구 권한 제한은 아직 확인되지 않았다. 읽기·편집 권한을 제한할 수 있는 담당을 선택한다.", ms: 0 };
  if (req.execution && req.speaker === "gemini") return { ok: false, kind: "error", text: "Gemini의 테스트 도구 권한 제한은 아직 확인되지 않았다. 읽기·편집 권한을 제한할 수 있는 담당을 선택한다.", ms: 0 };
  const run = await runProcess(req.bin, args, req.cwd, req.timeoutMs, undefined, req.signal, req.env);
  const ms = Date.now() - started;
  if (req.signal?.aborted) return { ok: false, kind: "stopped", text: "사람이 중단했다.", ms };
  if (run.timedOut) return { ok: false, kind: "timeout", text: "답을 기다리는 시간을 넘겼다.", ms };
  const parsed = parseRoomStdout(run.stdout);
  if (run.code !== 0 || !parsed.text) {
    return { ok: false, kind: "error", text: (readJsonError(run.stdout, run.stderr) || run.stderr || parsed.text || "호스트가 아무 말 없이 끝났다.").trim().slice(0, 800), ms };
  }
  return { ok: true, text: parsed.text, ms, ...(parsed.usage ? { usage: parsed.usage } : {}) };
};

const running = new Set<string>();
const stoppers = new Map<string, AbortController>();
/** 고칠 수 있는 사람이 낀 바퀴는 프로젝트마다 한 번에 하나 — 두 방이 같은 파일을 동시에 고치지 않게. */
const applying = new Set<string>();

/** 사전 준비도 기존 실행 잠금을 공유한다. 프로젝트별 한 작업, 대화별 한 호출. */
export function claimPreparationRoom(alias: string, roomId: string) {
  const key = `${alias}/${roomId}`;
  if (runningRoomAliases().includes(alias) || applying.has(alias)) throw new Error("프로젝트의 다른 LLM 작업이 끝난 뒤 진행해주세요.");
  const controller = new AbortController();
  running.add(key); applying.add(alias); stoppers.set(key, controller);
  return { signal: controller.signal, abort: () => controller.abort(), release: () => { running.delete(key); applying.delete(alias); stoppers.delete(key); } };
}

/** 손댄 파일(git 기준)과 그 수정 시각. git 저장소가 아니면 null. */
export type DirtySnapshot = (cwd: string) => Promise<Map<string, number> | null>;

export const gitDirtySnapshot: DirtySnapshot = async (cwd) => {
  const run = await runProcess("git", ["status", "--porcelain=v1", "-z", "-uall"], cwd, 20_000);
  if (run.code !== 0) return null;
  const tokens = run.stdout.split("\0").filter(Boolean);
  const files = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const file = token.slice(3);
    // 이름 바꿈 · 복사는 다음 칸이 옛 이름이다.
    if (/^[RC]/.test(token)) i++;
    try {
      files.set(file, (await fs.stat(path.join(cwd, file))).mtimeMs);
    } catch {
      files.set(file, -1);
    }
  }
  return files;
};

/** 차례 전후로 새로 손대졌거나, 다시 고쳐졌거나, 원래대로 돌아간 파일. */
export function changedFiles(before: Map<string, number>, after: Map<string, number>): string[] {
  const out = new Set<string>();
  for (const [file, mtime] of after) if (before.get(file) !== mtime) out.add(file);
  for (const file of before.keys()) if (!after.has(file)) out.add(file);
  return [...out].sort((a, b) => a.localeCompare(b));
}

/** 모델의 보고 뒤에 Patchbay가 직접 센 바뀐 파일을 붙인다 — 모델의 말만 믿지 않게. 안 바뀌었으면 붙이지 않는다. */
export function changeNote(files: string[] | null): string {
  if (files === null || files.length === 0) return "";
  const shown = files.slice(0, 30).map((file) => `- \`${file}\``);
  return [`**Patchbay 확인 · 바뀐 파일 ${files.length}개**`, ...shown, ...(files.length > 30 ? [`- 외 ${files.length - 30}개`] : [])].join("\n");
}

export function isRoomRunning(alias: string, roomId: string): boolean {
  return running.has(`${alias}/${roomId}`);
}

/** 지금 어느 방에서든 LLM이 답하는 중인 프로젝트. */
export function runningRoomAliases(): string[] {
  return [...running].map((key) => key.slice(0, key.lastIndexOf("/")));
}

/** 이전 대화의 맥락을 지금 방에 붙인다. 모델을 부르지 않는다. 방이 없으면 새로 만든다. */
export async function attachRoomMemory(
  studioHome: string,
  input: { alias: string; roomId?: string; text: string; sourceId: string },
): Promise<{ ok: true; roomId: string } | { ok: false; status: 400 | 404 | 409; error: string }> {
  const text = input.text.trim();
  const sourceId = input.sourceId.trim();
  if (!text) return { ok: false, status: 400, error: "붙일 맥락이 비어 있다." };
  if (!sourceId) return { ok: false, status: 400, error: "어느 기록에서 왔는지 없다." };
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  const roomId = input.roomId ?? newRoomId();
  if (input.roomId) {
    let existing;
    try {
      existing = await readRoom(studioHome, input.alias, roomId);
    } catch (error) {
      return { ok: false, status: 400, error: (error as Error).message };
    }
    if (!existing) return { ok: false, status: 404, error: `대화방 ${roomId} 가 없다.` };
    if (existing.messages.some((m) => m.role === "memory")) {
      return { ok: false, status: 400, error: "이 방에는 맥락이 이미 있다." };
    }
    const meta = await readRoomMeta(studioHome, input.alias, roomId);
    if (meta.kept) return { ok: false, status: 409, error: "이 방은 읽기만 된다. 이 방에서 계속한 뒤에 붙인다." };
  }
  try {
    await appendRoomMessage(studioHome, input.alias, roomId, { role: "memory", text, sourceId });
  } catch (error) {
    return { ok: false, status: 400, error: (error as Error).message };
  }
  return { ok: true, roomId };
}

export { newRoomId };

export interface SendRoomInput {
  alias: string;
  roomId?: string;
  text: string;
  round?: RoundKind;
}

function memberKey(member: RoomMember): string {
  return `${member.speaker}\n${member.model.trim()}\n${member.effort ?? ""}\n${member.name?.trim() ?? ""}`;
}

export function checkMembers(members: RoomMember[]): string | null {
  const seen = new Set<string>();
  for (const member of members) {
    if (!(ROOM_SPEAKERS as readonly string[]).includes(member.speaker)) return "말할 사람을 알지 못한다.";
    if (member.speaker === "local" && !member.model.trim()) return "로컬 모델은 LM Studio 모델 id가 필요하다.";
    if (member.speaker === "local" && isEmbeddingModel(member.model)) return "임베딩 모델은 말하는 사람이 아니다.";
    const key = memberKey(member);
    if (seen.has(key)) return "같은 사람을 한 바퀴에 두 번 부르지 않는다.";
    seen.add(key);
  }
  return null;
}

async function ensureRoom(studioHome: string, alias: string, roomId: string): Promise<RoomMeta> {
  const meta = await readRoomMeta(studioHome, alias, roomId);
  await writeRoomMeta(studioHome, alias, roomId, meta);
  return meta;
}

export async function saveRoomCast(
  studioHome: string,
  input: { alias: string; roomId?: string; members: RoomMember[]; now?: () => Date },
): Promise<{ ok: true; roomId: string } | { ok: false; status: 400 | 404 | 409; error: string }> {
  const problem = checkMembers(input.members);
  if (problem) return { ok: false, status: 400, error: problem };
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  const roomId = input.roomId ?? newRoomId(input.now?.());
  if (input.roomId) {
    const existing = await readRoom(studioHome, input.alias, roomId);
    if (!existing) return { ok: false, status: 404, error: `대화방 ${roomId} 가 없다.` };
  }
  const meta = await ensureRoom(studioHome, input.alias, roomId);
  if (meta.kept) return { ok: false, status: 409, error: "이 방은 읽기만 된다." };
  if (meta.execution && !["done", "failed", "consult"].includes(meta.execution.phase)) return { ok: false, status: 409, error: "진행 중 실행의 담당은 고정돼 있다. 실행을 마친 뒤 바꾼다." };
  const members = input.members.map(member => ({ ...member, id: member.id ?? randomUUID() }));
  if (new Set(members.map(m => m.id)).size !== members.length) return { ok: false, status: 400, error: "담당 id가 중복됐다." };
  await writeRoomMeta(studioHome, input.alias, roomId, { ...meta, members });
  return { ok: true, roomId };
}

/** Agents 목록 — 프로젝트에 저장해 두고 대화마다 골라 부르는 LLM. 같은 사람 두 번은 막는다. */
export async function loadAgents(
  studioHome: string,
  alias: string,
): Promise<{ ok: true; agents: RoomMember[] } | { ok: false; status: 404; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === alias)) return { ok: false, status: 404, error: `"${alias}" 는 등록된 프로젝트가 아니다.` };
  return { ok: true, agents: await readAgents(studioHome, alias) };
}

export async function saveAgents(
  studioHome: string,
  input: { alias: string; agents: RoomMember[] },
): Promise<{ ok: true; agents: RoomMember[] } | { ok: false; status: 400 | 404; error: string }> {
  const problem = checkMembers(input.agents);
  if (problem) return { ok: false, status: 400, error: problem };
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  const agents = input.agents.map(agent => ({ ...agent, id: agent.id ?? randomUUID() }));
  await writeAgents(studioHome, input.alias, agents);
  return { ok: true, agents };
}

export function checkModes(modes: RoomMode[]): string | null {
  const seen = new Set<string>();
  for (const mode of modes) {
    const name = mode.name.trim();
    if (!name) return "모드 이름이 비어 있다.";
    if (seen.has(name)) return "같은 이름의 모드를 두 번 등록하지 않는다.";
    seen.add(name);
  }
  return null;
}

export async function loadModes(
  studioHome: string,
  alias: string,
): Promise<{ ok: true; modes: RoomMode[] } | { ok: false; status: 404; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === alias)) return { ok: false, status: 404, error: `"${alias}" 는 등록된 프로젝트가 아니다.` };
  return { ok: true, modes: await readModes(studioHome, alias) };
}

export async function saveModes(
  studioHome: string,
  input: { alias: string; modes: RoomMode[] },
): Promise<{ ok: true; modes: RoomMode[] } | { ok: false; status: 400 | 404; error: string }> {
  const problem = checkModes(input.modes);
  if (problem) return { ok: false, status: 400, error: problem };
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  const modes = input.modes.map((mode) => ({ ...mode, id: mode.id || randomUUID(), name: mode.name.trim() }));
  await writeModes(studioHome, input.alias, modes);
  return { ok: true, modes };
}

export async function saveRoomMode(
  studioHome: string,
  input: { alias: string; roomId?: string; modeId: string | null; now?: () => Date },
): Promise<{ ok: true; roomId: string; modeId: string | null; members: RoomMember[] } | { ok: false; status: 400 | 404 | 409; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  const modes = await readModes(studioHome, input.alias);
  const picked = input.modeId ? modes.find((m) => m.id === input.modeId) ?? null : null;
  if (input.modeId && !picked) {
    return { ok: false, status: 400, error: "선택한 모드가 목록에 없다." };
  }
  const roomId = input.roomId ?? newRoomId(input.now?.());
  if (input.roomId) {
    const existing = await readRoom(studioHome, input.alias, roomId);
    if (!existing) return { ok: false, status: 404, error: `대화방 ${roomId} 가 없다.` };
  }
  const meta = await ensureRoom(studioHome, input.alias, roomId);
  if (meta.kept) return { ok: false, status: 409, error: "이 방은 읽기만 된다." };
  if (meta.execution && !["done", "failed", "consult"].includes(meta.execution.phase)) {
    return { ok: false, status: 409, error: "진행 중인 실행에서는 모드를 바꾸지 않는다." };
  }
  let members = meta.members;
  if (picked?.agentIds && picked.agentIds.length > 0) {
    const agents = await readAgents(studioHome, input.alias);
    const ordered: RoomMember[] = [];
    for (const agentId of picked.agentIds) {
      const inRoom = members.find((m) => m.id === agentId);
      if (inRoom) {
        ordered.push({ ...inRoom, enabled: true });
        continue;
      }
      const inAgents = agents.find((a) => a.id === agentId);
      if (inAgents) {
        ordered.push({ ...inAgents, id: inAgents.id ?? randomUUID(), enabled: true });
      }
    }
    if (ordered.length > 0) {
      const chosenIds = new Set(ordered.map((m) => m.id));
      const rest = members.filter((m) => !chosenIds.has(m.id)).map((m) => ({ ...m, enabled: false }));
      members = [...ordered, ...rest];
    }
  }
  const nextModeId = picked ? picked.id : null;
  await writeRoomMeta(studioHome, input.alias, roomId, { ...meta, members, modeId: nextModeId });
  return { ok: true, roomId, modeId: nextModeId, members };
}

export async function removeRoom(
  studioHome: string,
  input: { alias: string; roomId: string },
): Promise<{ ok: true } | { ok: false; status: 400 | 404 | 409; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  if (running.has(`${input.alias}/${input.roomId}`)) {
    return { ok: false, status: 409, error: "이 대화방은 답을 기다리는 중이다." };
  }
  const meta = await readRoomMeta(studioHome, input.alias, input.roomId);
  if (meta.execution && !["done", "failed", "consult"].includes(meta.execution.phase)) return { ok: false, status: 409, error: "진행 중인 테스트 실행은 종료하거나 상담으로 넘긴 뒤 삭제한다." };
  let gone = false;
  try {
    gone = await deleteRoom(studioHome, input.alias, input.roomId);
  } catch (error) {
    return { ok: false, status: 400, error: (error as Error).message };
  }
  if (!gone) return { ok: false, status: 404, error: `대화방 ${input.roomId} 가 없다.` };
  return { ok: true };
}

export async function saveRoomTitle(
  studioHome: string,
  input: { alias: string; roomId: string; title: string },
): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  const existing = await readRoom(studioHome, input.alias, input.roomId);
  if (!existing) return { ok: false, status: 404, error: `대화방 ${input.roomId} 가 없다.` };
  const meta = await readRoomMeta(studioHome, input.alias, input.roomId);
  await writeRoomMeta(studioHome, input.alias, input.roomId, { ...meta, title: input.title });
  return { ok: true };
}

export async function saveRoomKept(
  studioHome: string,
  input: { alias: string; roomId: string; kept: boolean },
): Promise<{ ok: true } | { ok: false; status: 400 | 404 | 409; error: string }> {
  const studio = await readStudio(studioHome);
  if (!studio.projects.some((p) => p.alias === input.alias)) {
    return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };
  }
  const existing = await readRoom(studioHome, input.alias, input.roomId);
  if (!existing) return { ok: false, status: 404, error: `대화방 ${input.roomId} 가 없다.` };
  if (!input.kept && running.has(`${input.alias}/${input.roomId}`)) {
    return { ok: false, status: 409, error: "이 대화방은 답을 기다리는 중이다." };
  }
  const meta = await readRoomMeta(studioHome, input.alias, input.roomId);
  await writeRoomMeta(studioHome, input.alias, input.roomId, { ...meta, kept: input.kept });
  return { ok: true };
}

/**
 * 「브리핑」 한 마디면 오늘 할 일을 짧게 알린다 (사용자 요청 2026-10-26). 「브리핑 다시(해)」도 같은 자료로 다시 한다.
 * 미완료 할일(Tasks 순서)과 최근 완료를 그대로 넣어, 도구 없이도 같은 자료로 답하게 한다.
 */
export async function briefingPrompt(studioHome: string, alias: string, now: Date): Promise<string> {
  const open = (await readTodos(studioHome, alias)).filter(row => !row.done && !row.inactive && !row.deletedAt);
  const recent = (await readTodoHistory(studioHome, alias)).slice(0, 5);
  const line = (text?: string) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  const date = now.toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });
  return [
    `사람이 「브리핑」이라고 했다. 오늘(${date}) 할 일을 간결하게 브리핑한다.`,
    // 요점 · 할 일이 한눈에 갈라져 보이게 칸을 고정한다. 대화창은 ## 제목 · 표를 모양으로 그린다 (사용자 요청 2026-10-26).
    // 형식 원본은 Patchbay 규칙 briefing(workspace/projects/patchbay/rules/briefing.md) — 바꾸면 같이 고친다.
    "형식: 아래 네 칸을 이 순서 · 이 제목 그대로 쓴다. ** 강조는 쓰지 않는다 — 칸 구분은 제목과 표가 한다. 전체 20줄 이내.",
    "## 요점 — 오늘 무엇이 제일 중요한지 1~2줄.",
    "## 지금 할 일 — 표 | 순서 | 할 일 | 왜 지금 |. 아래 Tasks 순서대로 위 3~5건, 칸마다 짧게. 순서 칸은 Tasks 번호.",
    "## 정하실 것 — 사람이 정해야 하는 것만 번호 목록으로, 건마다 「무엇을 · 고를 것」 한 줄. 없으면 「없음」.",
    "## 최근 끝낸 일 — 3줄 이내 목록.",
    // 2026-10-27 브리핑이 표에 없는 번호(2~8번 · 9번 · 19번)를 불렀다 — 규칙 briefing 「하지 않음」.
    "Tasks 번호는 「지금 할 일」 표에 실은 것만 쓴다. 표에 없는 할 일은 번호(「2~8번」 같은 범위 포함)로 부르지 않는다 — 꼭 말해야 하면 제목으로 부른다.",
    "파일을 고치거나 할일 목록을 바꾸지 않는다. 순서가 시급성 · 중요도와 맞지 않아 보이면 바꾸자고 제안만 하고, 사람이 맡기면 그때 order 명령으로 바꾼다.",
    `미완료 Tasks (${open.length}건, 위가 먼저):`,
    ...(open.length ? open.map((row, i) => `${i + 1}. [${row.id}] ${row.title}${row.detail ? ` — ${line(row.detail)}` : ""}`) : ["(없음)"]),
    "최근 완료:",
    ...(recent.length ? recent.map(row => `- ${new Date(row.completedAt).toLocaleDateString("sv-SE")} ${row.title}`) : ["(없음)"]),
  ].join("\n");
}

export type SendRoomResult =
  | { ok: true; roomId: string; done: Promise<void> }
  | { ok: false; status: 400 | 404 | 409 | 503; error: string };

export async function sendRoomTurn(
  studioHome: string,
  input: SendRoomInput,
  deps: { runner?: RoomRunner; bin?: string | null; timeoutMs?: number; now?: () => Date; snapshot?: DirtySnapshot } = {},
): Promise<SendRoomResult> {
  const text = input.text.trim();
  if (!text && !input.round) return { ok: false, status: 400, error: "보낼 말이 비어 있다." };
  const studio = await readStudio(studioHome);
  const project = studio.projects.find((p) => p.alias === input.alias);
  if (!project) return { ok: false, status: 404, error: `"${input.alias}" 는 등록된 프로젝트가 아니다.` };

  const roomId = input.roomId ?? newRoomId(deps.now?.());
  const key = `${input.alias}/${roomId}`;
  if (running.has(key)) return { ok: false, status: 409, error: "이 대화방은 답을 기다리는 중이다." };

  const now = () => deps.now?.() ?? new Date();
  let existing: Awaited<ReturnType<typeof readRoom>>;
  try {
    existing = await readRoom(studioHome, input.alias, roomId);
  } catch (error) {
    return { ok: false, status: 400, error: (error as Error).message };
  }
  if (input.roomId && !existing) return { ok: false, status: 404, error: `대화방 ${roomId} 가 없다.` };
  const meta = existing ? await readRoomMeta(studioHome, input.alias, roomId) : await ensureRoom(studioHome, input.alias, roomId);
  if (meta.kept) return { ok: false, status: 409, error: "이 방은 읽기만 된다. 이 방에서 계속하면 다시 말한다." };
  if (meta.execution) return { ok: false, status: 409, error: "테스트 실행 방에서는 실행 버튼을 사용한다. 새 요구는 상담으로 보낸다." };

  const kind = input.round ?? roundKind(text);
  const live = meta.members.filter((member) => member.enabled !== false);
  if (kind && live.length === 0) {
    return { ok: false, status: 400, error: "켜진 사람이 없다. LLM에서 사람을 켜면 대화 화면에 아이콘이 나온다." };
  }
  const preparedReview = latestPreparations(await readTodoPreparations(studioHome, input.alias)).find(v => v.roomId === roomId && v.status !== "done");
  const activeMode = preparedReview
    ? { id: "preparation-review", name: "준비 결과 검토", execution: "read" as const, prompt: "준비 결과에 대한 질문에 답한다. 파일을 바꾸거나 업무를 실행하지 않는다. 실행은 준비 결과의 승인 버튼, 수정은 수정 요청을 사용하도록 안내한다." }
    : meta.modeId ? (await readModes(studioHome, input.alias)).find((m) => m.id === meta.modeId) ?? null : null;
  const modeExec = activeMode?.execution ?? "apply";
  const acts = Boolean(kind) && modeExec !== "read" && live.some(canApply);
  if (acts && applying.has(input.alias)) return { ok: false, status: 409, error: "이 프로젝트의 다른 대화방에서 LLM이 일하는 중이다. 끝난 뒤 보낸다." };
  // 채팅으로 맡긴 일이 최우선이다 — 이 대화의 할일을 Tasks 맨 위로 올리고 바로 실행한다.
  let linked = false;
  if (acts) {
    await updateTodos(studioHome, input.alias, rows => {
      const queue = rows.filter(todo => !todo.done && !todo.inactive);
      const mine = queue.find(todo => todo.roomId === roomId);
      linked = Boolean(mine);
      if (!mine || queue[0] === mine) return rows;
      const rest = rows.filter(todo => todo !== mine);
      rest.splice(rest.indexOf(queue[0]!), 0, mine);
      return rest;
    }, now());
  }

  const modeTag = activeMode
    ? {
        modeId: activeMode.id,
        modeName: activeMode.name,
        ...(activeMode.icon ? { modeIcon: activeMode.icon } : {}),
        ...(activeMode.color ? { modeColor: activeMode.color } : {}),
      }
    : {};
  if (text) await appendRoomMessage(studioHome, input.alias, roomId, { role: "user", text, ...modeTag }, now());
  if (input.round) await appendRoomMessage(studioHome, input.alias, roomId, { role: "user", text: input.round === "talk" ? "대화 시작" : "토의 시작", ...(!text ? modeTag : {}) }, now());
  if (!kind) return { ok: true, roomId, done: Promise.resolve() };
  // 이 바퀴에 끝나는 이 방의 할일을 가려 완료 안내를 붙인다.
  const openHere = new Set((await readTodos(studioHome, input.alias)).filter(todo => !todo.done && todo.roomId === roomId).map(todo => todo.id));

  running.add(key);
  if (acts) applying.add(input.alias);
  const stop = new AbortController();
  stoppers.set(key, stop);
  const runner = deps.runner ?? defaultRoomRunner;
  const snapshot = deps.snapshot ?? gitDirtySnapshot;
  const done = (async () => {
    try {
      const todoFile = todosPath(studioHome, input.alias);
      const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
      const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../packages/cli/dist/index.js");
      // `env …` 로 시작하면 허용 목록(Bash(node:*))에 걸리지 않아 승인 요청으로 막힌다(2026-10-26). 작업 공간 · node 경로는 환경 변수로 넘긴다.
      const todoCommand = `node ${quote(cli)} todo`;
      const todoEnv = { PATCHBAY_HOME: studioHome, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}` };
      const projectFlag = `--project ${quote(input.alias)}`;
      // 프로젝트 규칙 · 스킬 — 어떤 LLM이든 같은 칸을 받는다 (사용자 결정 2026-10-27). 못 읽으면 빼고 대화는 잇는다.
      const rules = await Promise.all([listProjectRules(studioHome, input.alias), listProjectSkills(studioHome, input.alias)])
        .then(async ([ruleRows, skillRows]) => rulesPrompt(ruleRows, skillRows, await pickedRules(ruleRows, skillRows, text)), () => "");
      const briefing = /^브리핑(\s*다시\s*(해|해 ?줘)?)?$/.test(text) ?`\n${await briefingPrompt(studioHome, input.alias, now())}` : "";
      const userRequestInstruction = "\n사용자에게 직접 조작을 요청할 일이 있으면 설명과 분리한 줄에 '직접 하실 일: <구체적인 행동>'으로 쓴다. 고르거나 입력할 답은 기존 질문 칸을 쓴다. 직접 수행할 수 있는 일을 사용자에게 넘기거나 필요 없는 요청을 만들지 않는다.";
      const todoInstruction = [
        "서버 재시작은 작업 실행 권한에 포함된다. 해당 프로젝트의 재시작 스크립트나 관리 API를 우선 사용하고, 없으면 ps·lsof로 경로·포트·PID를 대조한 뒤 그 서버 PID만 kill -TERM으로 종료하고 다시 시작한다. 다른 프로젝트·시스템 프로세스나 이름 패턴으로 일괄 종료하지 않는다.",
        "백그라운드 서버는 로그를 남기고 기존 포트·데이터 경로·환경을 유지한다. 재시작 뒤 HTTP 응답과 실제 화면을 확인한다. Patchbay 콘솔 자체는 기존 재시작 API의 실행 중 작업 보호를 지키고 우회 종료하지 않는다. 권한에 막히면 제한을 우회하거나 전체 샌드박스를 해제하지 말고 정확한 실패를 보고한다.",
        "실제로 작업을 수행했거나 사용자가 이 대화의 주제를 끝냈다고 한 차례라면 끝나기 전에 이 프로젝트의 이후 할 일 목록도 현재 상태에 맞춘다.",
        `읽기용 목록 파일: ${todoFile}. 이 파일을 직접 쓰거나 덮어쓰지 않는다. 다음 CLI가 검증·잠금·원자 저장을 수행한다.`,
        `목록 확인: ${todoCommand} list ${projectFlag} --json`,
        `후속 할일 추가: ${todoCommand} add ${projectFlag} --title '할일 제목' --detail '구체적인 요구사항' --room ${quote(roomId)} --json`,
        `완료 처리: ${todoCommand} update ${projectFlag} --id '기존 할일 ID' --done --json`,
        `규칙 · 스킬 저장(사용자가 저장하라고 할 때만): node ${quote(cli)} rule save ${projectFlag} --name '이름' --description '한 줄 설명' --body '본문' [--always 늘 지킬 규칙] [--skill 스킬] --json`,
        `내용 수정: ${todoCommand} update ${projectFlag} --id '기존 할일 ID' --title '제목' --detail '요구사항' --json`,
        `우선순위 변경: ${todoCommand} order ${projectFlag} --ids '먼저 할 ID,그다음 ID' --json — 적은 미완료 할일이 그 순서로 맨 앞에 오고 나머지는 원래 순서대로 뒤에 선다. 사용자가 순서 · 우선순위 조정을 맡기면 시급성과 중요도로 정하고 이 명령으로 반영한다.`,
        "사용자가 순서 변경을 맡기지 않았으면 기존 배열 순서를 보존하고, id·at·roomId·source·inactive는 늘 보존한다. 새 일반 할일에는 source를 넣지 않는다. source의 stage·attention은 자동 추천 전용이며 llm은 할일의 유효한 값이 아니다. completedAt은 CLI가 완료 시각으로 기록한다. 수행 중인 대화와 roomId가 같은 할일을 우선 확인한다. 답변이나 확인만으로 done을 true로 만들지 않는다. 단, 사용자가 이 대화의 주제가 끝났다고 말하면(예: 「끝났어」 「이건 완료」 「다음으로 넘어가자」) 작업이 없었어도 이 대화와 roomId가 같은 미완료 할일을 update --done으로 완료한다.",
        ...(linked ? [] : [`이 대화(roomId: ${roomId})에 연결된 할일이 없다. 사용자가 이번 차례에 작업을 맡겼으면 add 명령에 --first를 붙여 첫 미완료 할일 앞에 추가하고 --room ${quote(roomId)}으로 연결한다 — 채팅으로 맡긴 일이 최우선이다.`]),
        "실행 중 발생한 미해결 오류·후속 작업은 구체적인 할일로 목록 맨 아래에 추가한다. 같은 미완료 항목이 이미 있으면 중복 추가하지 않는다. 6건은 화면 표시 기준일 뿐 저장 개수 제한이 아니다. 기존 할일을 새 목록으로 교체하거나 6건으로 잘라내지 않는다.",
        "방금 끝낸 항목은 done=true로 보존하고(CLI update --done), 새로 드러난 구체적인 다음 작업은 추가하며, 아직 끝나지 않은 기존 항목을 임의로 지우지 않는다. 질문에 답만 한 차례에는 목록을 바꾸지 않는다 — 사용자가 주제를 끝냈다고 한 경우만 그 할일을 완료한다.",
        "작업을 계획했다면 대시보드 흐름도의 세부 항목에도 남긴다. 사용자가 보고 무엇을 할지 알 수 있게 한다.",
        `세부 항목 파일: ${cycleItemsPath(studioHome, input.alias)}. 직접 덮어쓰지 않고 @patchbay/core의 updateCycleItems로 변경한다.`,
        '형식: {"items":[{"id":"고유한 값","step":"design|build|test|review","task":"작업 이름","name":"업무명","desc":"무엇을 하는지 짧게","tag":"UI|Agent|데이터|서버|문서","source":"llm","at":"ISO 시각"}]}',
        "task는 흐름도 표의 작업 이름(설계는 PRD 주제, 구현·테스트는 LangGraph 노드 이름)과 같게 쓴다. name은 80자, desc는 200자 이하. 새 항목은 source를 llm으로 해서 맨 아래에 추가한다. 같은 작업 아래 같은 이름이 있으면 추가하지 않는다. 기존 항목의 id·todoId와 source가 user인 항목은 그대로 둔다.",
      ].join("\n");
      // 토의 모드의 토의는 Claude 주장 → Codex 반론 → Grok 빠진 점 → 로컬 모델 정리 순서다 (R6.8, 사용자 결정 2026-10-21).
      // 같은 종류끼리는 방에 적힌 순서를 지킨다.
      const speakers = kind === "discuss" && activeMode?.id === "discuss"
        ? [...live].sort((a, b) => ROOM_SPEAKERS.indexOf(a.speaker) - ROOM_SPEAKERS.indexOf(b.speaker))
        : live;
      for (const member of speakers) {
        if (stop.signal.aborted) break;
        const bin = deps.bin !== undefined ? deps.bin : resolveRoomBin(member.speaker);
        const label = member.speaker === "local" && member.model.trim() ? member.model.trim() : ROOM_SPEAKER_LABEL[member.speaker];
        if (!bin) {
          await appendRoomMessage(studioHome, input.alias, roomId, { role: "system", kind: "error", text: `${label} 없음` }, now());
          continue;
        }
        const after = await readRoom(studioHome, input.alias, roomId);
        const canEdit = canApply(member);
        const memberExecution: "read" | "edit" | "apply" | undefined =
          modeExec === "read"
            ? (preparedReview || canEdit ? "read" : undefined)
            : modeExec === "edit"
              ? (canEdit ? "edit" : undefined)
              : (canEdit ? "apply" : undefined);
        const act = memberExecution === "apply" || memberExecution === "edit";
        const before = act ? await snapshot(project.path) : null;
        const result = await runner({
          speaker: member.speaker,
          model: member.model.trim(),
          role: member.role,
          ...(member.effort ? { effort: member.effort } : {}),
          bin,
          prompt: `${roundPrompt(after?.messages ?? [], member, kind, activeMode)}${rules}${briefing}${userRequestInstruction}${memberExecution === "apply" ? `\n${todoInstruction}` : ""}`,
          cwd: project.path,
          timeoutMs: deps.timeoutMs ?? (act ? ROOM_ACT_TIMEOUT_MS : ROOM_TURN_TIMEOUT_MS),
          ...(memberExecution ? { execution: memberExecution } : {}),
          ...(memberExecution === "apply" ? { writeDirs: [path.dirname(todoFile)], env: todoEnv } : {}),
          signal: stop.signal,
        });
        const later = before ? await snapshot(project.path) : null;
        const note = changeNote(before && later ? changedFiles(before, later) : null);
        if (result.ok) {
          await appendRoomMessage(
            studioHome,
            input.alias,
            roomId,
            {
            role: "speaker",
            speaker: member.speaker,
            model: member.model.trim(),
            text: note ? `${result.text}\n\n${note}` : result.text,
            ms: result.ms,
            ...(member.id ? { memberId: member.id } : {}),
            ...((member.speaker === "claude-code" || member.speaker === "codex") && member.effort ? { effort: member.effort } : {}),
            ...(result.usage ? { usage: result.usage } : {}),
          },
            now(),
          );
        } else {
          if (member.speaker === "claude-code" || member.speaker === "codex" || member.speaker === "gemini") {
            await recordLlmQuotaExhausted(studioHome, member.speaker, result.text, now()).catch(() => undefined);
          }
          await appendRoomMessage(
            studioHome,
            input.alias,
            roomId,
            { role: "system", kind: result.kind, text: `${label} — ${result.text}${note ? `\n\n${note}` : ""}` },
            now(),
          );
        }
      }
    } finally {
      try {
        // 화면을 닫아도 Agent가 완료한 할일과 마지막 응답을 즉시 보관한다.
        const todos = await updateTodos(studioHome, input.alias, rows => rows, now());
        await announceDone(studioHome, input.alias, roomId, todos.filter(todo => todo.done && openHere.has(todo.id)), live, now());
      } catch (error) {
        await appendRoomMessage(studioHome, input.alias, roomId, { role: "system", kind: "error", text: `할일 기록 보관 실패: ${(error as Error).message}` }, now()).catch(() => undefined);
      }
      running.delete(key);
      stoppers.delete(key);
      if (acts) applying.delete(input.alias);
    }
  })();
  return { ok: true, roomId, done };
}

/**
 * 대화의 할일이 끝나면 완료 안내와 다음 할일의 대화방을 남긴다 (사용자 요청 2026-10-27).
 * Tasks는 이 안내가 붙고 바퀴가 끝난 뒤에 그 할일을 완료로 옮긴다 — 바퀴 동안은 running으로 남는다.
 */
async function announceDone(studioHome: string, alias: string, roomId: string, finished: TodoItem[], members: RoomMember[], at: Date): Promise<void> {
  for (const todo of finished) {
    const next = (await readTodos(studioHome, alias)).find(row => !row.done && !row.inactive && !row.deletedAt && !finished.some(done => done.id === row.id));
    if (!next) {
      await appendRoomMessage(studioHome, alias, roomId, { role: "system", kind: "done", text: `완료 — ${todo.title}\n남은 할일이 없습니다.` }, at);
      continue;
    }
    const opened = await applyTodoAction(studioHome, alias, { action: "room", id: next.id }, id => isRoomRunning(alias, id), at, { excludeRoomId: roomId });
    const meta = await readRoomMeta(studioHome, alias, opened.roomId!);
    // 다음 할일에 이을 참여자가 없으면 이 방의 참여자로 이어 간다.
    if (!meta.members.length && members.length) await writeRoomMeta(studioHome, alias, opened.roomId!, { ...meta, members });
    await appendRoomMessage(studioHome, alias, roomId, { role: "system", kind: "done", text: `완료 — ${todo.title}\n다음 할일: ${next.title}`, next: { roomId: opened.roomId!, title: next.title, todoId: next.id } }, at);
  }
}

/** 완료 안내의 다음 할일을 지금 목록에서 확인한다. 예전 자기 방 링크도 별도 할일 방으로 연다. 모델은 호출하지 않는다. */
export async function openNextTodoRoom(
  studioHome: string,
  input: { alias: string; roomId: string; seq: number },
  at = new Date(),
): Promise<{ ok: true; roomId: string; todoId: string; title: string } | { ok: false; status: 404 | 409; error: string }> {
  const source = await readRoom(studioHome, input.alias, input.roomId);
  const message = source?.messages.find(row => row.seq === input.seq);
  if (!message || message.role !== "system" || message.kind !== "done" || !message.next) {
    return { ok: false, status: 404, error: "다음 할일 안내를 찾을 수 없습니다. 대화를 새로 확인해 주세요." };
  }
  const pending = (await readTodos(studioHome, input.alias)).filter(row => !row.done && !row.inactive && !row.deletedAt);
  const target = message.next;
  const next = (target.todoId ? pending.find(row => row.id === target.todoId) : undefined)
    ?? pending.find(row => row.roomId === target.roomId && row.title === target.title)
    ?? pending[0];
  if (!next) return { ok: false, status: 409, error: "남은 할일이 없습니다. 이 안내 뒤에 할일이 완료되었거나 보류되었습니다." };
  const opened = await applyTodoAction(studioHome, input.alias, { action: "room", id: next.id }, id => isRoomRunning(input.alias, id), at, { excludeRoomId: input.roomId });
  const meta = await readRoomMeta(studioHome, input.alias, opened.roomId!);
  if (!meta.members.length) {
    const origin = await readRoomMeta(studioHome, input.alias, input.roomId);
    const members = origin.members.filter(member => member.enabled !== false);
    if (members.length) await writeRoomMeta(studioHome, input.alias, opened.roomId!, { ...meta, members });
  }
  return { ok: true, roomId: opened.roomId!, todoId: next.id, title: next.title };
}

/** 이 방이 맡은 미완료 할일 — 「대화창 열기」로 만든 방이면 그 할일, 아니면 이 방에 연결된 할일이 하나일 때 그것. */
async function roomTodo(studioHome: string, alias: string, roomId: string, meta: RoomMeta): Promise<TodoItem | null> {
  const open = (await readTodos(studioHome, alias)).filter(row => !row.done && !row.inactive && !row.deletedAt && row.roomId === roomId);
  if (meta.todoId) return open.find(row => row.id === meta.todoId) ?? null;
  return open.length === 1 ? open[0]! : null;
}

/** 대화창 「완료」 — 이 방의 할일에 완료 안내 · 다음 할일 링크를 남긴 뒤 완료로 옮긴다 (사용자 요청 2026-10-27). */
export async function completeRoomTodo(
  studioHome: string,
  input: { alias: string; roomId: string },
  at = new Date(),
): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  if (running.has(`${input.alias}/${input.roomId}`)) return { ok: false, status: 409, error: "LLM이 답하는 중이다. 끝난 뒤 완료한다." };
  if (!(await readRoom(studioHome, input.alias, input.roomId))) return { ok: false, status: 404, error: `대화방 ${input.roomId} 가 없다.` };
  const meta = await readRoomMeta(studioHome, input.alias, input.roomId);
  const todo = await roomTodo(studioHome, input.alias, input.roomId, meta);
  if (!todo) return { ok: false, status: 404, error: "이 대화에 연결된 미완료 할일이 없다." };
  await announceDone(studioHome, input.alias, input.roomId, [todo], meta.members.filter(member => member.enabled !== false), at);
  await updateTodos(studioHome, input.alias, rows => rows.map(row => row.id === todo.id ? { ...row, done: true } : row), at);
  return { ok: true };
}

/** 「중단하기」 — 지금 답하는 LLM을 끊고 이 바퀴의 남은 사람은 부르지 않는다. 이미 고친 파일은 되돌리지 않는다. */
export function stopRoomTurn(input: { alias: string; roomId: string }): { ok: true } | { ok: false; status: 409; error: string } {
  const stop = stoppers.get(`${input.alias}/${input.roomId}`);
  if (!stop) return { ok: false, status: 409, error: "이 대화방에서 답하는 LLM이 없다." };
  stop.abort();
  return { ok: true };
}

/** 방마다 지금 LLM이 답하는 중인지 같이 준다 — 다른 방에서 일하는 중이면 대화창 위에 보이게. */
export async function roomListView(studioHome: string, alias: string) {
  return (await listRooms(studioHome, alias)).map((row) => ({ ...row, running: isRoomRunning(alias, row.id) }));
}

export async function roomReadView(studioHome: string, alias: string, id: string) {
  const read = await readRoom(studioHome, alias, id);
  if (!read) return null;
  const meta = await readRoomMeta(studioHome, alias, id);
  return {
    ...read,
    title: meta.title,
    displayTitle: displayRoomTitle(meta.title, read.messages),
    kept: meta.kept,
    members: meta.members,
    modeId: meta.modeId ?? null,
    execution: meta.execution ?? null,
    status: roomStatus(read.messages),
    running: isRoomRunning(alias, id),
    // 할일 파일이 깨져도 대화는 열린다 — 그때는 「완료」만 숨긴다.
    todo: await roomTodo(studioHome, alias, id, meta).then(todo => todo ? { id: todo.id, title: todo.title } : null, () => null),
  };
}

const SKIP_DIRS = new Set(["node_modules", "dist", "dist-client", "dist-server", ".git"]);

/** 이 프로젝트 안에서 첨부로 고를 수 있는 파일. 숨김 폴더와 의존성 폴더는 빠진다. */
export async function listRoomProjectFiles(
  studioHome: string,
  alias: string,
): Promise<{ ok: true; files: string[] } | { ok: false; status: 404; error: string }> {
  const studio = await readStudio(studioHome);
  const project = studio.projects.find((item) => item.alias === alias);
  if (!project) return { ok: false, status: 404, error: `"${alias}" 는 등록된 프로젝트가 아니다.` };
  const files: string[] = [];
  await walkProjectFiles(project.path, "", files);
  files.sort((a, b) => a.localeCompare(b));
  return { ok: true, files };
}

/** 스킬 모음에 있는 스킬. 초안(`.proposed`)은 빠진다. */
export async function listRoomSkills(studioHome: string): Promise<{ slug: string }[]> {
  const dir = path.join(studioHome, "skills");
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const skills: { slug: string }[] = [];
  for (const name of names) {
    if (!/^[a-zA-Z0-9._-]+$/.test(name) || name.endsWith(".proposed")) continue;
    try {
      await fs.access(path.join(dir, name, "SKILL.md"));
      skills.push({ slug: name });
    } catch {
      // 패키지가 아니다.
    }
  }
  skills.sort((a, b) => a.slug.localeCompare(b.slug));
  return skills;
}

export async function readRoomSkill(studioHome: string, slug: string): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 404; error: string }> {
  if (!/^[a-zA-Z0-9._-]+$/.test(slug) || slug.endsWith(".proposed")) {
    return { ok: false, status: 400, error: "스킬 이름을 알지 못한다." };
  }
  try {
    const text = await fs.readFile(path.join(studioHome, "skills", slug, "SKILL.md"), "utf8");
    return { ok: true, text };
  } catch {
    return { ok: false, status: 404, error: `스킬 ${slug} 가 없다.` };
  }
}

async function walkProjectFiles(dir: string, rel: string, out: string[]): Promise<void> {
  if (out.length >= 300) return;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= 300) return;
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await walkProjectFiles(path.join(dir, entry.name), next, out);
    else if (entry.isFile()) out.push(next);
  }
}

export function roomHostAvailability(): { speaker: RoomSpeaker; label: string; available: boolean }[] {
  return ROOM_SPEAKERS.map((speaker) => ({
    speaker,
    label: ROOM_SPEAKER_LABEL[speaker],
    available: resolveRoomBin(speaker) !== null,
  }));
}
