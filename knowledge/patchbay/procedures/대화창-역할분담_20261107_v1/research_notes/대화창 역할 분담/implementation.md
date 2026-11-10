# 대화창 역할 분담 — 구현

범위: 등록 역할 문자열이 실행 경로에서 강제되는지. 제품 코드는 수정하지 않았다. 런타임 로더는 `PATCHBAY_HOME`의 `projects/<alias>/agents.json`, 없으면 `<studioHome>/agents.default.json`을 읽는다 (`app/packages/core/src/rooms/agents.ts` 8–39, `app/packages/core/src/studio/studioStore.ts` 21–25). 이 맥의 `~/.patchbay/projects/patchbay/agents.json`과 `~/.patchbay/agents.default.json`은 없다. 저장 구조 문서상 작업 공간 뿌리는 `workspace/`다 (`knowledge/patchbay/planning/저장구조.md` 64, 83). 아래 역할 원문은 그 두 파일이다.

등록본 7명, `enabled` 필드 없음(스키마상 비우면 켜진 것, `app/packages/core/src/rooms/types.ts` 77–78, `store.ts` 418).

| 이름 | speaker | model | effort | 역할 한 줄 | 프로젝트 파일 | 기본 파일 |
| --- | --- | --- | --- | --- | --- | --- |
| 수리 | claude-code | claude-opus-5-5 | medium | 리더·관리자. 진행 확인, 요구 대조 검토, 다음 단계·담당 결정, 사용자 판단만 질문. 가벼운 일은 넘긴다 | `workspace/projects/patchbay/agents.json` 4–9 | `workspace/agents.default.json` 4–9 |
| 구구 | claude-code | claude-sonnet-5-5 | medium | 기본 담당. 미지정 평소 작업(정리·초안·간단 수정·요약). 불명확·큰 판단은 수리. 검토는 수리 | 같은 파일 13–19 | 같은 파일 13–19 |
| 하울 | claude-code | claude-opus-5-5 | high | 심층만(리서치·심층 보고·어려운 풀이). 가벼운 일은 구구. 결과는 수리 검토 | 23–29 | 23–29 |
| 래서 | codex | gpt-6.1-sol | medium | 다른 결과·계획의 빈틈·위험 검토 후, 검토가 끝난 일을 실행·확인. 결과는 수리 검토 | 33–39 | 33–39 |
| 팍스 | codex | gpt-6.1-terra | medium | 정해진 설계대로 구현하고 실행·보고. 결과는 수리 검토 | 43–49 | 43–49 |
| 나츠 | codex | gpt-6-luna | high | 미지정 평소 요청(정리·초안·간단 수정·질문 답변). 큰 판단·불명확은 수리. 결과는 수리 검토 | 53–59 | 53–59 |
| 모찌 | local | qwen2.5-14b-instruct-mlx | 없음 | 가벼운 미지정 요청(요약·정리·짧은 답). 어려운 판단·긴 작업은 수리. 결과는 수리 검토 | 63–69 | 63–69 |

두 파일의 직무 문장은 같다. 차이는 프로젝트 파일이 「이 프로젝트(Patchbay)」이고 기본 파일이 「이 프로젝트」인 점, 그리고 `id`다. `roomMemberSchema`에는 권한 필드가 없다. 있는 것은 `speaker`, `model`, `role`, `name`, `enabled`, `effort`, 아이콘뿐이다 (`types.ts` 69–87).

## 사용자 메시지는 역할로 한 명에게 가는가, 켠 사람이 모두 답하는가?

### Takeaway
역할 이름으로 한 명을 고르는 라우터는 없다. 사람이 방에 켠 멤버가 한 바퀴에 순서대로 모두 호출된다. Send는 그중 한 명이 아니라 켜진 전원에게 `talk` 라운드를 연다.

