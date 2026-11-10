import { resolveStudioHome, setProjectLangGraphPort } from "@patchbay/core";
import { printError, printResult } from "../output.js";

/** `patchbay project port <alias> <port> [--json]` — 그 프로젝트의 `langgraph dev` 포트를 적는다. */
export async function runProjectPort(
  alias: string,
  rawPort: string,
  options: { json?: boolean },
  studioHome: string = resolveStudioHome(),
): Promise<number> {
  const json = Boolean(options.json);
  const port = Number(rawPort);
  try {
    await setProjectLangGraphPort(studioHome, alias, port);
  } catch (error) {
    printError(json, `project port: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  printResult(json, { ok: true, alias, port }, [`${alias}: langgraph dev --port ${port}`]);
  return 0;
}
