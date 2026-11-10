# Patchbay 현재 검색·지식 경로

조사 범위는 저장소 `/Users/han/Documents/Claude/Projects/Patchbay`의 문서와 `app/` 코드다. 구현 전략은 적지 않는다. 아래 「제약」은 이후 전략이 어기면 안 되는 사실이다.

## Patchbay는 무엇이고, 아키텍처가 막는 것은 무엇인가

### Takeaway

Patchbay는 로컬 작업 공간에서 프로젝트 설계·구현·테스트·지식·문서를 파일로 결정하고, 콘솔·CLI·MCP·커널의 네 표면으로 같은 코어를 보는 제품이다. 아키텍처는 다섯 번째 탭, 자작 워크플로 엔진, 커널의 모델 호출, P9를 하지 않는다고 적는다. 벡터 인덱스는 그 한 줄 밖에, 문서 호출의 재현율이 실측으로 실패하기 전까지 유보라고 적혀 있다.

### Cited Findings

- 아키텍처 JSON의 한 줄은 「localhost 스튜디오. 조작은 호스트, 화면은 작업 공간 세 칸(왼쪽 기능 · 가운데 프로젝트 · 오른쪽 대화 자리), 결정은 파일.」이다. 커널은 「@patchbay/core. 스캔·Atlas·overlay 읽기. 모델 호출 없음.」 실행은 「LangGraph HTTP 사이드카」, 검색은 「Neo4j Bolt 사이드카」, 진실은 「~/.patchbay + 등록 레포. 다섯 번째 탭 없음. P9 안 함.」 — [workspace/records/patchbay/planning/아키텍처.json](workspace/records/patchbay/planning/아키텍처.json) `structure` 노드
- 같은 파일의 호스트 노드는 구성을 「Cursor, Claude Code, 터미널」, 역할을 「대화와 파일 편집. 모델 호출은 여기만」으로 둔다. — [아키텍처.json](workspace/records/patchbay/planning/아키텍처.json) `hosts`
- 표면은 CLI(`@patchbay/cli`), MCP, 콘솔이다. 사람용 표는 「표면 | CLI, MCP, 콘솔 :4317」, 「커널 | `@patchbay/core`」, 「사이드카 | LangGraph HTTP, Neo4j Bolt」이다. — [workspace/records/patchbay/planning/아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「층」 표
- 항상 적용 규칙의 하지 않음은 한 줄이다. 「하지 않음: 다섯 번째 탭, 자작 워크플로 엔진, 커널의 모델 호출, P9.」 소스 오브 트루스는 `workspace/records/patchbay/planning/아키텍처.json`이다. — [workspace/projects/patchbay/rules/architecture-map.md](workspace/projects/patchbay/rules/architecture-map.md)
- 사람용 아키텍처 문서의 하지 않음은 더 길다. 「하지 않음: 다섯 번째 탭, 자작 워크플로 엔진, 커널의 모델 호출, LangFlow, 벡터 인덱스(§5 유보 조건 전까지), IR↔코드 왕복 동기화, 트레이스를 Neo4j에, MCP의 확정 overlay 쓰기, P9.」 — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md)
- 다섯 번째 탭의 뜻은 기획서에 있다. 「탭은 보는 면이고 단계는 작업의 축이다. 1:1로 맞추지 않는다 — 다섯 번째 탭은 만들지 않는다.」 배치도 탭은 단계에 속하지 않는다. — [workspace/records/patchbay/planning/Patchbay_기획_20261015a.md](workspace/records/patchbay/planning/Patchbay_기획_20261015a.md) 「단계와 탭은 다른 축이다」
- 옛 보는 면 이름은 「프로젝트·흐름·지식·배치도」다. 2026-10-05 셸은 왼쪽 64px 레일이다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「탭」 행
- 지금 콘솔이 기억하는 작업 화면 이름은 코드에 있다. `design` 설계, `build` 구현, `test` 테스트, `graph` 지식 그래프, `docs` RAG, `architecture` 아키텍처, `files` 폴더 · 문서, `log` Log, `plan` 기획 문서, `board` 배치도. 그 밖에 `dashboard`, `home`. — [app/apps/flow/src/workspaceNavigation.ts](app/apps/flow/src/workspaceNavigation.ts) `WORK_PLACES`
- 자작 워크플로 엔진의 뜻은 원칙 3이다. 「IR → 코드는 1회성 스캐폴드고, 그 후 소유권은 생성된 코드에 넘어간다. 왕복 동기화를 시도하는 순간 자작 워크플로 엔진이 된다.」 원칙 9는 「Patchbay는 실행 엔진이 아니다. 그래프 invoke는 LangGraph다. 관계 질의 실행은 Neo4j다.」 하지 않는 목록에 「자작 워크플로 엔진, n8n식 스케줄러, Patchbay 내부 그래프 DSL」과 「커널의 직접 모델 호출」이 있다. — [Patchbay_기획_20261015a.md](workspace/records/patchbay/planning/Patchbay_기획_20261015a.md) §3, §6
- 커널은 결정적이어야 한다. 「스캔·집계·파일 I/O는 LLM 없이 재현 가능하다.」 파일이 소스 오브 트루스이고 Neo4j는 다시 채울 수 있는 인덱스다. CLI, MCP, React는 같은 Core 타입을 본다. — 같은 기획서 §3 원칙 5, 7, 8
- 벡터 유보의 문장. 「벡터는 유보. 재현율이 실측으로 실패할 때만.」 문서 호출 방식은 「앵커(경로·이름·항목 주소) → 관계 1~2홉 → 이웃 안 순위 → L4 제외 → 근거 경로」. — [아키텍처.json](workspace/records/patchbay/planning/아키텍처.json) `s4-docs`
- 기획서 §5. 「지식 탭은 임베딩 없이 계속 동작한다.」 「벡터는 유보. … 재현율이 실측으로 실패할 때만 넣는다.」 「임베딩 없는 그래프 확장 조회는 한다. 벡터 인덱스와 자작 리랭커는 하지 않는다.」 §6도 「벡터 인덱스 · 자작 리랭커 — §5의 유보 조건 전까지」. — [Patchbay_기획_20261015a.md](workspace/records/patchbay/planning/Patchbay_기획_20261015a.md) §5, §6
- P9라는 글자는 아키텍처 한 줄과 하지 않음 목록에 있으나, 그 두 파일은 P9의 작업 내용을 풀지 않는다. — [architecture-map.md](workspace/projects/patchbay/rules/architecture-map.md), [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md), [아키텍처.json](workspace/records/patchbay/planning/아키텍처.json)
- 2026-09-19 인수 기록은 P9를 「단절·빈 스튜디오·왕복」으로 부르고, 구현계획 20260917a를 가리킨다. 「요청하기 전에는 P9를 혼자 시작하지 않는다.」 — [archive/docs/progress/Patchbay_인수_20260919a.md](archive/docs/progress/Patchbay_인수_20260919a.md)
- 구현계획의 P9 마감 목표는 「실패 면과 한 바퀴 왕복」이다. 작업은 「Neo4j/LangGraph 다운, 빈 스튜디오, 미등록 alias」, 「E2E: 콘솔+CLI+MCP」, 「완료 조건 체크리스트」. 체크리스트 1번은 「`patchbay flow`가 왼쪽 바 + 4탭 콘솔을 연다.」 — [archive/docs/implementation-plan/Patchbay_구현계획_20260917a.md](archive/docs/implementation-plan/Patchbay_구현계획_20260917a.md) 「P9 마감」
- 더 이른 명세(20260912~20260913)의 그림은 `P9[Phase 9 온보딩 스킬 3종]`이다. 위 인수 기록과 작업 내용이 다르다. — [archive/docs/product-spec/Patchbay_명세_20260913a.md](archive/docs/product-spec/Patchbay_명세_20260913a.md)
- 지금 용어집은 Phase 1~9를 설계 칸 1.0~1.8로 정의한다. 제품 단계 P9와 번호가 겹치지만 대상이 다르다. — [workspace/projects/patchbay/rules/terms.md](workspace/projects/patchbay/rules/terms.md), 원본은 [workspace/records/patchbay/용어.md](workspace/records/patchbay/용어.md)
- CLI 주석은 또 다른 Phase 9를 말한다. 이 단계에는 프롬프트가 없고 `readline`을 부르지 않는다고 적는다. — [app/packages/cli/src/index.ts](app/packages/cli/src/index.ts)
- 사람용 아키텍처.md 113행은 기계 원본을 `knowledge/patchbay/planning/아키텍처.json`이라고 적는다. 규칙과 저장 구조는 원본을 `workspace/records/patchbay/planning/아키텍처.json`으로 둔다. 이번 조사에서 `knowledge/patchbay/planning/` 아래 아키텍처 JSON 파일은 열리지 않았다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md), [architecture-map.md](workspace/projects/patchbay/rules/architecture-map.md), [knowledge/patchbay/planning/저장구조.md](knowledge/patchbay/planning/저장구조.md) §4