### Cited Findings
- `sendRoomTurn`은 `meta.members`에서 `enabled !== false`인 전원(`live`)을 돌린다. 켜진 사람이 없으면 「켜진 사람이 없다」로 거절한다. 루프는 `for (const member of speakers)`이며, 역할명·역할 문장으로 한 명을 고르지 않는다 — [roomHost.ts:675–678, 757–787](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 시험: `enabled: false`인 멤버는 호출되지 않고, 켜진 멤버만 호출된다 — [roomHost.test.ts:235–253](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.test.ts)
- 대화창 Send는 켜진 사람이 있으면 `send(draft, "talk")`, 없으면 기록만 한다. Record는 `round` 없이 `send(draft)`다. 참여 선택 문구는 「켜 둔 순서대로 한 바퀴씩 말하거나 작업을 수행합니다」다. 목록에서 켜면 그 에이전트를 `enabled: true`로 방에 넣는다 — [RoomPanel.tsx:1539–1542, 1591–1592, 1626–1628](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/RoomPanel.tsx)
- 라운드 종류는 요청의 `round`가 우선이고, 없으면 본문이 정확히 「대화 시작」또는 「토의 시작」일 때만 `talk`/`discuss`다. 그 외 본문만 있으면 메시지를 저장하고 모델을 부르지 않는다 (`kind`가 없으면 `done`이 즉시 resolve) — [store.ts:155–163](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/store.ts), [roomHost.ts:674–710](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts), [server.ts:1429–1441](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/server.ts)
- 일반 `talk`는 방에 적힌 멤버 순서를 유지한다. `discuss`이면서 모드 id가 `discuss`일 때만 `ROOM_SPEAKERS` 순(claude-code, codex, grok, local)으로 정렬한다. 정렬 키는 공급자이지 수리·구구 같은 이름이 아니다. 같은 공급자 여러 명은 정렬 키가 같아 방 순서를 유지한다(JS `Array#sort`는 안정 정렬) — [types.ts:13](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/types.ts), [roomHost.ts:752–756](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts), [roomHost.test.ts:478–506](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.test.ts)
- 화면의 Send는 `round: "discuss"`를 보내지 않는다. `discuss` 호출은 API·테스트, 또는 Record처럼 `round` 없이 본문이 정확히 「토의 시작」일 때로 제한된다. Send가 `round: "talk"`를 실으면 본문이 「토의 시작」이어도 `input.round`가 우선해 `talk`다 — [roomHost.ts:674](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 모드에 `agentIds`가 있으면 그 id만 켜고 나머지는 끈다. 이것은 역할 문장 매칭이 아니라 저장된 id 목록이다. 기본 6개 모드(토의·보고서·플래닝·디자인·스터디·코딩)에는 `agentIds`가 없다. `workspace/` 아래 `modes.json` / `modes.default.json`은 없다 — [roomHost.ts:533–552](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts), [modes.ts:16–85](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/modes.ts), [types.ts:50](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/types.ts)
- 제품 소스에서 이름 「수리」「구구」「하울」「래서」「팍스」「나츠」「모찌」로 다음 호출 대상을 고르는 분기는 없다. 이름은 프롬프트의 `역할명:`과 화면 라벨로만 쓰인다 — [store.ts:300](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/store.ts), [RoomPanel.tsx:2203](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/RoomPanel.tsx)
- 할일 사전 준비는 사용자가 고른 `memberId` 한 명(Claude 또는 Codex, `canApply`)만 그 할일 방 참여자로 넣는다. 일곱 역할 중 누구인지는 보지 않는다 — [todoPreparation.ts:165–177](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/todoPreparation.ts)

### Inferences
- 일곱 명을 모두 켜고 Send하면 수리·구구·하울·래서·팍스·나츠·모찌가 같은 사용자 말에 각각 한 번씩 답한다. 「기본 담당만 받는다」「심층만 받는다」는 역할 문장이 호출 대상을 줄이지 않는다.
- 「검토는 수리에게 넘긴다」는 그 다음 턴을 수리에게 예약하지 않는다. 수리가 켜져 있으면 같은 바퀴의 자기 차례에 같은 기록을 보고 답할 뿐이다.

### Gaps
- 지금 열려 있는 방의 `*.meta.json`에 누가 실제로 켜져 있는지는 이 조사에서 읽지 않았다. 라우팅 결론은 호스트 코드와 UI 기준이다.
- 토의 모드를 화면 버튼으로 켜는 경로는 확인하지 못했다. 서버는 `round: "discuss"`를 받지만, `RoomPanel`의 Send/Record는 그 값을 넣지 않는다.

## 역할 문자열은 프롬프트만일까, 일곱 명의 도구 권한은 같은가?

### Takeaway
역할 문자열은 도구 권한을 바꾸지 않는다. 권한은 공급자(`speaker`)와 모드 실행 수준(`read`/`edit`/`apply`)으로만 갈린다. 그래서 수리·구구·하울의 도구 플래그는 같고, 래서·팍스·나츠의 샌드박스도 같다. 모찌는 그 둘과 다르다. 모델명과 effort는 CLI 인자로 전달되므로 역할 문장과 별개로 호출은 갈린다.

### Cited Findings
- `roundPrompt`는 `역할명: <name>`과 `네 역할: <role>`을 사용자 프롬프트에 넣는다. 역할이 비면 「역할이 비어 있다. 짧게 답한다.」다. 모드가 있으면 모드 이름·모드 규약을 같은 프롬프트에 붙인다 — [store.ts:293–320](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/store.ts)
- 모드가 없으면 실행 수준 기본값은 `apply`다. `canApply`는 `speaker`가 `claude-code` 또는 `codex`일 때만 참이다. 그 둘은 모드가 `apply`면 `apply`, `edit`면 `edit`, `read`면 `read`를 받는다. Grok·로컬은 이 함수가 거짓이라 일반 전송에서 `execution`이 비고, 말만 하는 경로로 남는다 — [roomHost.ts:263–266, 682–684, 766–784](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 시험: 같은 `talk`에서 Codex는 `apply`, 로컬은 execution 없음, Claude는 `apply`다. 이름은 팍스·수리여도 분기는 speaker다 — [roomHost.test.ts:328–350](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.test.ts)
- Claude `apply`: `--tools Read,Grep,Glob,Edit,Write,Bash`, `--allowedTools`는 `APPLY_ALLOWED`(읽기·검색·편집·쓰기와 검사·빌드·npm·git status/diff/log/add/commit), `--disallowedTools`는 push·reset·checkout·rm. `edit`는 Bash 없이 Read,Grep,Glob,Edit,Write. `read`는 Read,Grep,Glob. 이 분기에 `member.name`/`member.role`은 없다 — [roomHost.ts:254–261, 283–288](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- Codex: `edit`/`apply`는 샌드박스 `workspace-write`, 그 외는 `read-only`. `apply`만 네트워크와 `.git`·`writeDirs`를 연다. effort는 `model_reasoning_effort` — [roomHost.ts:113–116](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 로컬은 `lms chat -p <prompt> --system-prompt <role> <model>`이다. 역할이 `--system-prompt`로 가는 것은 로컬이 기본이고, Claude는 `execution === "text"`일 때만 `--system-prompt`에 역할을 넣는다. 대화 모드의 실행 수준은 `read|edit|apply`뿐이라, 일반 방의 Claude에게 역할은 `-p` 프롬프트 안의 「네 역할」로만 들어간다. Codex·Grok도 역할을 별도 시스템 프래그로 받지 않는다. `execution === "text"`를 대화 전송·테스트 실행·사전 준비 호출부에서 넣는 코드는 없다 — [roomHost.ts:104–126, 268–290](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts), [modes.ts:38](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/types.ts)
- Grok에 `execution`이 있으면 러너는 「도구 권한 제한은 아직 확인되지 않았다」로 실패한다. 일반 방에서는 execution을 안 넘기므로 그 가드에 안 걸린다. Grok 인자에는 역할·도구 허용 목록이 없다 — [roomHost.ts:118–121, 290](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- Claude `--effort`와 Codex `model_reasoning_effort`는 `member.effort`를 그대로 넘긴다. 등록값: 수리·구구·래서·팍스 medium, 하울·나츠 high, 모찌는 effort 없음. 로컬 인자 빌더는 effort를 쓰지 않는다. 테스트 실행의 `call`은 Claude·Codex가 아닌데 effort가 있으면 예외를 낸다 — [roomHost.ts:104–116, 775–779](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts), [roomExecution.ts:111–115](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomExecution.ts)
- `apply`인 Claude·Codex 프롬프트에는 역할과 별도로 `ACT_INSTRUCTIONS`가 붙는다. 「고치거나 만들거나 실행해 달라고 했으면 검토나 제안으로 끝내지 말고 직접 반영한다.」 앞에 말한 사람이 이미 반영했으면 역할로 확인·보완하라고도 한다. 로컬·Grok에는 이 블록이 없다 — [store.ts:254–262, 291–319](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/store.ts)
- `apply`일 때만 할일 CLI 사용법이 프롬프트에 추가된다. 전원에게 프로젝트 규칙·스킬 칸을 같이 붙인다 — [roomHost.ts:729–781](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 토의 모드 규약은 이름별 직무가 아니라 공급자별이다. 「1. Claude 주장, 2. Codex 반론, 3. Grok 빠진 점, 4. 로컬 모델 정리」. 실행 수준은 `read`라 Claude·Codex 도구는 읽기다. 수리·구구·하울은 모두 Claude라 같은 1번 규약을 받는다 — [modes.ts:17–44](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/modes.ts)
- 코딩 모드 규약은 「수정 권한이 있는 사람이 직접 코드를 반영하고, 다음 사람은 독립 검토」라고 적지만 `execution`은 `apply`다. 다음 사람이 Claude·Codex면 검토 차례에도 `apply` 도구·샌드박스를 받는다 — [modes.ts:78–85](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/modes.ts), [roomHost.ts:766–772](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)

### Inferences
- 질문의 「역할 문자열은 프롬프트만이고 일곱 명 사이 도구 권한 차이가 없다」는 반만 맞다. 역할 문자열이 권한을 바꾸지 않는 것은 맞다. 일곱 명의 실제 도구 권한이 모두 같지는 않다. 차이는 이름·역할문이 아니라 speaker 셋(Claude 3명 / Codex 3명 / 로컬 1명)이다.
- 기본 모드(모드 없음 = apply)에서 수리의 「가벼운 일은 넘긴다」, 구구·나츠의 「큰 판단은 진행하지 않는다」, 하울의 「가벼운 일은 맡지 않는다」는 `ACT_INSTRUCTIONS`의 「요청이면 직접 반영한다」와 같은 프롬프트에 같이 들어간다. 코드는 어느 쪽을 우선하지 않는다.
- 모델과 effort는 강제된다. 하울과 수리는 같은 Opus와 같은 Claude 도구를 쓰고 effort만 high/medium으로 갈린다. 구구만 Sonnet이다. 나츠만 Luna·high이고 래서·팍스는 모델명만 다르고 effort·샌드박스는 같다.

### Gaps
- Claude CLI·Codex CLI가 이 플래그 밖에서 기본 도구를 더 여는지, LM Studio `lms chat`이 파일 도구를 가지는지 이 저장소는 정의하지 않는다. 여기 기록은 Patchbay가 넘기는 인자까지다.
- `execution: "text"`(Claude 도구 공백 + 역할을 시스템 프롬프트로)의 제품 호출부를 찾지 못했다. 러너에만 있다.

## 어떤 쌍이 프롬프트에서 같은 직무인가?

### Takeaway
글자 그대로 같은 역할 문자열인 쌍은 없다. 구구와 나츠가 가장 가깝고(미지정 평소 일, 큰 판단은 수리, 결과는 수리 검토), 모찌는 그 부분집합인 가벼운 요청이다. 래서와 팍스는 실행·보고·수리 검토가 겹치고, 래서만 남의 계획·결과를 먼저 검토한다. 수리와 래서는 둘 다 검토를 말하지만 수리만 배정·진행을 맡고, 래서만 실행을 자기 직무로 적는다. 그 문장을 호출 순서로 강제하는 코드는 없다.

### Cited Findings
- 구구: 「기본 담당(default)」. 미지정 평소 작업 = 자료 정리, 초안 작성, 간단한 수정, 요약. 끝나면 짧게 보고하고 검토는 수리. 불분명하거나 판단이 큰 일은 진행하지 않고 수리에게 올린다 — [agents.json:17](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 나츠: 「일반 요청 담당」. 미지정 평소 요청 = 정리, 초안, 간단한 수정, 질문 답변. 판단이 크거나 요구가 불분명하면 진행하지 않고 수리에게 올린다. 「결과는 수리에게 넘겨 검토받는다」는 번호 단계가 아니라 원칙 문장이다 — [agents.json:57](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 모찌: 제목이 나츠와 같이 「일반 요청 담당」이고, 범위는 「가벼운」 평소 요청 = 요약, 정리, 짧은 답변. 어려운 판단이나 긴 작업은 수리. 초안·간단한 수정·질문 답변은 적지 않는다. 로컬 모델이라는 문장이 역할 안에 있다. 원칙의 수리 검토 문장은 나츠·래서·팍스와 같다 — [agents.json:67](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 래서: 「검토 및 실행」. (1) 다른 Agent의 결과·계획에서 빠진 점과 위험 (2) 검토가 끝난 일을 절차대로 실행하고 결과를 확인. 원칙에 수리 검토 — [agents.json:37](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 팍스: 「구현 및 실행」. (1) 정해진 설계·지시대로 구현 (2) 직접 실행해 동작 확인 후 보고. 남의 계획을 검토하라는 문장은 없다. 원칙의 수리 검토 문장은 래서와 동일하다 — [agents.json:47](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 수리: 진행 확인, 결과를 사용자 요구와 대조, 다음 단계와 담당 결정, 사용자에게는 판단이 필요할 때만 문의. 「가벼운 일은 가벼운 Agent에게 넘긴다」. 「결과를 수리에게 넘긴다」는 다른 여섯의 문장이지 수리가 그 넘김을 수신하는 코드가 아니다 — [agents.json:7](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json)
- 하울만 「가벼운 일은 맡지 않고 구구에게 돌린다」와 「가장 비싼 Agent, 꼭 필요할 때만」을 적는다. 호출을 거절하거나 구구로 바꾸는 분기는 없다 — [agents.json:27](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/projects/patchbay/agents.json), [roomHost.ts:757–787](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 기본 파일은 위 문장에서 「(Patchbay)」만 빠진다. 쌍 관계는 같다 — [agents.default.json:7–67](file:///Users/han/Documents/Claude/Projects/Patchbay/workspace/agents.default.json)
- 토의 모드가 켜지고 라운드가 `discuss`면, 위 역할 문장 뒤에 공급자 고정 직무(Claude 주장, Codex 반론, Grok 빠진 점, 로컬 정리)가 또 붙는다. 구구·나츠의 「평소 작업」 문장과 이 규약이 한 프롬프트에 공존한다 — [store.ts:306–320](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/store.ts), [modes.ts:30–37](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/modes.ts)

### Inferences
- 구구와 나츠는 직무 초안이 겹친다. 구현이 갈라 주는 것은 역할문이 아니라 공급자·모델·effort(Claude Sonnet medium vs Codex Luna high)와, 그 결과인 도구 정책이다. 둘 다 켜면 같은 평소 요청에 둘 다 답한다.
- 모찌는 구구·나츠와 같은 「미지정 일반 담당 + 수리에게 에스컬레이션 + 수리 검토」 틀이고, 적은 일(가벼운 요약·정리·짧은 답)과 로컬 실행만 다르다. 도구상 모찌는 apply를 받지 않는다.
- 래서와 팍스는 같은 직무가 아니다. 공유분은 실행·확인·수리 검토 문장과 Codex `apply` 권한이다. 「검토자 래서 / 구현자 팍스」로 단계를 나누는 코드는 없다.
- 수리와 래서를 검토자로 묶으면 문장만 겹친다. 수리는 요구 충족·배정·사용자 질문, 래서는 빈틈·위험 후 실행이다. 수리의 검토는 래서의 출력을 읽기 전용으로 잠그지 않는다.

### Gaps
- 역할 문장이 모델 행동으로 지켜지는 비율은 코드로 확인할 수 없다. 이 절은 등록 문자열과 주입 위치만 말한다.
- 기본 파일과 프로젝트 파일 중 실행 중인 프로세스가 어느 쪽을 읽었는지는 프로세스 환경(`PATCHBAY_HOME`)을 이 조사에서 확인하지 않았다. 로더 순서는 프로젝트 파일이 있으면 그것을 쓴다 (`agents.ts` 36–39).

## 독립 검증자가 있고, 그 검증자는 검토 대상을 수정할 수 없는가?

### Takeaway
일반 대화 Send에는 수정 권한이 없는 독립 검증자 자리가 없다. 검토를 말하는 역할도 Claude·Codex이면 같은 모드의 수정 권한을 받는다. 수정 불가에 가까운 검증은 테스트 실행의 `check` 단계뿐이고, 그 검토자는 사용자가 고른 다른 멤버 id이며 일곱 이름에 묶여 있지 않다. 그 호출만 `read`다.

### Cited Findings
- 테스트 실행 시작은 켜진 멤버 중 `leaderId`와 `reviewerId`를 받고, 둘 다 있어야 하며 같으면 「리더와 별도 검토자를 선택한다」로 거절한다. 이름 검사는 없다 — [roomExecution.ts:225–227](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomExecution.ts)
- 배정 검증은 과제 `memberId`가 `reviewerId`와 같으면 「수행 담당과 검토 담당은 다른 LLM이어야 한다」로 거절한다. 준비 프롬프트도 「검토자는 수행에 배정하지 않는다」고 적는다 — [execution.ts:67–76](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/execution.ts), [roomExecution.ts:144–145](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomExecution.ts)
- `check`는 `member.id === reviewerId`이고 그 과제의 수행자와 달라야 한다. 프롬프트는 「독립 검토자」이며 JSON `passed|failed|consult`만 요구한다. 이 호출의 execution은 `read`다. `edit`는 `stage === "act" && allowEdits`일 때만이다. `allowEdits` 기본값은 false라, 켜지 않으면 수행 단계도 `read`다 — [roomExecution.ts:107–115, 138–151](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomExecution.ts), [execution.ts:8–12](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/execution.ts)
- `read`일 때 Claude 도구는 Read,Grep,Glob이고 Codex 샌드박스는 `read-only`다. 따라서 그 `check` 호출은 Patchbay가 넘기는 플래그 기준으로 Edit/Write/Bash·workspace-write를 받지 않는다 — [roomHost.ts:113–116, 286–288](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 같은 멤버가 일반 방에서 켜져 Send되면 이 제약이 적용되지 않는다. 모드 없음·코딩 모드는 `apply`라 검토 역할 문장을 가진 Claude·Codex도 수정 도구를 받는다. 코딩 모드의 「다음 사람은 독립 검토」는 프롬프트 한 줄이다 — [modes.ts:78–85](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/core/src/rooms/modes.ts), [roomHost.ts:683–684, 766–772](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 준비 결과가 그 방에 남아 있으면 Send는 모드를 임시로 `preparation-review` / `read`로 바꿔 전원에게 「파일을 바꾸거나 업무를 실행하지 않는다」를 준다. 특정 검증자 한 명이 아니라 켜진 전원이다. 승인·수정은 버튼으로 안내하라고 적는다 — [roomHost.ts:679–683](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- 테스트 실행이 방 메타에 있으면 일반 Send는 「테스트 실행 방에서는 실행 버튼을 사용한다」로 막힌다 — [roomHost.ts:672](file:///Users/han/Documents/Claude/Projects/Patchbay/app/apps/flow/src/roomHost.ts)
- `roomGuard`의 deny는 세션의 `room_bind` 훅이지, 검토자 역할이 편집 도구를 못 쓰게 하는 장치가 아니다 — [roomGuard.ts:9–40](file:///Users/han/Documents/Claude/Projects/Patchbay/app/packages/cli/src/commands/roomGuard.ts)

### Inferences
- 「독립해서 수정할 수 없는 검증자」는 상시 에이전트가 아니다. 테스트 그래프의 `check` 한 단계에서, 사용자가 수행자와 다르게 고른 id를, 그 호출에 한해 읽기 권한으로 부르는 구조다. 그 id가 수리일 수도 래서일 수도 있고, 역할 문자열과는 무관하다.
- 래서의 「검토한 뒤 실행한다」와 수리의 「결과를 검토한다」는 이 `reviewerId` 자리에 자동으로 앉지 않는다.
- 검토자가 이후 다른 방 Send에서 수정하지 못한다는 보장은 없다. 읽기 강제는 그 `check` 호출의 `execution: "read"`에 한정된다.

### Gaps
- LangGraph `patchbay-test` 그래프가 호스트 밖에서 검토자에게 다른 도구를 주는지는 `roomExecution.ts`의 `call` 인자 너머를 이 노트에서 그래프 런타임을 실행해 확인하지 않았다. 호스트가 넘기는 execution은 위와 같다.
- 준비 검토의 `read`가 Grok에게는 러너 에러(「도구 권한 제한은 아직 확인되지 않았다」)가 되는 경로는 코드상 성립한다 (`execution`이 세팅되므로). 실제 방 로그로 재현하지는 않았다.
