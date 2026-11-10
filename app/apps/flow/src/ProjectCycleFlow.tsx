import { Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, type NodeProps } from "@xyflow/react";
import type { ReactNode } from "react";
import "@xyflow/react/dist/style.css";
import { CANVAS_MIN_ZOOM, RefitOnChange } from "./RefitOnChange.js";
import type { StageState } from "./workspaceContract.js";

/**
 * Patchbay의 고리 — 설계 → 구현(LangGraph) → 테스트 → Review. 보완이 필요하면 설계로 돌아가고, 없으면 결과로 간다
 * (사용자 결정 2026-10-15 — 셋째 단계 이름을 테스트로, 보완 없음이면 결과).
 * 지식 그래프 · 문서 호출은 단계가 아니라 도구라 여기 넣지 않는다 (사용자 정리 2026-10-12).
 * 단계마다 고유 색을 쓰고 완료는 초록 점, 현재는 강조 테두리, 대기는 점선으로 구별한다.
 */
export type CycleStep = "design" | "build" | "test" | "review" | "result";
export type StepState = "done" | "now" | "next";
export interface SubStep { label: string; title?: string; state: StepState }

export const CYCLE_LABEL: Record<CycleStep, string> = { design: "설계", build: "구현", test: "테스트", review: "Review", result: "결과" };

/** 칸마다 들어오는 · 나가는 연결점. Review는 나가는 길이 둘(보완 없음 → 결과, 보완 필요 → 설계)이라 연결점에 이름을 붙인다. */
const LAYOUT: { id: CycleStep; x: number; y: number; targets: { id: string; pos: Position }[]; sources: { id: string; pos: Position }[] }[] = [
  { id: "design", x: 0, y: 0, targets: [{ id: "in", pos: Position.Bottom }], sources: [{ id: "out", pos: Position.Right }] },
  { id: "build", x: 240, y: 0, targets: [{ id: "in", pos: Position.Left }], sources: [{ id: "out", pos: Position.Right }] },
  { id: "test", x: 480, y: 0, targets: [{ id: "in", pos: Position.Left }], sources: [{ id: "out", pos: Position.Bottom }] },
  { id: "review", x: 240, y: 140, targets: [{ id: "in", pos: Position.Top }], sources: [{ id: "approve", pos: Position.Right }, { id: "reject", pos: Position.Left }] },
  { id: "result", x: 480, y: 140, targets: [{ id: "in", pos: Position.Left }], sources: [] },
];

function CycleNode({ data }: NodeProps) {
  const d = data as { label: ReactNode; targets: { id: string; pos: Position }[]; sources: { id: string; pos: Position }[] };
  return <>
    {d.targets.map((t) => <Handle key={t.id} id={t.id} type="target" position={t.pos} />)}
    {d.label}
    {d.sources.map((s) => <Handle key={s.id} id={s.id} type="source" position={s.pos} />)}
  </>;
}
const NODE_TYPES = { cycle: CycleNode };

/** 세 단계 중 처음으로 끝나지 않은 곳. 모두 지났으면 Review 차례다. 저장된 결정이 있으면 설계 또는 결과로 전이한다. */
export function cycleCurrent(stages: StageState[], review?: "revise" | "result" | null): CycleStep {
  if (review === "revise") return "design";
  if (review === "result") return "result";
  for (const id of ["design", "build", "test"] as const) {
    const stage = stages.find((row) => row.id === id);
    if (!stage || stage.tone !== "done") return id;
  }
  return "review";
}

/** 단계의 색 — 지금 단계 앞은 지남, 뒤는 남음. */
export function cycleState(step: CycleStep, current: CycleStep): StepState {
  const order: CycleStep[] = ["design", "build", "test", "review", "result"];
  const a = order.indexOf(step), b = order.indexOf(current);
  return a < b ? "done" : a === b ? "now" : "next";
}

/** 지난 세부 단계 · 처음 남은 하나는 「지금」(지금 단계일 때만) · 나머지는 남음. */
export function markSteps(items: { label: string; title?: string; done: boolean }[], active: boolean): SubStep[] {
  let marked = false;
  return items.map((item): SubStep => {
    if (item.done) return { label: item.label, title: item.title, state: "done" };
    if (active && !marked) { marked = true; return { label: item.label, title: item.title, state: "now" }; }
    return { label: item.label, title: item.title, state: "next" };
  });
}