### Inferences

- 지금 콘솔의 작업 화면은 이미 네 개를 넘는다. 「다섯 번째 탭」 금지는 단계마다 탭을 하나 더 만드는 일을 막는 문장으로 남아 있고, 레일 안의 `docs`(화면 이름 RAG)는 그 문장 이후에 기존 콘솔 안에 들어 있다.
- 모델이 답을 만드는 일은 호스트(콘솔 `apps/flow`의 러너, Cursor, Claude Code, 터미널)에 있고, `@patchbay/core`가 모델을 호출하는 설계는 문서가 거부한다.
- P9를 하나의 현재 기능으로 단정하면 문서가 서로 다른 것을 가리킨다. 아키텍처가 금지하는 대상으로 확인되는 공통 사실은 「P9라고 적힌 마감 작업을 하지 않음」까지다.

### Gaps

- 아키텍처 원본 두 경로 중 `knowledge/patchbay/planning/아키텍처.json`은 이번 조사에서 파일로 확인하지 못했다. 사람용 md의 그 한 줄이 낡은 포인터인지, 비공개 복사본이 다른 이름인지는 저장구조 §4(비공개 JSON이 원본)와 충돌한 채로 남는다.
- P9의 현행 정의는 아키텍처 파일 안에 없다. 2026-09-19 인수·구현계획(단절·빈 스튜디오·왕복)과 2026-09-12~13 명세(온보딩 스킬 3종)가 다르다. 용어집의 Phase 1~9는 설계 칸이다.

## 사람과 에이전트는 오늘 프로젝트 파일에서 정보를 어떻게 꺼내는가

### Takeaway

