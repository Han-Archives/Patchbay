# 시맨틱 RAG와 이전 검색·청킹 방법

조사일 2026-11-07. 2024-12 이전 결과는 **(2024 이전)** 으로 표시한다. 수치는 논문·라이브러리 문서·이름이 있는 평가에서 확인한 것만 적는다. 확인하지 못한 수치는 적지 않았다.

## “Semantic RAG”는 2026년 현재 무엇을 가리키나

### Takeaway

같은 말의 최소 세 뜻은 (a) 임베딩 최근접 검색으로 청크를 뽑아 LLM에 넣는 고전 RAG, (b) 문장 임베딩 거리로 청크 경계를 정하는 semantic chunking, (c) 제목에 semantic을 넣은 2025–2026 그래프·다중 인덱스 시스템이다. 2025–2026 구현 글에서 “Semantic RAG를 구현한다”는 문장은 (a)를 가리킨다. (b)는 라이브러리가 `SemanticSplitter` / semantic chunking이라는 별도 이름으로 둔다.

### Cited Findings

- **(a) 고전 RAG = 밀집 벡터 검색 후 생성.** Lewis 등 2020은 지식 집약 NLP를 위해 사전학습 seq2seq의 파라메트릭 메모리와, 신경망 검색기로 접근하는 Wikipedia 밀집 벡터 인덱스의 논파라메트릭 메모리를 결합한 RAG 모델을 제안했다. 이 논문이 이후 문헌이 인용하는 원형이다. — [Lewis et al. 2020, arXiv:2005.11401](https://arxiv.org/abs/2005.11401). Edge 등 2024는 이 계열의 “정준 RAG”를, 쿼리에 개별적으로 관련되고 합쳐서 컨텍스트 창에 들어가는 레코드 부분집합을 검색한 뒤 그 레코드와 쿼리로 답을 생성하는 절차로 요약하고 vector RAG라 부른다. — [Edge et al., arXiv:2404.16130](https://arxiv.org/abs/2404.16130)
- **(2024 이전) Gao 등 서베이가 부르는 Naive RAG가, 실무에서 semantic/vector RAG라고 부르는 파이프라인이다.** 인덱싱에서 문서를 청크로 나누고 임베딩해 벡터 DB에 넣고, 검색에서 같은 인코더로 쿼리를 벡터화해 유사도 상위 K 청크를 고르고, 그 청크와 질문을 LLM에 넣는다. 서베이는 이를 Naive RAG로 두고, Advanced RAG(검색 전·후 처리, 재순위)와 Modular RAG(모듈 교체, 반복·적응 검색)를 그 위의 단계로 둔다. 초고 2023-12, GitHub 기준 최종 갱신 2024-03. 2024년 하반기 이후 방법(Contextual Retrieval, late chunking, GraphRAG 논문의 전체 실험, agentic RAG)은 이 서베이의 1급 항목이 아니다. — [Gao et al., arXiv:2312.10997](https://arxiv.org/abs/2312.10997); [Tongji-KGLLM/RAG-Survey](https://github.com/Tongji-KGLLM/RAG-Survey/)
- **용어 충돌.** 같은 “Naive RAG”를 Singh 등 2025 서베이 표는 TF-IDF·BM25 같은 키워드 검색으로 적는다. Gao 서베이의 Naive RAG는 임베딩 상위 K다. 두 서베이의 Naive는 같은 시스템이 아니다. — [Singh et al., arXiv:2501.09136](https://arxiv.org/html/2501.09136v2); [Gao et al.](https://arxiv.org/abs/2312.10997)
- **(b) semantic chunking은 검색기가 아니라 색인 시 경계 규칙이다.** LlamaIndex 문서는 Greg Kamradt의 5단계 텍스트 분할 튜토리얼을 출처로 들고, 고정 청크 크기 대신 문장 사이 임베딩 유사도로 끊는 지점을 고른다고 정의한다. 모듈 이름은 `SemanticSplitterNodeParser`다. — [LlamaIndex Semantic Chunker](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/); [Kamradt 노트북](https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb)
- **Kamradt 알고리즘의 1차 기술.** 문장마다 임베딩하면 노이즈가 커서, 문장 3개 창의 임베딩을 만들고 한 문장씩 민다. 인접 창의 임베딩 거리가 거리 분포의 95백분위보다 크면 그 경계를 breakpoint로 둔다. 그는 이 튜토리얼에서 RAGAS 등 검색 평가는 하지 않는다고 말한다. 측정치는 아래 절의 Chroma·Qu 등이 나중에 낸 것이다. — [Kamradt 노트북](https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb)
- **LlamaIndex 구현은 그 규칙을 코드로 고정한다.** 문장으로 자른 뒤 `buffer_size`(기본 1)만큼 앞뒤 문장을 붙여 `combined_sentence`를 만들고, 그 문자열을 배치 임베딩한다. 인접 임베딩의 유사도를 `similarity`로 구한 뒤 거리 `1 - similarity`를 낸다. 거리의 `breakpoint_percentile_threshold`(기본 95) 백분위보다 큰 위치에서 자른다. 문서가 너무 짧아 거리가 없으면 문서 전체를 노드 하나로 둔다. 문서상 주의: 문장 정규식은 주로 영어, 백분위는 조정이 필요하다. — [semantic_splitter.py](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py); [LlamaIndex 문서](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/)
- **(c) “Semantic RAG”라는 제목의 단일 표준 논문은 이 조사에서 확인되지 않았다.** 2025–2026에 이름이 가까운 시스템은 따로 있다. MS-RAG(EMNLP 2025)는 청크·관계·엔티티의 다중 시맨틱 인덱스에 밀집 벡터와 지식 그래프를 섞고, LLM 엔티티 추출 대신 mix recall과 다중 시맨틱 재순위를 쓴다. 저자 주장으로 기존 방법 대비 검색 효과가 약 10–30% 개선이다. LiteSemRAG(arXiv:2604.16350, 2026-03)는 LLM 없이 토큰 임베딩으로 이질 시맨틱 그래프를 만들고, 세 벤치마크에서 MRR@10이 최고라고 요약한다. 구체 MRR 수치는 초록에 없다. SemFlowRAG(EMNLP 2026)는 엔티티의 임베딩 분산으로 추상도를 재고, 무방향 그래프를 추상도 내림차순의 방향 그래프로 바꾼 뒤 방향 PageRank로 검색한다. LeanRAG(arXiv:2508.10391, 2025)는 엔티티를 묶어 상위 요약을 관계로 잇고 아래→위 경로로 검색하며, 검색 중복을 46% 줄였다고 한다. 이들은 semantic chunking도, “임베딩 top-k만 하는 RAG”도 아니다. — [MS-RAG](https://aclanthology.org/2025.emnlp-main.1151/); [LiteSemRAG](https://arxiv.org/abs/2604.16350); [SemFlowRAG](https://aclanthology.org/2026.emnlp-main.308/); [LeanRAG](https://arxiv.org/abs/2508.10391)
- **2025–2026에 “Semantic RAG를 구현한다”의 용례는 (a)다.** UBC MDS 2025–26 과제는 Semantic RAG를 쿼리가 SemanticRetriever(문장 임베딩 + FAISS)만 통과하는 경로로 정의하고, Hybrid RAG는 BM25와 그 검색기를 병렬로 돌린 뒤 RRF(Reciprocal Rank Fusion, 순위 역수의 합으로 두 순위를 합치는 방식)로 합친다고 적는다. — [UBC-MDS DSCI 575 2025–26](https://github.com/UBC-MDS/DSCI_575_project_li0606_Lukeni)
- **같은 시기 라이브러리 문서도 (a)와 (b)를 다른 함수로 둔다.** LocalMode 문서는 semantic search를 쿼리 임베딩과 저장된 청크 임베딩의 최근접 검색으로 설명하고, semantic chunking은 인접 세그먼트 코사인 유사도가 임계값 아래로 떨어지는 곳에 경계를 두는 별도 절차로 설명한다. Crux의 파일명 `semantic-rag.mdx`는 생산용 RAG 레시피인데, 본문은 밀집 임베딩과 희소(BM25) 임베딩의 hybrid 검색, RRF, 재순위를 함께 쓴다. 파일명만 보면 (a)이고, 적힌 검색 경로는 hybrid다. — [LocalMode RAG](https://localmode.dev/docs/core/rag); [Crux semantic-rag.mdx](https://github.com/use-crux/crux/blob/main/apps/docs/content/docs/cookbook/rag/semantic-rag.mdx)

### Inferences

- 구현자가 2025–2026에 “semantic RAG”라고만 말하면, 먼저 물을 대상은 청크 경계가 아니라 쿼리 시점의 밀집 최근접 검색이다. semantic chunking을 뜻하면 라이브러리·글이 `SemanticSplitter`, breakpoint, percentile이라는 단어를 따로 쓴다.
- MS-RAG, LiteSemRAG, SemFlowRAG를 “semantic RAG 구현”의 명세로 받으면 그래프 추출·커뮤니티·방향 PageRank까지 범위가 넘어간다. 이름 유사성만으로 묶으면 안 된다.

### Gaps

- “semantic RAG” 구의 2025–2026 용례를 코퍼스 빈도로 세지 않았다. 위의 구현 글·라이브러리 문서·논문 제목이 확인된 용례다.
- Lewis 2020 PDF를 이 조사에서 다시 열지는 않았다. 아키텍처 한 줄은 arXiv 초록 식별정보와, Edge·Günther가 Lewis 2020을 정준 RAG로 인용하는 방식에 의존한다.

## 이웃 방법이 고치려던 검색 실패, 추가 비용, 남은 실패

각 항목은 검색 또는 청킹 메커니즘만 다룬다. “고급 RAG”로 합치지 않는다.

### Takeaway

고정 청크 + 밀집 top-k가 실패하는 지점이 방법마다 다르다. 어휘 불일치, 청크가 문장을 자르거나 주제를 섞는 문제, 청크가 문서 맥락을 잃는 문제, 한 구절에 없는 문서 전체 질문, 한 번에 검색이 끝나지 않는 질문이 서로 다른 인덱스와 추가 모델 호출을 요구한다. 뒤의 방법은 앞 방법의 실패를 자동으로 덮지 않는다.

### Cited Findings

**BM25·희소 검색 (2024 이전 기법, 이후에도 비교 기준)**

- BM25는 용어 빈도 기반 희소 검색기다. Gao 서베이는 희소 인코더로 BM25를, 밀집 검색기와 대비한다. RAPTOR 실험도 BM25를 청크 검색 베이스라인으로 둔다. — [Gao et al.](https://arxiv.org/abs/2312.10997); [Sarthi et al., RAPTOR, arXiv:2401.18059](https://arxiv.org/abs/2401.18059)
- 고치려던 문제: 정확한 용어, 희귀 개체. Gao는 희소 검색이 밀집 검색의 제로샷을 보강하고, 희귀 개체가 들어 있는 쿼리에서 밀집 검색을 돕는다 고 요약한다. — [Gao et al., III-D1](https://arxiv.org/abs/2312.10997)
- 추가 인덱스: 역색인. 쿼리 시점 신경망 호출은 없다.
- 실패: 쿼리와 문서가 같은 표면 단어를 쓰지 않으면 유사어·의역을 놓친다. 이 공백이 밀집 검색이 맡은 자리다. Gao의 Naive RAG 정의 자체가 그 유사도 검색이다. — [Gao et al.](https://arxiv.org/abs/2312.10997)

**고정 크기 청크 + 밀집 top-k (Gao의 Naive RAG)**

- 메커니즘: 토큰 수(서베이 예: 100, 256, 512)로 자르고 청크마다 임베딩 하나, 쿼리 임베딩과 코사인 등 유사도로 상위 K. — [Gao et al., 청킹 절](https://arxiv.org/abs/2312.10997)
- 고치려던 문제: LLM 파라메트릭 기억의 환각·지식 갱신. 외부 텍스트를 검색해 생성에 붙인다. — [Gao et al.](https://arxiv.org/abs/2312.10997); [Edge et al.](https://arxiv.org/abs/2404.16130)
- 추가 호출: 색인 때 청크당 임베딩 1회. 쿼리 때 쿼리 임베딩 1회와 최근접 탐색.
- 실패: 큰 청크는 잡음이 늘고, 작은 청크는 문맥이 부족하며, 고정 절단은 문장 한가운데를 자른다. 검색은 정밀도·재현을 함께 놓친다. 긴 컨텍스트는 “lost in the middle”(중간 내용을 모델이 못 보는 현상)을 만든다. 코퍼스 전체 주제처럼 한 구절에 답이 없는 질문에는 vector RAG가 맞지 않는다. — [Gao et al.](https://arxiv.org/abs/2312.10997); [Edge et al.](https://arxiv.org/abs/2404.16130)

**재귀 문자 분할 (RecursiveCharacterTextSplitter)**

- 메커니즘: 의미 임베딩 없이 구분자 우선순위로 최대 길이 이하가 될 때까지 자른다. LangChain 기본 구분자는 `["\n\n", "\n", " ", ""]`다. — [Chroma, Smith & Troynikov, 2024-07-03](https://www.trychroma.com/research/evaluating-chunking)
- 고치려던 문제: 고정 토큰 절단이 문단·문장을 무시하는 것. 위쪽 구분자를 먼저 시도해 구조 경계에 붙이려 한다.
- 추가 호출: 임베딩은 최종 청크에만. 경계 결정에는 모델 호출이 없다.
- 실패: **(2024 이전)** Chroma는 기본 구분자만 쓰면 매우 짧은 청크가 나와 `TokenTextSplitter`보다 나빴고, 공정 비교를 위해 `["\n\n", "\n", ".", "?", "!", " ", ""]`로 바꿨다고 적는다. 의미 전환이 마침표·줄바꿈과 어긋나면 여전히 주제 중간을 자른다. — [Chroma](https://www.trychroma.com/research/evaluating-chunking)

**Hybrid (BM25 + 밀집)**

- 메커니즘: 희소 순위와 밀집 순위를 따로 만든 뒤 합친다. 2025–2026 라이브러리 레시피(Crux, UBC 과제)는 합치는 규칙으로 RRF를 적는다. Gao는 구현 공식이 아니라 희소·밀집이 서로 다른 관련성 특징을 잡는다고 적는다. — [Crux semantic-rag.mdx](https://github.com/use-crux/crux/blob/main/apps/docs/content/docs/cookbook/rag/semantic-rag.mdx); [UBC 과제](https://github.com/UBC-MDS/DSCI_575_project_li0606_Lukeni); [Gao et al.](https://arxiv.org/abs/2312.10997)
- 고치려던 문제: 밀집만 쓰면 희귀 개체·정확한 용어를 놓치고, BM25만 쓰면 의역을 놓친다.
- 추가 인덱스: 역색인 + 벡터 인덱스. 쿼리 때 검색 두 번과 융합. 임베딩 모델은 밀집 쪽에만.
- 측정: **(2024 이전)** Anthropic은 시험한 조합에 대해 “임베딩+BM25가 임베딩 단독보다 낫다”를 결론 1번으로 둔다. 절대 수치는 아래 Contextual Retrieval 절의 실패율이다. — [Anthropic, 2024-09-19](https://www.anthropic.com/research/contextual-retrieval)
- 실패: 두 검색기가 모두 놓친 문서는 융합으로 생기지 않는다. 인덱스 두 개를 유지해야 한다. 융합이 청크 경계나 문서 밖 지시 표현(“이 회사”)을 고치지는 않는다.

**HyDE (Hypothetical Document Embeddings, 가상 문서 임베딩)**

- 메커니즘: 쿼리를 바로 임베딩하지 않는다. 지시 따르기 LM이 가상의 문서를 만들고, 비지도 대조 인코더가 그 문서를 임베딩하며, 그 벡터 근처의 실제 코퍼스 문서를 가져온다. 가상 문서는 틀려도 되고, 인코더의 밀집 병목이 환각을 걸러 실제 문서에 접지한다는 것이 논문의 주장이다. ACL 2023. — [Gao, Ma, Lin, Callan, ACL 2023](https://aclanthology.org/2023.acl-long.99/)
- 고치려던 문제: 관련성 레이블이 없을 때 제로샷 밀집 검색이 쿼리-문서 임베딩을 잘 맞추지 못하는 것. 검색을 질문↔문서가 아니라 가상 답↔실제 문서 유사도로 바꾼다.
- 추가 호출: 쿼리마다 LLM 생성 후 임베딩. Haystack 문서는 실무 구현으로 가상 문서를 여러 번(설명상 다섯 번) 만들어 임베딩을 평균한다고 적는다. 논문 초록의 설명은 문서 생성 후 인코딩이다. 횟수는 구현마다 다르다. — [Haystack HyDE](https://docs.haystack.deepset.ai/docs/hypothetical-document-embeddings-hyde)
- 실패: 가상 문서의 관련성 패턴이 틀리면 엉뚱한 이웃을 검색한다. 논문은 사실 오류가 병목에서 걸러진다고 하나, 이는 정확한 식별자나 코퍼스에 없는 문체를 보장하지 않는다. 색인·청크 경계는 그대로다. 쿼리 지연이 LLM 1회 이상 늘어난다.

**재순위 / 2단계 검색**

- 메커니즘: 1단계가 후보를 넓게 가져온 뒤, 두 번째 모델이 쿼리 대비 순서를 다시 매겨 상위만 LLM에 넘긴다. Gao는 규칙(다양성, 관련성, MRR) 또는 모델(BERT 계열, Cohere rerank, bge-reranker, GPT)을 든다. — [Gao et al., 재순위 절](https://arxiv.org/abs/2312.10997)
- 고치려던 문제: 1단계 점수만으로는 관련 청크가 앞쪽에 오지 않고, 긴 후보 목록이 생성 품질을 떨어뜨리는 것.
- 추가 호출: 쿼리마다 후보 집합에 대한 재순위 모델 1회. 색인 구조는 1단계 인덱스를 재사용한다.
- 측정: **(2024 이전)** Anthropic 결론은 재순위가 없는 것보다 낫고, 상위 20청크를 모델에 주는 편이 상위 10·5보다 낫다는 것이다. 헤드라인 실패율은 Contextual 절에 있다. — [Anthropic](https://www.anthropic.com/research/contextual-retrieval)
- 실패: 1단계가 후보에 넣지 않은 문서는 재순위가 복구하지 못한다. 재현의 상한은 1단계다.

**Parent-document와 sentence-window (작은 단위로 찾고 큰 단위를 돌려줌)**

- **(2024 이전)** Gao는 Small2Big을, 문장(small)으로 검색하고 앞뒤 문장(big)을 LLM에 주는 방법으로 요약한다. 계층 인덱스는 부모-자식으로 청크를 잇고 노드에 요약을 둔다. — [Gao et al.](https://arxiv.org/abs/2312.10997)
- LlamaIndex `SentenceWindowNodeParser`는 문서를 문장 노드로 나누고, 각 노드 메타데이터에 주변 문장 창을 넣는다. 임베딩·LLM에는 그 메타데이터가 기본으로 보이지 않는다. 검색 뒤 `MetadataReplacementNodePostProcessor`가 문장을 창 텍스트로 바꾼 다음 LLM에 넘긴다. 문서가 말하는 용도는 큰 인덱스에서 더 잘게 찾는 것이다. — [LlamaIndex sentence window](https://developers.llamaindex.ai/python/examples/node_postprocessor/metadatareplacementdemo/); [노드 파서 모듈](https://developers.llamaindex.ai/python/framework/module_guides/loading/node_parsers/modules/)
- 기본 창 크기 문서가 서로 다르다. 메타데이터 교체 노트북 본문은 “기본은 원문장 양옆 5문장”이라고 하고, 같은 페이지 예제 코드는 `window_size=3`이다. 모듈 가이드는 “기본 설정 예”라며 `window_size=3`을 넘긴다. — [metadata replacement 노트북](https://developers.llamaindex.ai/python/examples/node_postprocessor/metadatareplacementdemo/); [모듈 가이드](https://developers.llamaindex.ai/python/framework/module_guides/loading/node_parsers/modules/)
- `HierarchicalNodeParser`는 여러 청크 크기의 계층을 만들고 자식이 부모를 가리킨다. `AutoMergingRetriever`는 자식이 충분히 많이 검색되면 부모로 바꾼다. — [모듈 가이드](https://developers.llamaindex.ai/python/framework/module_guides/loading/node_parsers/modules/)
- 고치려던 문제: 임베딩은 짧은 단위가 뜻에 맞고, 생성은 더 긴 문맥이 필요한 불일치.
- 추가 저장: 문장(또는 자식) 벡터 + 창 또는 부모 텍스트. 쿼리 때 임베딩 검색은 작은 단위, 그 다음 조회·치환이 있다. semantic chunking과 달리 경계 결정에 임베딩 거리를 쓰지 않는다.
- 실패: 창이 고정 이웃이라 절·절 경계를 따르지 않는다. 부모가 너무 크면 컨텍스트를 다시 낭비한다. 이 조사에서 LangChain `ParentDocumentRetriever` 현재 문서 원문을 다시 열지는 않았다.

**Anthropic Contextual Retrieval (2024 이전 발표, 2025 후속은 정성)**

- 메커니즘: 청크를 임베딩·BM25하기 전에, LLM이 문서 전체를 보고 그 청크를 위치시키는 짧은 맥락(보통 50–100토큰)을 청크 앞에 붙인다. Contextual Embeddings와 Contextual BM25가 같은 접두 맥락을 쓴다. 프롬프트는 문서와 청크를 주고 “검색이 잘 되도록 짧은 맥락만 답하라”이다. 모델은 Claude 3 Haiku. — [Anthropic, 2024-09-19](https://www.anthropic.com/research/contextual-retrieval)
- 고치려던 문제: 청크로 자르며 문서 맥락이 빠지는 것. 청크 문장만 보면 어떤 개체·문서 속 주장인지 임베딩과 BM25가 알 수 없다.
- 추가 호출: 색인 때 청크마다 LLM 1회. 쿼리 경로의 검색 횟수는 임베딩±BM25±재순위 구성 그대로다. 프롬프트 캐시로 문서 접두 비용을 줄인다고 적는다.
- **(2024 이전) 연구 포스트 집계, top-20 청크 검색 실패율:** 기준 5.7%. Contextual Embeddings만 3.7%(실패 35% 감소). Contextual Embeddings+Contextual BM25는 2.9%(49% 감소). 거기에 재순위를 더하면 1.9%(67% 감소). — [Anthropic](https://www.anthropic.com/research/contextual-retrieval)
- **수치가 Cookbook 표와 다르다.** Cookbook 표는 Pass@5/10/20이 기준 RAG 80.92/87.15/90.06, Contextual Embeddings 88.12/92.34/94.29, +BM25 hybrid 86.43/93.21/94.99, +재순위 92.15/95.26/97.45다. Pass@20 기준 실패로 환산하면 약 9.94%에서 2.55%로, 연구 포스트의 5.7%→1.9%와 절대율이 같지 않다. Cookbook 서문은 연구 포스트와 같이 “상위 20 실패를 평균 35% 줄였다”를 반복한다. 표의 절대율은 그 집계의 재현이 아니다. 헤드라인은 연구 포스트, 표는 별도 실습 수치로 두는 편이 맞다. — [Claude Cookbook](https://platform.claude.com/cookbook/capabilities-contextual-embeddings-guide)
- 2025 후속: AWS 블로그(2025-06-05)는 Bedrock Knowledge Bases에서 기본 300토큰·20% 겹침과, 같은 고정 분할에 Claude Haiku로 맥락을 붙이는 Lambda를 비교했다. `context_recall`, `context_precision`, `answer_correctness`에서 contextual이 기본 분할보다 나았다고만 하고, 본문에 수치 표는 없다. — [AWS, 2025-06-05](https://aws.amazon.com/blogs/machine-learning/contextual-retrieval-in-anthropic-using-amazon-bedrock-knowledge-bases/)
- 실패: 색인 때 청크 수만큼 LLM 호출이 든다. 맥락 문장이 틀리면 그 오류가 임베딩과 BM25 양쪽에 들어간다. 청크 경계 자체는 고정 분할 그대로다. 코퍼스 전체 요약 질문은 대상이 아니다.

**Late chunking (Jina, 2024 이전 논문)**

- 메커니즘: 긴 문맥 임베딩 모델의 트랜스포머가 문서(또는 가능한 최대 구간)의 모든 토큰을 먼저 인코딩한다. 청크 경계는 그 다음, 평균 풀링 직전에 적용한다. 각 청크 벡터는 자기 토큰 벡터의 평균인데, 그 토큰 벡터는 문서 전체 문맥을 이미 본 상태다. 경계 힌트는 고정 길이, 문장, semantic sentence boundary(LlamaIndex 기본 파라미터) 어느 것이든 쓸 수 있다. 추가 학습은 필수가 아니다. 평균 풀링을 쓰는 긴 문맥 임베딩 모델에 붙는 구조 변경이다. — [Günther et al., arXiv:2409.04701](https://arxiv.org/html/2409.04701v2)
- 고치려던 문제: 청크를 먼저 자르고 따로 임베딩하면 “its”, “the city” 같은 표현이 문서 앞의 개체(예: Berlin)를 잃는다. Contextual Retrieval처럼 텍스트를 이어 붙이지 않고, 토큰 표현 안에 문맥을 남긴다.
- 추가 호출: 색인 때 문장마다 임베딩하는 semantic chunking과 달리, 문서(또는 매크로 청크) 단위로 트랜스포머 1회 후 구간 평균. 모델 조건은 평균 풀링 + 긴 문맥(예: jina-embeddings-v2-small 8192토큰). 문서가 창보다 길면 매크로 청크와 겹침 `ω`를 쓰는 long late chunking이 따로 있다. 메모리 비용은 토큰 수에 따라 커진다고 적는다. — [Günther et al.](https://arxiv.org/html/2409.04701v2)
- 측정 **(2024 이전),** BeIR의 SciFact, NFCorpus, FiQA, TRECCOVID, nDCG@10. 모델 3개×데이터 4개의 평균으로, 문장 경계 naive 대비 late가 상대 3.63%(절대 1.9%p), 고정 경계는 상대 3.46%(절대 1.8%p), semantic sentence boundary는 상대 2.70%(절대 1.5%p)다. 표의 semantic 행 평균은 naive 52.4, late 53.8이다. 청크가 작을 때 이득이 크고, NFCorpus에서는 late가 일관되게 나았다. Needle-8192·Passkey-8192처럼 무관한 긴 글에 짧은 사실을 심은 과제에서는 큰 청크일 때 naive가 더 나을 수 있다. 추가 문맥이 무관하기 때문이다. — [Günther et al., Table 2와 §4.2](https://arxiv.org/html/2409.04701v2)
- Anthropic 방식과의 비교는 가공의 재무 문단 하나에서 코사인 유사도를 본 소규모 예시다. 벤치마크 승패로 인용할 수 있는 수치가 논문 본문 설명에 집계되어 있지 않다. — [Günther et al., §4.5](https://arxiv.org/html/2409.04701v2)
- 실패: 무관한 문맥이 토큰 표현에 섞이면 오히려 손해다. 문맥 창을 넘는 문서는 매크로 청크로 다시 자른다. 경계 품질은 여전히 외부 청커 책임이다. 정확한 용어 불일치는 풀지 않는다.

**RAPTOR (Recursive Abstractive Processing for Tree-Organized Retrieval)**

- 메커니즘: 청크를 임베딩으로 군집하고, 군집을 LLM이 요약한 부모 노드를 만들며, 이를 아래에서 위로 반복해 트리를 만든다. 쿼리 때는 모든 층을 한 층으로 편 뒤(collapsed tree) 쿼리 임베딩과 코사인 유사한 노드를 토큰 상한까지 가져온다. 층별 하향(tree traversal)은 같은 top-k면 층 비율이 질문과 무관하게 고정되어, QASPER 20편 부분집합에서 collapsed tree보다 나빴다. 이후 본실험은 collapsed tree, 최대 2000토큰(대략 상위 20노드)이다. 임베딩은 SBERT. — [Sarthi et al., ICLR 2024, arXiv:2401.18059](https://arxiv.org/abs/2401.18059)
- 고치려던 문제: 짧은 연속 청크 top-k가 책·긴 문서의 담화 구조를 담지 못하는 것. 예로 “신데렐라는 어떻게 해피엔딩에 이르렀나”는 인접 구절 몇 개로 답이 안 된다.
- 추가 인덱스: 잎 청크 벡터 외에 요약 노드 텍스트와 그 임베딩. 색인 때 군집 수만큼 LLM 요약.
- 측정 **(2024 이전):** 초록은 GPT-4와 RAPTOR를 결합하면 QuALITY 최고 성적을 절대 정확도 20% 올린다고 한다. QASPER F1은 GPT-4에서 RAPTOR 55.7%로, DPR보다 2.7점, BM25보다 5.5점 높다. UnifiedQA 3B에서 QuALITY 정확도 62.4%는 DPR 대비 2%p, BM25 대비 5.1%p다. — [Sarthi et al.](https://arxiv.org/abs/2401.18059)
- 실패: 요약 노드는 한 문장에만 있는 세부 사실을 버릴 수 있다. collapsed tree는 모든 노드와 유사도를 계산한다(FAISS로 완화 가능하다고 논문이 적음). 색인 LLM 비용이 청크 검색보다 크다. 어휘 정확 일치 문제는 범위 밖이다.

**GraphRAG / 지식 그래프 RAG**

- 메커니즘 (Edge 등): 텍스트를 청크로 자른 뒤 LLM이 엔티티·관계·주장을 뽑고, Leiden 커뮤니티 탐지로 계층을 만든 다음, 커뮤니티 요약을 아래→위로 미리 생성한다. 글로벌 질문은 커뮤니티 요약마다 부분 답을 만들고(map) 그 부분 답을 다시 요약(reduce)한다. 논문이 말하는 vector RAG(SS)는 청크를 토큰 한도까지 가져와 생성하는 베이스라인이다. — [Edge et al., arXiv:2404.16130](https://arxiv.org/abs/2404.16130)
- Microsoft 문서의 쿼리 모드는 Global(커뮤니티 요약으로 코퍼스 전체 질문), Local(개체 이웃), DRIFT(Local에 커뮤니티 맥락), Basic(일반 top-k 벡터 검색)이다. Basic을 남겨 둔 것은 그래프 경로가 모든 쿼리의 대체재가 아니라는 제품 구분이다. — [GraphRAG docs](https://microsoft.github.io/graphrag/)
- 고치려던 문제: “이 데이터셋의 주요 주제는?”처럼 코퍼스 전체를 보는 질문. 이는 구절 검색이 아니라 query-focused summarization이다. — [Edge et al.](https://arxiv.org/abs/2404.16130)
- 추가 호출: 색인 때 청크마다 추출 LLM, 커뮤니티마다 요약 LLM. 쿼리 때 커뮤니티 수에 비례하는 map-reduce LLM. 팟캐스트 약 100만 토큰(600토큰 청크 1669개, 겹침 100) 인덱싱이 gpt-4-turbo로 281분이었다. — [Edge et al.](https://arxiv.org/abs/2404.16130)
- 측정: 약 100만 토큰대 두 코퍼스, 글로벌 센스메이킹 질문. vector RAG 대비 포괄성 승률은 팟캐스트 72–83%(p<.001), 뉴스 72–80%(p<.001). 다양성 승률은 팟캐스트 75–82%, 뉴스 62–71%. vector RAG는 직접성(directness, 답이 얼마나 짧고 질문에 바로 붙는가)에서 가장 높았다. 저자들은 직접성이 포괄성·다양성과 반대로 움직인다고 본다. — [Edge et al.](https://arxiv.org/abs/2404.16130)
- LazyGraphRAG **(블로그 2024-11-25, 편집 주석 2025-06-06):** 소스 사전 요약을 하지 않고, 쿼리 때 관련성 검사 예산으로 비용을 조절한다. 같은 설정이 글로벌 질문에서 GraphRAG Global Search와 비슷한 답 품질에 쿼리 비용이 700배 이상 낮다고 한다. 2025-06 주석은 Microsoft Discovery와 Azure Local 프리뷰에 들어갔다고 한다. 독립 재현 수치는 이 블로그 밖에 확인하지 않았다. — [Microsoft Research, LazyGraphRAG](https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/)
- 실패: 로컬 사실 질문에서는 vector RAG가 더 직접적인 답을 낸다. 추출이 틀린 엔티티·관계는 그래프 전부에 남는다. 인덱싱 LLM 비용이 작은 코퍼스에는 과하다. 청크 크기 선택은 추출 재현과 비용을 교환한다. 논문은 긴 청크가 앞부분 정보 재현을 떨어뜨린다고 적는다. — [Edge et al.](https://arxiv.org/abs/2404.16130)

**Agentic RAG**

- 메커니즘: 검색 1회 top-k가 아니라, 에이전트가 검색 여부·쿼리·반복·중단을 쿼리 도중에 결정한다. Singh 등 2025는 reflection, planning, tool use, 다중에이전트 협업으로 검색 전략을 동적으로 관리한다고 정의한다. 전통 RAG의 선형 워크플로가 다단계 추론을 못 하는 문제를 대상으로 한다. — [Singh et al., arXiv:2501.09136](https://arxiv.org/html/2501.09136v2)
- 추가 호출: 쿼리마다 LLM 결정 여러 번과 검색 여러 번. 색인 형식은 에이전트가 호출하는 기층 검색기(BM25, 벡터, grep 등)에 종속된다. 에이전트 층이 청크 경계를 바꾸지는 않는다.
- 실패 (Singh 서베이가 적는 한계): 에이전트 간 조정 복잡도, 다중 에이전트의 연산 부담, 쿼리 대량에서 동적 제어가 자원을 압박하는 확장 한계. 서베이는 정확도 헤드라인 수치를 이 정의 절에 제시하지 않는다. — [Singh et al.](https://arxiv.org/html/2501.09136v2)
- 2026 포지션 페이퍼의 작은 대조 실험: 에이전트(GPT-5.4-mini)를 고정하고 기층만 바꿨다. 코퍼스는 BEIR HotpotQA에서 뽑은 Wikipedia 10만 패시지. 조건은 벡터(Qwen3-Embedding-4B), BM25, grep, hybrid, 검색 없음. 데이터는 HotpotQA-distractor와 2WikiMultihopQA 각 200문항, 최대 10턴. 저자 주장으로 에이전트가 루프를 통제하면 BM25, grep, 강한 밀집 검색기가 약 4점 정확도 안에 모이고, grep이 밀집 검색과 경쟁한다. 학회 논문이 아니라 MTRI 포지션 PDF다. 표지 날짜는 없고, 본문이 2026-01 Algolia 글을 인용한다. — [Sun, Wei, Hsieh, MTRI PDF](https://www.dukesun99.link/papers/ir-misses-the-mark.pdf)

### Inferences

- 검색 품질을 바꾸는 축은 따로다. 표면 단어(BM25), 의역(밀집), 쿼리 표현을 문서 문체로 바꾸기(HyDE), 1단계가 가져온 안의 순서(재순위), 검색 단위와 생성 단위의 크기(sentence-window·parent), 청크 문자열에 문서 위치를 붙이기(Contextual Retrieval), 토큰 상태에 문서 문맥을 남기기(late chunking), 여러 규모의 요약 노드(RAPTOR), 코퍼스 단위 요약(GraphRAG), 검색 횟수와 쿼리 재작성(agentic).
- semantic chunking은 이 목록에서 경계 위치만 바꾼다. 쿼리 인코더, 희소 인덱스, 재순위, 요약 트리를 만들지 않는다.

### Gaps

- LangChain `ParentDocumentRetriever` 현재 공식 문서의 기본 파라미터는 확인하지 않았다.
- Hybrid의 융합 공식으로 RRF가 학술 표준인지는 2025–2026 라이브러리 레시피에만 확인했다. Gao 서베이는 RRF를 그 절에서 이름 붙이지 않는다.
- Sun 등 포지션 실험은 피어 리뷰 여부를 확인하지 못했다. 4점 차 주장은 그 PDF의 주장으로만 적는다.
- LazyGraphRAG의 “700배”는 Microsoft 블로그 주장이다. 독립 평가를 찾지 않았다.

## Semantic chunking이 고정·재귀 분할과 다른 점

### Takeaway

바뀌는 것은 쿼리 검색기가 아니라 색인 시 경계다. 문장(또는 문장 창)을 모두 임베딩하고, 인접 거리의 백분위보다 먼 곳만 자른다. 비용은 최종 청크 수가 아니라 문장 수에 가까운 임베딩 호출이다. **(2024 이전)** 이름이 있는 두 평가는 기본 Kamradt 분할이 잘 맞춘 고정·재귀 분할을 일관되게 이기지 않는다고 본다. 데이터와 지표가 달라 숫자끼리 직접 비교하면 안 된다.

### Cited Findings

- 고정 토큰 분할은 위치만 보고 자른다. 재귀 문자 분할은 구분자 목록만 보고 자른다. Semantic chunking은 인접 문장 창 임베딩의 코사인 거리가 그 문서 거리 분포의 백분위를 넘으면 자른다. Kamradt는 95백분위를 유일한 파라미터로 둔다. LlamaIndex 기본도 `breakpoint_percentile_threshold=95`, `buffer_size=1`이다. 거리가 하나뿐인 계산이 아니라, 문서 안 상대 기준이다. — [Kamradt 노트북](https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb); [LlamaIndex 소스](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)
- 상대 임계의 결과: 주제가 거의 안 변해도 가장 먼 약 5% 경계는 잘린다. 반대로 거리가 고르면 청크가 길어진다. Chroma는 이 상대 기준이 큰 코퍼스에서 더 큰 청크로 이어질 수 있다고 적는다. 기본 Kamradt의 평균 청크 길이는 그들의 평가에서 약 660토큰이었다. — [Chroma](https://www.trychroma.com/research/evaluating-chunking)
- 비용: LlamaIndex는 최종 노드가 아니라 문장 그룹마다 `get_text_embedding_batch`를 호출한다. 고정 크기 분할은 청크마다 임베딩 1회다. 문장 수가 청크 수보다 많으면 색인 임베딩 호출이 그 배수로 늘어난다. 이 호출은 색인 때 한 번이고, 쿼리 때 반복되지 않는다. Chroma는 방법 사이 소요 시간을 측정하지 않았다고 명시하고, LLM으로 경계를 묻는 변형만 “수십 분”에 이를 수 있다고 적는다. semantic chunking의 달러·지연 수치는 그 보고서에 없다. — [LlamaIndex 소스](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py); [Chroma](https://www.trychroma.com/research/evaluating-chunking)
- **(2024 이전) Chroma, 2024-07-03.** 평가 단위는 문서가 아니라 토큰이다. LLM이 쿼리와 관련 발췌를 만들고, 검색된 청크 토큰과의 재현·정밀도·IoU를 본다. n=5, 임베딩 `text-embedding-3-large`. 기본 Kamradt 재현 83.6±36.8, 정밀도 1.5±1.6, IoU 1.5±1.6. 최대 청크를 맞추려고 임계를 이분 탐색한 변형(KamradtMod, 목표 300, 평균 약 397)은 재현 87.1±31.9. 재귀 분할 200토큰·겹침 0은 재현 88.1±30.1, 정밀도 7.0±5.6, IoU 6.9±5.6. 그들의 ClusterSemanticChunker(최대 400, 평균 약 182) 재현 91.3±25.4. LLM 청커(GPT-4o) 재현 91.9±26.5. 초록은 전략에 따라 재현이 최대 약 9%p 차이 난다고 요약한다. 기본 Kamradt는 평균 이하이고, 재현이 오른 변형도 평균 청크가 짧아진 상태에서다. 분산이 ±30 안팎이라 평균 차이보다 태스크 편차가 크다. 쿼리 집합은 생성형이다. — [Chroma, 표](https://www.trychroma.com/research/evaluating-chunking)
- **(2024 이전) Qu, Bao, Tu, arXiv:2410.13070.** 제목은 semantic chunking의 계산 비용이 정당한가다. Breakpoint 방식은 인접 문장 임베딩 거리가 임계를 넘으면 자른다. 고정 크기 베이스라인은 문장 개수로 균등 분할한다. 군집 방식은 위치 거리와 코사인 거리를 가중합한다. 과제 세 가지: 문서 검색, 증거 문장 검색, 상위 5청크로 gpt-4o-mini가 생성한 답. BEIR 문서 다수가 너무 짧아, 10문장 미만 문서를 이어 붙여 평균 약 100문장짜리 합성 문서를 만들었다. 결과 요약: 주제가 인위적으로 다양한 이어 붙인 문서에서는 breakpoint semantic이 주제 경계를 지켜 나았고, 문서가 길어 이어 붙인 수가 줄면 그 이득이 줄었다. 이어 붙이지 않은 데이터에서는 고정 크기가 더 나은 경우가 많았다. 증거 검색 5개 데이터 중 3개에서 고정 크기가 최선이었고, 세 청커의 차이는 작았다. 답 생성 BERTScore 차이도 작아 결론을 내기 어렵다고 한다. 저자 결론: 이득이 태스크에 종속이고, 추가 계산 비용을 일관되게 정당화하지 못한다. 문장 임베딩이 문맥을 못 보는 점, 합성 문서의 주제 다양성이 비현실적인 점을 한계로 적는다. 달러·호출 횟수 표는 확인한 본문에 없다. — [Qu et al., arXiv:2410.13070](https://arxiv.org/html/2410.13070v1)
- 두 평가가 충돌하는 방식: Chroma의 기본 Kamradt 토큰 재현 83.6 대 재귀 200의 88.1은 “기본 semantic이 더 나쁘다”에 가깝다. Qu 등은 합성 다중 주제 문서에서 breakpoint가 고정 크기보다 낫고, 실제에 가까운 문서에서는 고정 크기가 낫거나 차이가 작다고 한다. 지표(토큰 재현·IoU 대 문서/증거 F1, BERTScore), 임베딩 모델, 청크 정의가 다르다. 공통으로 말할 수 있는 범위는 “경계만 semantic으로 바꾸는 기본 설정이, 길이를 맞춘 고정·재귀 분할을 실무 문서에서 안정적으로 대체하지 않는다”이다.
- Jina 논문은 semantic sentence boundary를 청크 경계의 한 옵션으로 쓰고, 그 경계 위에서의 이득은 late vs naive 임베딩 순서에서 나온다. semantic 경계 자체의 승패가 아니다. naive semantic 평균 nDCG@10 52.4, 고정 경계 naive 52.2, 문장 경계 naive 52.4로, 그 네 데이터 평균에서는 경계 종류 차이가 작다. — [Günther et al., Table 2](https://arxiv.org/html/2409.04701v2)
- 영어 이외·코드·표: LlamaIndex는 문장 정규식이 주로 영어라고 경고한다. Kamradt 노트북은 표는 요약문을 임베딩하고 원표는 LLM에 넘기는 별도 처리가 필요하다고 적는다. semantic splitter가 표·코드 경계를 이해한다는 측정은 확인하지 않았다. — [LlamaIndex 문서](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/); [Kamradt 노트북](https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb)

### Inferences

- 구현 비용의 본체는 쿼리 지연이 아니라 색인 시 문장 수 비례 임베딩이다. 재임베딩이 잦은 로컬 코퍼스에서는 경계 품질 이득이 작을 때 이 상수가 먼저 보인다. Qu 등의 결론과 방향이 같다. 그들이 달러 수치를 주지는 않았다.
- 95백분위는 “의미가 바뀌는 곳”의 절대 기준이 아니다. 문서마다 상위 5% 거리를 끊는 상대 규칙이다. 청크 길이를 임베딩 모델 한도에 맞추려면 Chroma가 한 것처럼 임계를 길이에 대해 다시 탐색해야 한다.

### Gaps

- 2025–2026에 동일 프로토콜로 semantic chunking 대 재귀 분할을 다시 잰 피어 리뷰 평가는 이 조사에서 찾지 못했다. 최신 정량 비교로 인용할 수 있는 것은 2024-07 Chroma와 2024-10 arXiv:2410.13070이다.
- Qu 등 논문의 최종 학회 게재 여부는 확인하지 못했다. 인용은 arXiv v1 HTML이다.
- 문장당 임베딩 호출이 고정 청크 대비 몇 배인지는 코퍼스 문장 길이에 달리고, 공개 평가가 그 배율을 한 숫자로 주지 않는다.

## 언제 semantic RAG·semantic chunking이 틀린 도구인가

### Takeaway

밀집 최근접이 틀린 경우는 관련성이 표면 문자열·키에 있을 때다. Semantic chunking이 틀린 경우는 문서가 문장 창보다 짧거나, 경계가 이미 구조로 정해져 있을 때다. 코퍼스 전체를 한 질문에 답해야 하면 둘 다 대상이 아니고 GraphRAG류의 요약 인덱스가 그 문제를 위해 만들어졌다.

### Cited Findings

- **짧은 문서.** Qu 등은 BEIR 문서 대부분이 청킹 효과를 보기엔 너무 짧아 이어 붙였다고 적는다. 10문장 미만을 합쳐 평균 약 100문장으로 만든 뒤에서야 breakpoint의 주제 분리 이득이 보였다. 이어 붙이지 않은 쪽에서는 고정 크기가 유리하거나 차이가 작았다. LlamaIndex 구현은 인접 거리를 계산할 수 없으면 문서 전체를 노드 하나로 둔다. 청크보다 짧은 문서에서는 경계 알고리즘이 검색 단위를 바꾸지 않는다. — [Qu et al.](https://arxiv.org/html/2410.13070v1); [LlamaIndex 소스](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)
- **짧은 사실 + 무관한 문맥.** Late chunking 논문은 대부분의 검색 과제가 비교적 짧은 텍스트이고, 무관한 글 속에 짧은 사실을 심은 Needle·Passkey에서는 문서 문맥을 청크 벡터에 섞는 편이 도움이 되지 않는다고 적는다. 같은 구조의 실패가, 문맥 문장을 청크에 붙이는 Contextual Retrieval에도 메커니즘상 해당한다. 다만 Anthropic이 그 실패를 같은 데이터로 측정하지는 않았다. — [Günther et al., §4.2](https://arxiv.org/html/2409.04701v2)
- **정확한 식별자·희귀 개체.** Gao는 희소 검색이 밀집 검색을 희귀 개체 쿼리에서 보강한다고 요약한다. Anthropic의 조합 결론 1번은 임베딩+BM25가 임베딩 단독보다 낫다는 것이다. 밀집 유사도는 철자가 비슷한 서로 다른 식별자를 가깝게 둘 수 있고, BM25·정확한 용어는 그 공백을 메우기 위해 붙는 자리다. semantic chunking은 이 쿼리 시점 불일치를 바꾸지 않는다. — [Gao et al.](https://arxiv.org/abs/2312.10997); [Anthropic](https://www.anthropic.com/research/contextual-retrieval)
- **코드 심볼.** 확인된 2026년 주장은 배포된 코딩 에이전트 기층이 밀집 인덱스가 아니라는 쪽이다. Sun 등은 Claude Code 감사를 근거로 검색 기층이 ripgrep, 파일 순회, 파일 읽기, 웹, 언어 서버라고 적고, 위 10만 패시지 실험에서 grep이 밀집 검색과 경쟁했다고 주장한다. 코드 식별자 벤치마크의 정확도 표는 그 PDF에서 확인하지 않았다. 주장의 범위는 “에이전트가 반복 검색할 수 있으면 기층 종류 차이가 작아진다”이지 “코드에는 BM25가 nDCG로 이긴다”가 아니다. — [Sun, Wei, Hsieh](https://www.dukesun99.link/papers/ir-misses-the-mark.pdf)
- **이미 구조화된 레코드.** Gao의 검색 전 처리는 쿼리에서 개체·키워드를 뽑아 청크 메타데이터로 걸러 탐색 범위를 줄인다. 키가 레코드에 있으면 관련성은 임베딩 거리가 아니라 필드 일치다. 이 조사에서 표·JSON 레코드에 대해 semantic chunking이 고정 분할을 이겼다는 평가는 찾지 못했다. Kamradt은 표를 문장 분할하지 말고 요약 임베딩과 원표를 분리하라고 적는다. — [Gao et al.](https://arxiv.org/abs/2312.10997); [Kamradt 노트북](https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb)
- **아주 작은 코퍼스.** Edge 등은 RAG를, 데이터가 LLM 창에 들어가지 않을 때 관련 부분집합을 가져오는 방법으로 정의한다. 창에 들어가면 그 전제가 사라진다. GraphRAG 인덱싱은 약 100만 토큰에 281분(gpt-4-turbo)이었다. LazyGraphRAG 블로그는 그 사전 요약 비용이 일부 사용에는 막힌다고 보고 쿼리 시점으로 미룬다. Semantic chunking의 비용은 그보다 작지만 문장 수 비례 임베딩이라, 문서가 이미 한 청크면 LlamaIndex 구현은 분할 이득이 없다. — [Edge et al.](https://arxiv.org/abs/2404.16130); [LazyGraphRAG](https://www.microsoft.com/en-us/research/blog/lazygraphrag-setting-a-new-standard-for-quality-and-cost/); [LlamaIndex 소스](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)
- **코퍼스 전체 질문.** 청크 경계를 어떻게 잡아도 vector RAG는 로컬 구절 검색이다. Edge 등은 이 클래스에서 GraphRAG 글로벌 검색이 포괄성·다양성 승률로 vector RAG를 이기고, vector RAG는 더 직접적인 답을 낸다고 측정했다. — [Edge et al.](https://arxiv.org/abs/2404.16130)

### Inferences

- “semantic RAG가 틀리다”를 청킹 문제로 번역하면 안 된다. 식별자·코드 심볼·필드 키는 밀집 검색 (a)의 실패이고, 짧은 단일 주제 문서는 semantic chunking (b)가 경계를 바꿀 재료가 없는 경우다.
- 로컬 지식 도구에서 문서가 이미 제목·경로·식별자로 나뉘어 있으면, 품질을 바꾸는 메커니즘은 임베딩 백분위가 아니라 그 구조 키와, 필요하면 BM25다. 이는 Gao의 메타데이터 필터·희귀 개체 논의에서 따라 나오는 결론이지, 그 서베이가 로컬 노트 앱을 측정했다는 뜻은 아니다.

### Gaps

- 코드 심볼·에러 코드·짧은 식별자만 모은 2025–2026 공개 리더보드 수치는 확인하지 못했다. 희귀 개체에 대한 문장은 Gao 서베이의 요약이다.
- “코퍼스가 N토큰 이하면 검색을 끄라”는 측정 임계값은 찾지 못했다. Edge 등의 전제는 창 초과이지, 작은 코퍼스의 품질 하락 곡선이 아니다.
- 구조화 레코드(이미 필드가 있는 지식 항목) 대 semantic chunking의 직접 비교 실험은 없다.