/** 고리의 선 — 설계 → 구현 → 테스트 → Review, Review에서 보완 없음 → 결과 · 보완 필요 → 설계. */
export function cycleEdges(current: CycleStep, review?: "revise" | "result" | null) {
  const arrow = { type: MarkerType.ArrowClosed, width: 14, height: 14 };
  const edge = (id: string, source: CycleStep, target: CycleStep, label: string, back: boolean, sourceHandle = "out") => ({
    id, source, target, sourceHandle, targetHandle: "in", label,
    markerEnd: { ...arrow, color: target === current && !back ? `var(--stage-${target})` : "var(--graph-line)" },
    // 지금 단계로 들어가는 앞길만 흐르게 — 어디로 가는 중인지 눈에 띈다. 보완 결정 전에는 뒤 선을 흐르게 하지 않아
    // 첫 바퀴의 설계에서도 Review → 설계가 흐르는 것처럼 보이지 않게 한다 (사용자 요청 2026-10-18).
    animated: target === current && (!back || review === "revise"),
    className: `cycle-edge to-${target}${back ? " is-back" : ""}${target === current && (!back || review === "revise") ? " is-live" : ""}`,
    ...(back ? { type: "smoothstep" } : {}),
  });
  return [
    edge("e1", "design", "build", "구체화", false),
    edge("e2", "build", "test", "실행", false),
    edge("e3", "test", "review", "결과 확인", false),
    edge("e4", "review", "design", "보완 필요", true, "reject"),
    edge("e5", "review", "result", "보완 없음", false, "approve"),
  ];
}

export function ProjectCycleFlow({ stages, review, steps, selected, onSelect }: {
  stages: StageState[];
  review?: "revise" | "result" | null;
  steps: Record<CycleStep, SubStep[]>;
  selected: CycleStep;
  onSelect: (step: CycleStep) => void;
}) {
  const current = cycleCurrent(stages, review);
  const nodes = LAYOUT.map((place) => {
    const state = cycleState(place.id, current);
    const stage = place.id === "review" || place.id === "result" ? undefined : stages.find((row) => row.id === place.id);
    const list = steps[place.id];
    const doneCount = list.filter((s) => s.state === "done").length;
    const status = place.id === "review" ? (review === "revise" ? "보완 결정 · 설계로" : review === "result" ? "보완 없음 결정" : state === "now" ? "보완 여부를 결정한다" : "테스트 뒤에 한다")
      : place.id === "result" ? (review === "result" ? "배포·공개 상태 확인" : "Review에서 보완 없음이면")
      : stage?.status ?? "기록 없음";
    return {
      id: place.id,
      type: "cycle",
      position: { x: place.x, y: place.y },
      data: {
        targets: place.targets,
        sources: place.sources,
        label: (
          <span className="cycle-block">
            <span className="cycle-name"><i className={`cycle-dot is-${state}`} aria-hidden="true" />{CYCLE_LABEL[place.id]}</span>
            <span className="cycle-status">{status}</span>
            <span className="cycle-meter" aria-label={`세부 단계 ${doneCount}/${list.length}`}>
              <span>{list.map((s, i) => <i key={i} className={`is-${s.state}`} />)}</span>
              <b>{doneCount}/{list.length}</b>
            </span>
          </span>
        ),
      },
      className: `cycle-node is-${place.id} is-${state}${place.id === selected ? " is-selected" : ""}`,
    };
  });
  const edges = cycleEdges(current, review);
  return (
    <div className="cycle-canvas" aria-label="프로젝트 Workflow">
      <ReactFlowProvider>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.03, maxZoom: 1.15 }}
          minZoom={CANVAS_MIN_ZOOM}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={false}
          zoomOnPinch={false}
          panOnDrag={false}
          panOnScroll={false}
          preventScrolling={false}
          onNodeClick={(_, node) => onSelect(node.id as CycleStep)}
          proOptions={{ hideAttribution: true }}
        >
          <RefitOnChange signature={`${current}:${stages.map((s) => s.tone).join(",")}`} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}

/** 고른 단계의 세부 단계 — 점과 선으로 이은 진행선. */
export function CycleSteps({ step, steps, action, onAction }: { step: CycleStep; steps: SubStep[]; action: string; onAction: () => void }) {
  const doneCount = steps.filter((s) => s.state === "done").length;
  return (
    <div className={`cycle-steps is-${step}`} key={step}>
      <div className="cycle-steps-head">
        <span><b>{CYCLE_LABEL[step]}</b> 세부 단계 {doneCount}/{steps.length}</span>
        <button type="button" className="flow-btn" onClick={onAction}>{action}</button>
      </div>
      {steps.length ? (
        <ol className="cycle-track">
          {steps.map((s, i) => (
            <li key={`${i}:${s.label}`} className={`is-${s.state}`} title={s.title ?? s.label} style={{ animationDelay: `${i * 40}ms` }}>
              <i aria-hidden="true">{s.state === "done" ? "✓" : ""}</i>
              <span>{s.label}</span>
              {s.state === "now" ? <small>지금</small> : null}
            </li>
          ))}
        </ol>
      ) : <p className="main-empty">세부 단계 기록이 없다</p>}
      <p className="cycle-legend"><span className="is-done">지남</span><span className="is-now">지금</span><span className="is-next">남음</span></p>
    </div>
  );
}