벡터 저장소는 없다. Lance, Chroma, Qdrant, SQLite 벡터, 임베딩 호출을 `app/` 의존·검색 코드에서 찾지 못했다. 가장 가까운 것은 두 갈래다. 설계 그래프 이웃 안에서의 단어 포함 순위(`retrieveDocuments`)와, 고른 원문을 질의 순간에 메모리에서 자르는 어휘 BM25(`searchRag`, `channel: "lexical"`). 그 밖에 규칙 본문을 프롬프트에 넣고, MCP `get_rules`로 읽고, 구조 요약 간단본/상세본을 읽고, 홈이 문서 폴더를 글자 포함으로 거른다.

### Cited Findings

- `retrieve.ts` 머리말. 「No embeddings. 기획서 §5: a vector index goes in only when 4.3's recall measurably fails.」 함수 `retrieveDocuments`는 앵커를 찾고, 관계로 1~2홉을 펼치고, 그 이웃 안에서만 순위를 매기고, 민감도로 거르고, 근거 경로를 돌려준다. 기본 비밀 등급은 L4. — [app/packages/core/src/knowledge/retrieve.ts](app/packages/core/src/knowledge/retrieve.ts)
- 순위 입력은 `splitTerms`(한글은 어간으로 쪼개지 않고 2글자 이상 토큰, 포함은 양방향)와 `countMatches`다. 맞는 말이 없으면 후보를 다 돌려주고 고르지 않는다(`resolveAnchor`가 모호하면 후보 경로). L4 앵커는 조회하지 않는다. 비밀 등급은 결과에서 빼는 것이 아니라 경로로도 밟지 않는다고 아키텍처가 적는다. — [retrieve.ts](app/packages/core/src/knowledge/retrieve.ts), [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「문서 호출」「비밀 등급 걷기」
- 이 조회가 읽는 원본은 `readKnowledgeReplica`다. `inferred.json`, `overlay.yaml`의 `ir`, 그리고 `overlay.ir`이 있을 때 `readTestRuns`로 만든 실행 행. 주석은 Neo4j가 꺼져 있어도 이 스냅샷으로 답한다고 적는다. — [app/packages/core/src/knowledge/store.ts](app/packages/core/src/knowledge/store.ts)
- 스캔 그래프도 「No embeddings.」 — [app/packages/core/src/knowledge/scanGraph.ts](app/packages/core/src/knowledge/scanGraph.ts)
- MCP `find_documents`는 `readKnowledgeReplica` 다음 `retrieveDocuments`를 부른다. 인자는 `alias`, `anchor`, `input`, `hops`(1 또는 2). 설명은 앵커의 1~2홉 문서 의존, 이웃 안 순위, 근거 경로, L4는 경로에 나타나지 않음, Neo4j 없이 동작. — [app/packages/mcp/src/tools/findDocuments.ts](app/packages/mcp/src/tools/findDocuments.ts)
- CLI는 같은 조회를 `patchbay knowledge docs --project --anchor [--input] [--hops]`로 연다. `patchbay knowledge audit`는 복제본을 센다. — [app/packages/cli/src/index.ts](app/packages/cli/src/index.ts), [app/packages/cli/src/commands/knowledgeDocs.ts](app/packages/cli/src/commands/knowledgeDocs.ts)
- 본문 RAG는 별도다. `searchRag` 주석: 「A bounded on-demand lexical index: no disk cache or second copy of the source catalogue.」 점수는 BM25 꼴(idf, tf, 길이 정규화, 질의 문자열이 본문에 있으면 +3)이고 히트 `channel`은 `"lexical"`뿐이다. 질문 2,000자, 자료 최대 10개, 발췌 최대 8개·합계 6,000자, 창은 1,000자 간격·최대 1,200자. 한글은 NFC 뒤 2-gram, 영문·식별자는 토큰. — [app/packages/core/src/knowledge/rag.ts](app/packages/core/src/knowledge/rag.ts) `ragTerms`, `searchRag`
- 저장 구조는 이 검색이 `.index/`를 만들지 않는다고 확정한다. 「본문 단어 검색은 허용 자료를 질의 시 확인해 메모리에서 구성하고 디스크 질의 캐시나 `.index/` 파생 색인을 만들지 않는다.」 — [저장구조.md](knowledge/patchbay/planning/저장구조.md) 「2026-10-17 · RAG 본문 검색과 출처 답변」
- RAG가 읽는 파일은 프로젝트 작업 공간 `knowledge/semantic.json`이다. `loadRagSources` / `searchRag`는 `readSemanticState`의 source 중 `usage.retrieval`이 참인 것만 연다. 원문은 `readSemanticSource`다. `.md`/`.txt`만, 프로젝트 안 상대 경로, `..` 거부, `classifyPath`가 비밀이면 403, 256KB 초과 거부. 기본 usage는 `sourceUsage`가 `{ retrieval: false, graph: true }`. `remoteTransfer` 기본은 false. — [rag.ts](app/packages/core/src/knowledge/rag.ts), [app/packages/core/src/knowledge/semantic.ts](app/packages/core/src/knowledge/semantic.ts) `readSemanticSource`, `sourceUsage`, `importSemanticCandidates`
- 인용 검증 `validateRagAnswer`는 모델 출력 JSON의 `quote`가 발췌 원문의 부분 문자열인지 본다. 흐린 인용 복구는 없다. `recordRagDelivery`는 `knowledge/rag-deliveries.jsonl`에 시각·requestId·model·status·revision·sourceId/versionId/hash만 붙인다. 주석: 「no question, excerpt, answer or process output.」 — [rag.ts](app/packages/core/src/knowledge/rag.ts)
- 답을 만드는 호출은 커널이 아니다. `registerRagRoutes`가 `/api/rag/sources`, `/api/rag/models`, POST `/api/rag/{source,usage,search,answer,citation,stop}`를 연다. 생성 후보는 Claude Code와 local만 `available: true`. Codex는 「도구 없는 RAG 실행 계약을 아직 지원하지 않습니다.」 `isEmbeddingModel`(모델 이름에 embed)은 거절한다. — [app/apps/flow/src/ragHost.ts](app/apps/flow/src/ragHost.ts), [app/apps/flow/src/roomHost.ts](app/apps/flow/src/roomHost.ts) `isEmbeddingModel`
- 아키텍처의 RAG 절. `RoomRunner execution=text`는 Claude safe-mode·빈 tools/MCP·세션 미보존, 또는 로컬 `lms chat`을 빈 임시 cwd에서 실행한다. DB가 끊겨도 본문 검색은 막지 않는다. 답변 보관·대화 첨부·의미 검색·관계 보강은 「후속」이라고 적혀 있다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「RAG 본문 검색·출처 답변 · 2026-10-17」
- 지식 그래프 A+B는 다른 경로다. `semantic.ts`가 원문 버전과 검토를 `knowledge/semantic.json`에 두고, `semanticHost.ts`의 `/api/knowledge/semantic` 계열이 읽기·후보 저장·검토·반영을 한다. Neo4j에는 관계용 source의 id/path만 투영한다고 저장 구조가 적는다. 추출은 화면이 `POST /api/knowledge/semantic/extract`를 누를 때만 LM Studio를 부른다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「지식 그래프 A+B」, [semantic.ts](app/packages/core/src/knowledge/semantic.ts), [저장구조.md](knowledge/patchbay/planning/저장구조.md) §5
- 규칙 주입. 작업 공간 `projects/<alias>/rules/<이름>.md`와 `skills/<이름>/SKILL.md`. 대화방은 `always` 본문과 나머지 목록을 LLM에 넣고, 말에 이름이 나오면 본문도 넣는다. 바깥 세션은 MCP `get_rules` · `save_rule`, CLI `patchbay rule list|show|save|export`. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「프로젝트 규칙 · 스킬」, [app/packages/mcp/src/tools/rules.ts](app/packages/mcp/src/tools/rules.ts), [저장구조.md](knowledge/patchbay/planning/저장구조.md) §3·§5
- 구조 요약. `renderAtlasDigest`는 `ATLAS.digest.md`에 `# 구조 요약 (간단본)`과 개수만 쓴다. MCP `get_atlas`의 level 1 기본은 코드 설명에 digest, 2는 ATLAS.md 전문, 3은 `inferred.json` 원문. CLI `atlas` 기본은 2라고 같은 파일이 적는다. — [app/packages/core/src/render/layers.ts](app/packages/core/src/render/layers.ts), [app/packages/mcp/src/tools/getAtlas.ts](app/packages/mcp/src/tools/getAtlas.ts)
- 신호 파일 발췌. `get_project_bundle`의 `scope: "full"`(기본)은 README, AGENTS.md, CLAUDE.md, `.cursor/rules` 발췌를 `readSignalExcerpts`로 읽는다. 상한 2,000자. L4는 건너뛴다. 기획서는 이 내용이 모델로 나가므로 HTTP 403만으로는 막히지 않는다고 적는다. — [app/packages/mcp/src/tools/getProjectBundle.ts](app/packages/mcp/src/tools/getProjectBundle.ts), [Patchbay_기획_20261015a.md](workspace/records/patchbay/planning/Patchbay_기획_20261015a.md) §4 집행 ②
- 홈 검색은 색인이 아니다. `loadHome`이 질의를 NFKC·소문자로 200자까지 자른 뒤, 프로젝트 이름·alias·설명·최근 요약에 포함되는지 본다. `projectOutputs`는 등록 `docs`와 상대 경로 `knowledge`를 걸어 `.md` `.html` `.pdf` 이미지 등을 연다. 심볼릭 링크, `.`으로 시작하는 경로, `archive`, L4, `기억.md`·`대화.md`·`PROGRESS.md`는 빼고, 문서·화면은 256KB 이하만 본문을 읽어 제목·경로·본문 포함으로 `matches`를 매긴다. 목록 상한 1,000. — [app/apps/flow/src/homeView.ts](app/apps/flow/src/homeView.ts)
- 할 일 기록 찾기는 서버 색인이 아니다. `TodoPane`이 받아 둔 행에서 `title`, `detail`, `id`, `roomId`를 소문자 포함으로 거른다. placeholder는 「제목 · 요구사항 · ID」. — [app/apps/flow/src/TodoPane.tsx](app/apps/flow/src/TodoPane.tsx)
- 아키텍처 JSON은 그 창을 「제목·요구사항·ID 검색 및 보관 대화 조회」로 적고 「실제 RAG 벡터 색인은 별도 연결.」이라고 덧붙인다. — [아키텍처.json](workspace/records/patchbay/planning/아키텍처.json) `project-todos` 「검색」
- 테스트 대화 워크플로 소스는 `sqlite`와 `MemorySaver` 문자열을 포함하면 안 된다고 시험이 고정한다. 아키텍처는 「SQLite는 설치하지 않음. 구현 완료 후 검증 단계에서 논의」라고 적는다. — [app/apps/flow/src/roomExecution.test.ts](app/apps/flow/src/roomExecution.test.ts), [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「DB 결정」
- `app/`에서 lance, chroma, qdrant, sqlite 저장, 임베딩 라이브러리 사용은 위 시험의 금지 문자열과 `isEmbeddingModel` 외에는 검색되지 않았다. 패키지 이름 검색은 벡터 DB를 돌려주지 않았다.

### Inferences

- 「의미 검색」은 제품 문서가 RAG 절에서 후속이라고 적은 상태다. 지금 `searchRag`의 채널 이름은 lexical 하나다.
- 그래프 조회와 본문 RAG는 입력이 다르다. 전자는 앵커와 설계 관계(`inferred.json` + `overlay.ir`)가 있어야 하고, 후자는 사람이 retrieval을 켠 `.md`/`.txt` 원문 버전이어야 한다. 위키 전체를 자동으로 말뭉치에 넣지 않는다.
- Neo4j는 탐색용 복제본으로 문서화되어 있고, 문서 호출과 본문 RAG의 정답 경로는 파일이다. 사이드카가 꺼져도 두 조회가 답한다고 문서와 코드 주석이 말한다.

### Gaps

- Neo4j `search` · `neighborhood` · `counts`의 `coalesce(n.level, 2) < 4` 필터는 기획서·아키텍처 표에 있다. 이번 노트는 어댑터 함수 본문까지 열지 않았다.
- 홈의 `knowledge` 방문이 Patchbay 레포의 `knowledge/patchbay`까지 닿는지는 `studio.yaml`의 그 프로젝트 `path`가 레포 루트인지에 달려 있다. 등록부 파일은 이번 조사에서 열지 않았고, 저장구조는 Patchbay `docs`를 `workspace/records/patchbay`로 둔다고만 적는다.

## 나중에 넣을 말뭉치와 넣으면 안 되는 내용의 경계

### Takeaway

넣을 후보로 제품이 이미 「읽는 문서」로 다루는 층은 공개 위키 `knowledge/patchbay/`, 그중 절차는 `knowledge/patchbay/procedures/`다. 넣으면 안 된다고 문서가 적는 쪽은 민감도 L4, `.trash`, 보관 판의 검색 인덱스 제외, 비공개 기록 `workspace/records/`, 대화·상담·실행 원문, 그리고 RAG 전달 로그에 질문·발췌·답을 남기는 일이다. 접근 등급 파일은 아직 기록용이고 검색 집행은 B 단계로 남아 있다.

### Cited Findings

- 층. 코드 `app/`은 공개. 위키 `knowledge/`는 「LLM이 먼저 읽는 공개 문서」이고 `index.md`를 가장 먼저 읽는다. `knowledge/patchbay/`에 규칙·저장구조·사용설명서·디자인·절차 일부. 비공개 기록 `workspace/records/`는 「다른 프로젝트 내용이 한 줄이라도 들어간 문서·기록」이며 git은 작업 공간 백업 레포. 원문층 `workspace/`(`PATCHBAY_HOME`)의 설계·대화·실행·할일·스캔은 커널 저장 함수만 쓴다. `.index/`는 「그래프·검색 인덱스. 원본에서 언제든 다시 만든다」, 상태 「예정 (D)」. — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §1, [workspace/projects/patchbay/rules/storage-layout.md](workspace/projects/patchbay/rules/storage-layout.md)
- 절차 위치. Patchbay 구성만 다루면 `knowledge/patchbay/procedures/`, 다른 프로젝트가 나오면 `workspace/records/patchbay/procedures/`. — [storage-layout.md](workspace/projects/patchbay/rules/storage-layout.md)
- 공개/비공개를 가르는 기준은 하나다. 「다른 프로젝트 내용이 한 줄이라도 들어가면 비공개 기록층.」 기획서·명세·기억·대화·목표·방향·실행·아키텍처·용어는 비공개. `planning/저장구조.md`와 규칙·디자인·사용설명서는 공개(예외가 표에 있음). — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §4
- 예정 D. 「위키 RAG 조회 계약, `.index/`.」 근거는 세부설계 2판. 상태 열은 「결정됨, 아직 안 함」. — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §9
- 민감도. `level`은 민감도 L0~L4, 상세도, 권한 `cap:*`의 세 축이다. — [terms.md](workspace/projects/patchbay/rules/terms.md)
- 등급 값. L0 공개, L1 구조, L2 작업, L3 원본, L4 비밀. `classifyPath`는 파일을 열지 않고 경로만 본다. 오늘 규칙이 있는 것은 L4(비밀 폴더·`.env`·자격 증명 이름·키 확장자)와 L0(README, AGENTS.md, CLAUDE.md, `.cursor/rules`)뿐이고 나머지는 L2. L1은 투영, L3는 프로젝트별 선언이 없어 아직 없다. — [app/packages/core/src/sensitivity/sensitivity.ts](app/packages/core/src/sensitivity/sensitivity.ts), [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「민감도 등급」
- L4 포트는 `discoveredPorts`에서 빠진다. 등급은 `inferred.json`의 `portLevels`에 남는다. 조회·`/api/source`·`readSignalExcerpts`·문서 호출이 L4를 막는다. — [Patchbay_기획_20261015a.md](workspace/records/patchbay/planning/Patchbay_기획_20261015a.md) §4, [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「민감도 저장」「집행」
- 접근 등급은 민감도와 다른 축이다. `access.yaml` 등급은 자유·기록·허가·차단. 「지금은 기록용이다. 집행(판정 함수·검색 거르기·사람 전용 승인)은 B 단계.」 「비밀은 여기서 낮출 수 없다 — 민감도 L4는 언제나 차단.」 `archive/**`는 `index: false`. `.trash/**`는 차단. `knowledge/**`와 `app/**`는 자유. `workspace/records/**`, `chats/**`, `consult/**`, `threads/**`, `test-runs/**`, `workspace/projects/*/knowledge/**`(semantic 원문·인용·검토), `log/events|records|summaries|reports`는 허가. — [access.yaml](access.yaml), [저장구조.md](knowledge/patchbay/planning/저장구조.md) §9 단계 B
- 스캔은 어느 깊이든 `.trash` · `.index` · `dist-client` · `dist-server`를 빼고, 스캔 뿌리에서만 `workspace` · `archive`를 뺀다. — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §3, [app/packages/core/src/scan/fileWalker.ts](app/packages/core/src/scan/fileWalker.ts)
- RAG 자료 경계는 코드에 있다. 프로젝트 안 `.md`/`.txt`, 비밀 경로 제외, 256KB, source 10개까지(첫 버전), retrieval을 켠 것만 검색, 원격 모델은 `remoteTransfer`가 참일 때만. 전달 로그에 본문 없음. — [semantic.ts](app/packages/core/src/knowledge/semantic.ts), [rag.ts](app/packages/core/src/knowledge/rag.ts), [저장구조.md](knowledge/patchbay/planning/저장구조.md) §5 `knowledge/semantic.json`, `knowledge/rag-deliveries.jsonl`
- 작업 공간 파일 설명. `knowledge/semantic.json`은 「커널만 저장」, `rag-deliveries.jsonl`은 「질문·발췌·답변 본문은 기록하지 않는다.」 — [app/packages/core/src/studio/workspaceFiles.ts](app/packages/core/src/studio/workspaceFiles.ts)
- 홈은 대화 원문을 열거하지 않고, `기억.md`·`대화.md`·`PROGRESS.md`를 결과물 검색에서 뺀다. — [homeView.ts](app/apps/flow/src/homeView.ts)

### Inferences

- 「임베딩할 만한 공개 문서」로 저장 구조가 가리키는 자리는 `knowledge/`(자유, LLM이 먼저 읽음)이고, 절차 노트는 그 안 `knowledge/patchbay/procedures/`다. 이것은 현재 말뭉치가 이미 그렇게 인덱싱되어 있다는 뜻이 아니다. `.index/`와 위키 RAG 계약은 예정 D다.
- 비공개 기록·대화 원문·semantic.json 원문은 접근 등급이 허가다. 허가의 집행 코드는 B 단계로 남아 있으므로, 문서상 금지와 오늘 프로세스의 읽기 가능 여부는 같지 않다. L4만은 `classifyPath`로 이미 막는다.
- 코드 트리 `app/`은 접근 등급 자유다. 저장 구조는 그것을 문서 위키와 다른 층(코드)으로 둔다.

### Gaps

- L3(원본)를 경로에서 매기는 프로젝트별 선언 파일은 `sensitivity.ts`가 「아직 없다」고 적는다. 어떤 폴더를 L3로 볼지의 목록은 이번 조사에서 없다.
- `access.yaml`을 읽어 검색 결과에서 빼는 함수는 이번 조사에서 찾지 못했다. 주석이 집행을 B 단계로 미룬 것과 맞는지, 일부 경로만 따로 거르는지는 미확인이다.

## 이미 있는 확장 지점

### Takeaway

읽기와 검색은 커널 함수 위에 CLI·MCP·콘솔 HTTP가 이미 얹혀 있다. `.index/`는 이름과 스캔 제외만 있고 상태를 예정으로 둔다. 새 제품 표면(다섯 번째 보는 면, 별도 앱)을 더하는 안은 아키텍처 금지와 부딪히는 발견이다. 본문 검색 화면은 콘솔 작업 위치 `docs`로 이미 있다.

### Cited Findings

- MCP 도구 목록(시험이 고정). `answer_request`, `consult_history`, `consult_update`, `decide_preparation`, `find_documents`, `get_atlas`, `get_graph`, `get_impact`, `get_prd`, `get_progress`, `get_project_bundle`, `get_room`, `get_rules`, `get_runs`, `get_thread`, `list_pending_requests`, `list_preparations`, `list_projects`, `llm_status`, `log_build`, `log_read`, `place_on_board`, `progress_write`, `room_bind`, `save_rule`. 서버 이름 `patchbay`. — [app/packages/mcp/src/tools/listProjects.test.ts](app/packages/mcp/src/tools/listProjects.test.ts), [app/packages/mcp/src/server.ts](app/packages/mcp/src/server.ts)
- 읽기 힌트가 시험으로 고정된 조회. `get_prd`, `consult_history`, `get_atlas`, `get_project_bundle`, `find_documents`. — 같은 시험 파일
- CLI 중 지식을 읽는 명령. `scan`, `atlas`, `knowledge docs`, `knowledge audit`, `rule list|show|save|export`, `log build|show|confirm|report`, `ir check|prd`. 진입 설명은 argv를 파싱하고 Core를 부르며, 작업 공간 파일 I/O는 Core에 있다고 적는다. — [app/packages/cli/src/index.ts](app/packages/cli/src/index.ts)
- 콘솔 HTTP. `server.ts`가 `registerSemanticRoutes`와 `registerRagRoutes`를 붙인다. RAG 경로는 위 절. 시맨틱 경로는 `/api/knowledge/semantic`, `/source`, `/extractors`, `/version`과 POST 액션. — [app/apps/flow/src/server.ts](app/apps/flow/src/server.ts), [app/apps/flow/src/semanticHost.ts](app/apps/flow/src/semanticHost.ts), [ragHost.ts](app/apps/flow/src/ragHost.ts)
- 문서 호출 HTTP·화면은 지식 탭의 `DocumentCallPanel`, `GET /api/knowledge/documents`로 아키텍처가 적고, CLI·MCP와 같이 커널이 파일에서 계산한다고 적는다. 2026-10-17 이후 기존 문서 호출은 「설계 연결로 문서 찾기」로 남고, RAG 버튼은 `RagPane`이다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「문서 호출」, 「RAG 본문 검색」
- 영향 반경은 `computeImpactRadius` / `computePortDebt`와 MCP `get_impact`. Neo4j 없이 답한다고 아키텍처가 적는다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「영향 반경」
- 사이드카. Neo4j는 재스캔이 다시 채우는 복제본. `app/docker-compose.yml`, profile `sidecars`, 루프백. 콘솔·CLI·MCP는 호스트에 남는다. LangGraph는 이 compose에 없다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「사이드카 경계」
- `.index/` 작성 코드는 이번 조사에서 찾지 못했다. 저장 구조 상태은 예정, RAG 절은 디스크 색인을 만들지 않는다고 명시, 스캔은 그 디렉터리를 건너뛴다. — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §1·§9·RAG 절, [fileWalker.ts](app/packages/core/src/scan/fileWalker.ts)
- 로그 월별 색인 `projects/<alias>/log/index/<월>.json`은 `buildLog()`가 통째로 덮는 집계(사건 수·태그)다. 저장 구조는 이를 파생으로 분류한다. 전문 검색 인덱스라고 적혀 있지는 않다. — [저장구조.md](knowledge/patchbay/planning/저장구조.md) §5
- 경로를 얻는 함수가 고정되어 있다. `resolveStudioHome`, `projectStudioDir`, `projectDocs`, `planPaths`, `procedureDir`, `architectureRel`. `"docs/..."`나 `"~/.patchbay"` 문자열을 새로 박지 말라고 규칙이 적는다. — [storage-layout.md](workspace/projects/patchbay/rules/storage-layout.md)
- 콘솔 작업 위치 `docs`의 화면 이름은 이미 「RAG」다. — [workspaceNavigation.ts](app/apps/flow/src/workspaceNavigation.ts)

### Inferences

- 새 조회가 같은 코어 함수를 CLI·MCP·콘솔이 같이 부르면 원칙 8(같은 Core 타입)과 맞는 자리다. 그 셋 밖에 다섯 번째 보는 면을 만드는 일은 아키텍처가 금지한 항목과 같은 종류의 발견이다.
- `.index/`는 비어 있는 확장 이름으로 문서화되어 있고, 다시 만들 수 있어야 하며 스캔에서 빠진다. 오늘 RAG는 그 디렉터리를 쓰지 않는다.

### Gaps

- `GET /api/knowledge/documents`의 핸들러 함수 이름은 아키텍처 표에만 있고, 이번 조사에서 라우트 등록 줄을 다시 열지는 않았다. `find_documents`와 `retrieveDocuments`가 같은 계산이라는 문장은 아키텍처와 MCP 주석에 있다.
- `get_graph`가 Neo4j를 보는지 파일 스냅샷을 보는지는 도구 파일 본문을 열지 않았다. 영향 반경과 문서 호출은 파일 계산이라고 문서가 구분한다.

## 검색 설계가 건드리는 용어

### Takeaway

사용자에게 보이는 이름에서는 보드 대신 배치도, digest/detail 대신 간단본/상세본, 포트 대신 항목, 케이블 대신 연결을 쓴다. 코드와 MCP 설명은 아직 digest, PortId, board, Atlas를 쓴다. `level`은 민감도·상세도·권한을 한 단어로 섞지 않는다.

### Cited Findings

- 사용자에게 보이는 이름. Atlas → 구조 요약. digest / detail → 간단본 / 상세본. inferred → 스캔 결과. overlay → 직접 기록. board · 보드 · 캔버스 → 배치도. studio → 작업 공간. 잭 · PortId → 항목 · 항목 주소. 케이블 → 연결. Patch → 선언된 연결. Wire → 실제 연결. Gaps → 빈틈. Unlabeled ports → 분류 안 된 항목. beat → 기획 단계. — [terms.md](workspace/projects/patchbay/rules/terms.md)
- 같은 파일. 「`level`은 세 축으로 쪼갠다: 내용이 얼마나 비밀인가 → 민감도(L0~L4), 얼마나 자세히 보여주나 → 상세도, 무엇을 할 수 있나 → 권한(`cap:*`). `atlas --level 2`가 작업 등급이 아니라 상세본 출력인 것이 지금 남은 충돌이다.」 — [terms.md](workspace/projects/patchbay/rules/terms.md)
- 화면 문자열은 이미 「구조 요약 (간단본)」이다. MCP `get_atlas` 설명은 여전히 「digest」라는 영어를 쓴다. — [layers.ts](app/packages/core/src/render/layers.ts), [getAtlas.ts](app/packages/mcp/src/tools/getAtlas.ts)
- 콘솔 작업 위치 `board`의 보이는 이름은 「배치도」, `docs`의 보이는 이름은 「RAG」다. 용어집은 RAG를 바꾸라는 줄이 없다. 외부 제품명으로 남기는 목록에는 LangGraph·Neo4j·MCP·XYFlow가 있다. — [workspaceNavigation.ts](app/apps/flow/src/workspaceNavigation.ts), [terms.md](workspace/projects/patchbay/rules/terms.md)
- 문서 호출 순위와 앵커 설명은 「항목 주소」를 쓴다. 코드 필드는 `port`다. — [아키텍처.md](workspace/records/patchbay/planning/아키텍처.md) 「문서 호출」, [retrieve.ts](app/packages/core/src/knowledge/retrieve.ts) `RetrieveOptions.anchor`
- 하지 않음. 「같은 것을 두 이름으로 부르기. 용어집에 없는 조어를 사용자 화면에 내보내기.」 — [terms.md](workspace/projects/patchbay/rules/terms.md)

### Inferences

- 검색 결과를 화면에 보일 때 건드리는 기존 충돌은 `atlas --level`의 숫자(상세도)와 민감도 L0~L4의 숫자다. 둘 다 `level`이라는 기호를 쓴다.
- 그래프 조회의 앵커를 설명할 때 사용자 문장은 항목 주소, 코드·MCP 스키마 설명은 port address다. 설계 문서가 둘을 같은 것으로 둔다.

### Gaps

- 용어집 원본 `workspace/records/patchbay/용어.md`의 RAG·임베딩·색인 항목은 이번 조사에서 그 파일을 통째로 대조하지 않았다. 항상 적용 규칙 `terms.md`가 사용자에게 보이는 이름 표를 가지고 있어 그 표를 인용했다.

## 제약

이후 전략이 어기면 안 되는 사실만 적는다.

- 벡터 인덱스는 기획서 §5와 아키텍처가 유보한다. 조건은 문서 호출 4.3의 재현율이 실측으로 실패할 때다. 자작 리랭커도 그 조건 전이다. 오늘 코드에는 벡터 저장소가 없다.
- 커널 `@patchbay/core`는 모델을 호출하지 않는다. 모델 호출은 호스트다. RAG 답 생성은 `apps/flow`의 `ragHost`와 `RoomRunner`다. 임베딩 모델은 말하는 사람으로 부르지 않는다.
- 다섯 번째 탭을 만들지 않는다. 탭은 보는 면이고 단계는 작업 축이다. 자작 워크플로 엔진, n8n식 스케줄러, 내부 그래프 DSL, IR과 코드의 왕복 동기화를 하지 않는다. 그래프 실행은 LangGraph, 관계 질의 실행 사이드카는 Neo4j다.
- P9는 아키텍처 하지 않음에 이름이 있다. 정의가 문서마다 다르므로, P9라는 마감(단절·빈 스튜디오·왕복, 또는 옛 명세의 온보딩 스킬)을 이번 검색 작업에 포함했다고 쓰면 그 금지를 어긴다.
- 파일이 소스 오브 트루스다. Neo4j와 앞으로의 `.index/`는 원본에서 다시 만들 수 있는 복제본이어야 한다. 재생성 경로 없는 관계는 그래프에 넣지 않는다. `.index/`는 스캔에서 빠지고, 오늘 본문 RAG는 디스크 색인을 쓰지 않는다.
- 민감도 L4는 결과에서만 빼지 않고 경로로도 밟지 않는다. `classifyPath`는 파일을 열지 않는다. L4는 비밀 폴더, `.env`, 자격 증명 이름, 키 확장자다. `access.yaml`로 L4를 낮출 수 없다.
- 비공개 기록 `workspace/records/`와 다른 프로젝트가 한 줄이라도 들어간 절차는 공개 위키와 섞지 않는다. 접근 등급상 대화·상담·실행 원문, semantic 원문, 로그 원문은 허가다. 그 등급의 검색 집행은 아직 B 단계로 적혀 있다.
- RAG 전달 기록에는 질문·발췌·답변 본문을 넣지 않는다. 인용은 원문 부분 문자열과 해시·범위여야 한다. 원격 전달은 source마다 `remoteTransfer`가 켜져 있을 때만이다.
- 작업 공간 원문은 커널 저장 함수로만 쓴다. 경로 문자열을 새로 박지 않고 `resolveStudioHome` · `projectStudioDir` · `projectDocs` 등으로 얻는다. 레포 루트에 새 폴더를 만들지 않는다. `.index/`를 만든다면 저장구조 §1·§9를 먼저 고치는 결정이 문서에 이미 요구되어 있다.
- 사용자에게 보이는 검색 문장은 배치도, 간단본/상세본, 항목, 연결, 민감도를 쓴다. `level` 숫자 하나로 민감도와 상세도를 합치지 않는다.
