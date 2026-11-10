import { useEffect, useState } from "react";
import type { ReleaseTarget } from "@patchbay/core";
import type { ReviewDecisionInput, ReviewView } from "./reviewContract.js";

const STATUS: Record<ReleaseTarget["status"], string> = { planned: "예정", ready: "실행 준비", running: "실행 중", succeeded: "완료", failed: "실패" };
const KIND: Record<ReleaseTarget["kind"], string> = { docker: "Docker", github: "GitHub", site: "사이트", other: "기타" };
type ReleaseDraft = Omit<ReleaseTarget, "url"> & { key: string; url: string };
let releaseDraftSequence = 0;
const newReleaseDraft = (): ReleaseDraft => ({ key: `release-${releaseDraftSequence++}`, kind: "github", target: "", status: "planned", url: "" });

export function releaseTargetsFromDrafts(drafts: readonly ReleaseDraft[]): ReleaseTarget[] {
  return drafts.map(({ key: _key, target, url, ...row }) => ({ ...row, target: target.trim(), ...(url.trim() ? { url: url.trim() } : {}) }));
}

export function ReviewDecisionPanel({ project, readOnly, onClose, onSaved }: { project: string; readOnly: boolean; onClose: () => void; onSaved: (next: "design" | "result") => void }) {
  const [view, setView] = useState<ReviewView | null>(null);
  const [outcome, setOutcome] = useState<"revise" | "result">("revise");
  const [reason, setReason] = useState("");
  const [experience, setExperience] = useState("");
  const [improvements, setImprovements] = useState("");
  const [releases, setReleases] = useState<ReleaseDraft[]>(() => [newReleaseDraft()]);
  const [releaseStatuses, setReleaseStatuses] = useState<Record<number, ReleaseTarget["status"]>>({});
  const [statusBusy, setStatusBusy] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/review?alias=${encodeURIComponent(project)}`).then(async response => {
      const body = await response.json() as ReviewView & { error?: string };
      if (!response.ok || body.error) throw new Error(body.error ?? "Review를 불러오지 못했습니다.");
      if (!cancelled) {
        setView(body);
        setReleaseStatuses(Object.fromEntries((body.current?.releases ?? []).map((row, index) => [index, row.status])));
      }
    }).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { cancelled = true; };
  }, [project]);

  async function save() {
    if (view?.status !== "ok" || !view.irVersion) return;
    const input: ReviewDecisionInput = {
      alias: project, irVersion: view.irVersion, outcome, reason: reason.trim(), experience: experience.trim(),
      ...(outcome === "revise" ? { improvements: improvements.split("\n").map(row => row.trim()).filter(Boolean) } : {
        releases: releaseTargetsFromDrafts(releases),
      }),
    };
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/review/decision", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
      const body = await response.json() as { next?: "design" | "result"; error?: string };
      if (!response.ok || body.error || !body.next) throw new Error(body.error ?? "결정을 기록하지 못했습니다.");
      onSaved(body.next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  function changeRelease(key: string, change: Partial<ReleaseDraft>) {
    setReleases(rows => rows.map(row => row.key === key ? { ...row, ...change } : row));
  }

  async function saveReleaseStatus(decisionId: string, releaseIndex: number) {
    const status = releaseStatuses[releaseIndex];
    if (!status) return;
    setStatusBusy(releaseIndex); setError(null);
    try {
      const response = await fetch("/api/review/release-status", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ alias: project, decisionId, releaseIndex, status }) });
      const body = await response.json() as { decision?: NonNullable<ReviewView["current"]>; error?: string };
      if (!response.ok || body.error || !body.decision) throw new Error(body.error ?? "실행 상태를 바꾸지 못했습니다.");
      setView(before => before ? { ...before, current: body.decision! } : before);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setStatusBusy(null); }
  }

  const current = view?.current;
  return <div className="main-repo review-decision" role="dialog" aria-modal="true" aria-label="Review 결정">
    <header><h3>Review 결정{view?.irVersion ? <small> · v{view.irVersion}</small> : null}</h3><button type="button" className="flow-btn" onClick={onClose}>닫기</button></header>
    <p className="eval-review-lead">테스트 결과와 실제 사용 경험을 함께 보고, 이번 판을 보완할지 결과로 보낼지 정합니다.</p>
    {error ? <p className="flow-error">{error}</p> : null}
    {!view && !error ? <p role="status">Review를 불러오는 중</p> : null}
    {view?.status === "no-design" ? <p className="main-empty">승인된 설계가 없습니다.</p> : null}
    {view?.status === "ok" ? <>
      <section className="review-evidence"><h4>판단 근거</h4>
        <div className="review-score">{view.evaluation ? <><b>평가</b><span>통과 {view.evaluation.score.passed}</span><span>실패 {view.evaluation.score.failed}</span><span>건너뜀 {view.evaluation.score.skipped}</span><small>{view.evaluation.how || "방법 기록 없음"}</small></> : <span>기록된 평가 결과 없음</span>}</div>
        {view.experience.length ? <ul>{view.experience.map(row => <li key={row.evalId}><b>{row.evalId}</b><span>{row.observed}</span></li>)}</ul> : <p className="main-empty">평가 근거에 남긴 사용 경험이 없습니다.</p>}
      </section>
      {current ? <section className={`review-current is-${current.outcome}`}><h4>현재 결정</h4><p>{current.outcome === "revise" ? "보완 후 설계로" : "보완 없음 · 결과로"} — {current.reason}</p>
        {current.experience ? <p>사용 경험 — {current.experience}</p> : null}
        {current.improvements.length ? <ul>{current.improvements.map(row => <li key={row}>{row}</li>)}</ul> : null}
        {current.releases.map((row, index) => <div className="review-release" key={`${index}:${row.kind}:${row.target}`}><b>{KIND[row.kind]}</b><span>{row.target}</span>{!readOnly && current.outcome === "result" ? <><select aria-label={`${row.target} 실행 상태`} value={releaseStatuses[index] ?? row.status} onChange={event => setReleaseStatuses(values => ({ ...values, [index]: event.target.value as ReleaseTarget["status"] }))}>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><button type="button" className="flow-btn" disabled={statusBusy !== null || (releaseStatuses[index] ?? row.status) === row.status} onClick={() => void saveReleaseStatus(current.id, index)}>{statusBusy === index ? "저장 중" : "상태 저장"}</button></> : <i className={`is-${row.status}`}>{STATUS[row.status]}</i>}{row.url ? <a href={row.url} target="_blank" rel="noreferrer">열기</a> : null}</div>)}
        <p className="review-next">다음 행동 · {current.outcome === "revise" ? "설계에서 보완 요구를 구체화하고 채택합니다." : "대상별 실행 상태를 확인하고 배포·공개를 진행합니다."}</p>
      </section> : null}
      {!readOnly ? <section className="review-form"><h4>{current ? "결정 다시 기록" : "이번 판 결정"}</h4>
        <div className="review-choice"><button type="button" aria-pressed={outcome === "revise"} onClick={() => setOutcome("revise")}>보완 필요 · 설계로</button><button type="button" aria-pressed={outcome === "result"} onClick={() => setOutcome("result")}>보완 없음 · 결과로</button></div>
        <label>결정 이유<textarea value={reason} onChange={event => setReason(event.target.value)} placeholder="테스트 결과와 사용 경험을 근거로 적습니다." /></label>
        <label>사용 경험<textarea value={experience} onChange={event => setExperience(event.target.value)} placeholder="써 보며 불편했거나 확인한 점" /></label>
        {outcome === "revise" ? <label>보완 요구 · 한 줄에 하나<textarea value={improvements} onChange={event => setImprovements(event.target.value)} placeholder={"추가할 요구\n수정할 요구\n개선할 요구"} /></label> : <div className="review-release-list">
          {releases.map((row, index) => <div className="review-release-form" key={row.key}>
            <label>대상 종류<select value={row.kind} onChange={event => changeRelease(row.key, { kind: event.target.value as ReleaseTarget["kind"] })}>{Object.entries(KIND).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>배포·공개 대상<input value={row.target} onChange={event => changeRelease(row.key, { target: event.target.value })} placeholder="예: org/repo 또는 서비스 이름" /></label>
            <label>실행 상태<select value={row.status} onChange={event => changeRelease(row.key, { status: event.target.value as ReleaseTarget["status"] })}>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>주소 (선택)<input value={row.url} onChange={event => changeRelease(row.key, { url: event.target.value })} placeholder="https://…" /></label>
            <button type="button" className="flow-btn" disabled={releases.length === 1} onClick={() => setReleases(rows => rows.filter(item => item.key !== row.key))}>대상 {index + 1} 빼기</button>
          </div>)}
          <button type="button" className="flow-btn review-release-add" onClick={() => setReleases(rows => [...rows, newReleaseDraft()])}>대상 추가</button>
        </div>}
        <button type="button" className="flow-btn primary" disabled={busy || !reason.trim() || (outcome === "revise" ? !improvements.trim() : releases.some(row => !row.target.trim()))} onClick={() => void save()}>{busy ? "기록 중" : "결정 기록 · 다음 단계로"}</button>
      </section> : null}
    </> : null}
  </div>;
}
