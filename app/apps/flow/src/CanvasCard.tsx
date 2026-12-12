import { memo, useEffect, useState } from "react";
import { Handle, NodeResizer, Position, type NodeProps, type Node } from "@xyflow/react";
import { canvasColor, mediaUrl, type CanvasItem } from "./canvasDocument.js";
import { ChatText } from "./ChatText.js";
import { youtubeEmbedUrl } from "./canvasEmbeds.js";

export type CanvasNodeData = {
  item: CanvasItem; project: string; sourceRevision: number;
  edit: (id: string) => void;
  resize: (id: string, box: { x: number; y: number; width: number; height: number }) => void;
};
export type CanvasNode = Node<CanvasNodeData>;
export const CanvasCard = memo(function CanvasCard({ data, selected }: NodeProps<CanvasNode>) {
  const { item, project } = data;
  const youtube = item.kind === "link" ? youtubeEmbedUrl(item.ref) : null;
  return <div className={`canvas-card is-${item.kind}`} style={{ borderColor: canvasColor(item.color), ...(item.kind === "group" ? { backgroundColor: `${canvasColor(item.color)}12` } : {}) }}>
    <NodeResizer minWidth={youtube ? 320 : 100} minHeight={youtube ? 300 : 70} isVisible={selected} color={canvasColor(item.color)} onResizeEnd={(_event, box) => data.resize(item.id, box)} />
    {([Position.Top, Position.Right, Position.Bottom, Position.Left] as const).map(position => <Handle key={position} id={position} type="source" position={position} />)}
    <header className={`canvas-card-head${item.kind === "group" ? " canvas-group-drag" : ""}`}><span>{item.kind === "text" ? "메모" : item.kind === "file" ? "파일" : item.kind === "link" ? "웹" : item.kind === "group" ? "그룹" : "항목"}</span><strong>{item.title || "제목 없음"}</strong><button type="button" className="nodrag" aria-label={`${item.title} 편집`} onClick={() => data.edit(item.id)}>편집</button></header>
    {item.kind === "group" ? <>{["left", "right", "bottom"].map(side => <div key={side} className={`canvas-group-drag canvas-group-border is-${side}`} aria-label={`그룹 ${side === "left" ? "왼쪽" : side === "right" ? "오른쪽" : "아래"} 테두리 이동`} />)}</> : null}
    {item.kind === "text" ? <div className="canvas-card-content nodrag nowheel"><ChatText text={item.text || "두 번 눌러 메모를 작성하세요."} project={project} bold /></div> : null}
    {item.kind === "file" ? <CanvasFile key={data.sourceRevision} item={item} project={project} /> : null}
    {item.kind === "link" ? <div className={`canvas-card-content nodrag nowheel canvas-web${youtube ? " is-youtube" : ""}`}>
      {youtube ? <><iframe className="canvas-youtube-player" src={youtube} title={`YouTube · ${item.title}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /><a href={item.ref} target="_blank" rel="noopener noreferrer">YouTube에서 열기 ↗</a></> : /^https?:\/\//i.test(item.ref) ? <><a href={item.ref} target="_blank" rel="noopener noreferrer">{item.ref} ↗</a><details><summary>페이지 미리보기</summary><iframe src={item.ref} title={item.title} sandbox="allow-scripts allow-forms allow-popups" loading="lazy" referrerPolicy="no-referrer" /><small>페이지가 비어 있으면 위 링크로 여세요. 사이트에서 미리보기를 제한할 수 있습니다.</small></details></> : <p>http 또는 https 주소를 입력하세요.</p>}
    </div> : null}
    {item.kind === "group" && item.background ? <div className="canvas-group-background" role="img" aria-label="그룹 배경" style={{ backgroundImage: `url("${mediaUrl(project, item.background)}")`, backgroundSize: item.backgroundStyle === "ratio" ? "contain" : item.backgroundStyle === "repeat" ? "auto" : "cover", backgroundRepeat: item.backgroundStyle === "repeat" ? "repeat" : "no-repeat", backgroundPosition: "center" }} /> : null}
    {!["text", "file", "link", "group"].includes(item.kind) ? <div className="canvas-card-content"><code>{item.ref}</code><p>두 번 눌러 원본을 엽니다.</p></div> : null}
  </div>;
});

function CanvasFile({ item, project }: { item: CanvasItem; project: string }) {
  const url = mediaUrl(project, item.ref), ext = item.ref.split(".").pop()?.toLowerCase();
  const [text, setText] = useState(""), [error, setError] = useState("");
  const image = /^(png|jpe?g|gif|webp|avif|svg)$/.test(ext ?? ""), video = /^(mp4|webm)$/.test(ext ?? ""), audio = /^(mp3|ogg|wav)$/.test(ext ?? ""), document = /^(md|txt|json|yaml|yml|ts|tsx|js|py|css|html|csv)$/.test(ext ?? "");
  useEffect(() => {
    setText(""); setError("");
    const abort = new AbortController();
    if (document) void fetch(item.ref.startsWith("attachment:") ? url : `/api/source?alias=${encodeURIComponent(project)}&path=${encodeURIComponent(item.ref)}`, { signal: abort.signal }).then(async res => {
      if (item.ref.startsWith("attachment:")) { if (!res.ok) throw new Error("첨부 문서를 찾을 수 없습니다."); setText(await res.text()); return; }
      const body = await res.json() as { content?: string; error?: string };
      if (!res.ok) throw new Error(body.error ?? "파일을 열지 못했습니다.");
      setText(body.content ?? "");
    }).catch(err => { if (!abort.signal.aborted) setError(String(err.message ?? err)); });
    return () => abort.abort();
  }, [project, item.ref, document]);
  return <div className="canvas-card-content nodrag nowheel canvas-file">
    {item.subpath ? <small>부분 참조 {item.subpath} · 전체 파일을 표시합니다.</small> : null}
    {error ? <p className="canvas-file-error">{error}</p> : null}
    {image ? <img src={url} alt={item.title} draggable={false} onError={() => setError("이미지를 찾거나 열 수 없습니다. 파일 경로를 확인하세요.")} /> : null}
    {video ? <video src={url} controls preload="metadata" onError={() => setError("동영상을 찾거나 재생할 수 없습니다.")} /> : null}
    {audio ? <audio src={url} controls preload="metadata" onError={() => setError("오디오를 찾거나 재생할 수 없습니다.")} /> : null}
    {ext === "pdf" ? <><object data={url} type="application/pdf" aria-label={item.title}><p>PDF 미리보기를 사용할 수 없습니다.</p></object><a href={url} target="_blank" rel="noopener noreferrer">PDF 열기 ↗</a></> : null}
    {document && !error ? <ChatText text={text || "불러오는 중…"} project={project} bold /> : null}
    {!image && !video && !audio && !document && ext !== "pdf" ? <p>{item.ref}</p> : null}
    <a className="canvas-file-open" href={url} target="_blank" rel="noopener noreferrer">원본 열기 ↗</a>
  </div>;
}
