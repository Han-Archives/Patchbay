# 시맨틱 RAG 구현 경로

조사일 2026-11-07. 이 노트가 따르는 뜻은, 2026년 현재 라이브러리가 semantic chunking이라고 부르는 분할 뒤에 밀집 벡터 검색을 붙인 파이프라인이다. LlamaIndex 문서가 그 분할을 Greg Kamradt의 임베딩 청킹 튜토리얼에서 가져왔다고 적고, 구현은 문장을 창으로 임베딩한 뒤 이웃 거리의 백분위로 끊는다. 이 조사에서 “Semantic RAG”라는 고유명으로 다른 파이프라인을 정의한 1차 문헌은 찾지 못했다. 이름이 가까운 MS-RAG는 아래 첫 절에 따로 적는다.

모델은 돌리지 않았다. 아래 예시는 원문이며, 코사인 수치는 측정값이 아니다.

## 단계와 입출력 형태

### Takeaway

순서는 적재, 선택적 정제, 문장 단위 시맨틱 분할, 청크 임베딩, 색인, 질의 임베딩, 검색, 선택적 재정렬, 프롬프트, 생성, 인용이다. LlamaIndex에서 분할용 임베딩과 색인용 임베딩은 서로 다른 입력 문자열에 대해 두 번 일어난다. 정본에 가까운 끝단 호출은 `SemanticSplitterNodeParser.get_nodes_from_documents` 다음에 `VectorStoreIndex(nodes)`, `as_query_engine()`, `query()`, `response.source_nodes`다.

### Cited Findings

- LlamaIndex 개발자 문서의 Semantic Chunker 페이지는 고정 길이가 아니라 문장 사이 임베딩 유사도로 끊는다고 정의하고, 출처로 Kamradt 영상 `https://youtu.be/8OJC21T2SL4?t=1933`을 적는다. 같은 페이지의 코드는 `SimpleDirectoryReader(input_files=...).load_data()`로 문서를 읽고, `SemanticSplitterNodeParser(buffer_size=1, breakpoint_percentile_threshold=95, embed_model=embed_model)`을 만든 뒤 `splitter.get_nodes_from_documents(documents)`를 호출한다. 이어서 `VectorStoreIndex(nodes)`, `vector_index.as_query_engine()`, `query_engine.query(...)`, `response.source_nodes`까지 한 페이지에 있다. 페이지에 남은 wget 로그 시각은 2024-01-11이다. — [Semantic Chunker](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/)
- 같은 페이지는 비교용으로 `SentenceSplitter(chunk_size=512)`를 명시적으로 넘긴다. 이 512가 `SentenceSplitter`의 기본값인지는 그 페이지가 말하지 않는다. — [Semantic Chunker](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/)
- FAQ는 `VectorStoreIndex.from_documents(documents)` 뒤 `as_query_engine()`을 보여주고, `similarity_top_k`를 비우면 기본값이 2라고 적는다. 이 FAQ 예시는 시맨틱 파서를 넘기지 않는다. — [LlamaIndex FAQ](https://developers.llamaindex.ai/python/framework/getting_started/faq/index.md)
- 질의 문서는 `query_engine = index.as_query_engine()` 다음에 `query_engine.query(질문 문자열)`을 보여 주고, 응답 합성 모드로 `default`(노드를 차례로 create and refine, 노드마다 LLM 호출), `compact`, `tree_summarize`, `no_text`(검색만 하고 `response.source_nodes`를 남김), `accumulate`를 나열한다. `as_query_engine()`의 `response_mode` 기본 문자열이 무엇인지는 연 페이지에 없었다. — [Querying](https://developers.llamaindex.ai/python/framework/understanding/rag/querying/)
- PDF 인용 예시는 `response.source_nodes`의 각 원소에서 `node.node.get_content()`, `node.node.metadata`, `node.score`를 읽는다. 로더가 넣은 `page_label`, `file_name`이 메타데이터에 남아 있다. — [Get References from PDFs](https://developers.llamaindex.ai/python/examples/citation/pdf_page_reference/)
- `CitationQueryEngine`은 검색된 노드를 다시 쪼개 인용 조각을 만든다. API 레퍼런스는 `citation_chunk_size` 기본 512, `citation_chunk_overlap` 기본 20, 기본 텍스트 분할기는 `SentenceSplitter`라고 적는다. 인용 노드를 만들 때 원본 노드 id와 `start_char_idx` / `end_char_idx`를 비운다. 문서 예시는 `CitationQueryEngine.from_args(index, similarity_top_k=3, citation_chunk_size=512)`다. — [CitationQueryEngine](https://developers.llamaindex.ai/python/examples/query_engine/citation_query_engine/), [Citation API](https://developers.llamaindex.ai/python/framework-api-reference/query_engine/citation/)
- `semantic_splitter.py`의 `build_semantic_nodes_from_documents`는 문서마다 `doc.text`를 문장으로 나누고, 문장 창을 `embed_model.get_text_embedding_batch`로 임베딩하고, 거리를 계산하고, 청크 문자열을 만든 뒤 `build_nodes_from_splits`로 노드를 만든다. 창 임베딩은 노드에 저장되지 않는다. — [semantic_splitter.py](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)
- 임베딩 가이드는 LlamaIndex 기본 유사도를 코사인이라고 하고, 기본 임베딩 모델을 OpenAI `text-embedding-ada-002`라고 적는다. 시맨틱 페이지는 `OpenAIEmbedding()`을 인자 없이 만든다. `OpenAIEmbedding` 생성자의 현재 기본 모델 문자열은 이번 조사에서 클래스 소스를 열지 않아 확인하지 못했다. — [Embeddings](https://developers.llamaindex.ai/python/framework/module_guides/models/embeddings/)
- 재정렬 단계의 2026년 현재 클래스 이름은 연 문서에 없었다.
- 정제 단계도 `SemanticSplitterNodeParser` 인자로 존재하지 않는다. 분할기는 받은 문자열을 그대로 문장 분리한다.
- “Semantic RAG” 검색에서 이름이 가까운 1차 문헌은 MS-RAG다. ACL 2025 초록은 색인 때 청크, 관계, 엔티티 세 수준의 색인을 만들고, 검색 때 LLM 엔티티 추출 대신 mix recall을 쓰며, multi-semantic rerank로 결과를 거른다고 정의한다. 검색 효과가 기존 방법보다 약 10–30% 높았다는 주장은 그 초록의 주장이다. — [MS-RAG](https://aclanthology.org/2025.emnlp-main.1151/)

단계별 형태는 위 소스에서 확인한 호출을 그대로 옮긴 것이다.

| 단계 | 입력 | 출력 |
| --- | --- | --- |
| 적재 | 파일 경로 | `Document` 리스트. 각 원소는 `text: str`와 로더 메타데이터 |
| 정제 | 원문 `str` | 정제된 `str`. 라이브러리 단계가 아니다. 문장 분리 전에 한다 |
| 시맨틱 분할 | `Document.text` | 청크 `str` 리스트, 이어서 `TextNode` 리스트. 노드 텍스트는 창이 아니라 원문 문장을 이어 붙인 청크다 |
| 창 임베딩 | 문장 창 `str`, 문서당 문장 수만큼 | 분할 계산용 벡터. 색인에 남지 않는다 |
| 청크 임베딩 | 노드 본문 `str` | 고정 길이 `list[float]`. 질의와 같은 모델, 같은 차원, 같은 태스크 접두사 |
| 색인 | 노드 본문, 벡터, 메타데이터 | 벡터 스토어의 행. 검색은 벡터와 `k`를 받아 id, 점수, 본문, 메타데이터를 돌려준다 |
| 질의 | 질문 `str` | 질문 벡터 하나 |
| 검색 | 질문 벡터, `k` | 상위 `k`개 `NodeWithScore`. FAQ가 적은 기본 `k`는 2 |
| 재정렬 | 질문과 상위 `k`개 본문 | 순서가 바뀐 더 짧은 목록. 이번 조사에서 클래스 이름은 확인하지 못했다 |
| 프롬프트 | 질문, 정렬된 청크 본문, 인용 지시 | 메시지 리스트 |
| 생성 | 그 프롬프트 | 답 문자열. `no_text`면 생성 없이 `source_nodes`만 |
| 인용 | `source_nodes`의 본문, 메타데이터, 점수. 또는 `CitationQueryEngine`이 다시 자른 조각 | 답 안의 출처 표시와 노드 목록 |

### Inferences

- 엔지니어가 맞출 현재 호출은 시맨틱 페이지의 `VectorStoreIndex(nodes)`다. FAQ의 `from_documents`는 커스텀 파서 없는 입문 경로라, 그 호출만 쓰면 방금 만든 시맨틱 노드가 기본 분할로 다시 잘릴 수 있다. `from_documents`에 파서를 넘기는 2026-11-07 현재 키워드 이름은 연 페이지에 없었다.
- 창 임베딩과 청크 임베딩을 한 번의 계산으로 재사용할 수 없다. 창은 이웃 문장을 포함하고, 색인 본문은 청크 원문이다.
- `CitationQueryEngine`의 기본 512자 재분할은 시맨틱 청크를 인용 단계에서 다시 자른다. 검색 단위와 인용 단위가 같아야 하면 `source_nodes`를 그대로 인용하는 쪽이 그 클래스의 기본 동작과 맞다.
- MS-RAG는 이 노트의 파이프라인이 아니다. 그래프의 관계·엔티티 색인과 mix recall이 추가된다.

### Gaps

- `OpenAIEmbedding()`의 2026-11-07 기본 모델 id는 클래스 소스를 열지 못했다. 가이드의 `text-embedding-ada-002` 문장이 현재 생성자 기본값과 같은지는 미확인이다.
- `as_query_engine()`의 `response_mode` 기본값, 재정렬 클래스 이름, 정제 API는 연 문서에 없었다.
- MS-RAG 논문 본문의 알고리즘 세부(색인 스키마, mix recall 절차)는 초록만 열었다.

## 시맨틱 분할이 코드에서 하는 일

### Takeaway

LlamaIndex `SemanticSplitterNodeParser`는 명제 추출이 아니라 문장 분할이다. 기본 `buffer_size` 1은 각 문장과 앞뒤 한 문장을 이어 임베딩하고, 이웃 창의 코사인 거리 `1 - cosine`이 그 문서 거리 목록의 `breakpoint_percentile_threshold` 백분위보다 클 때만 끊는다. 기본 백분위는 95다. 필드 설명의 “1이면 문장을 따로 본다”는 문장과 루프는 어긋난다. LangChain의 대응 클래스는 2026-05-22에 유지 중단된 `langchain-experimental`의 `SemanticChunker`이고, 2026-11-07에 `langchain` master의 `semantic.py`는 없었다.

### Cited Findings

LlamaIndex 소스(`main`, 2026-11-07에 raw를 열람)의 순서는 다음과 같다. — [semantic_splitter.py](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)

1. 문장 분리. `sentence_splitter` 기본 팩토리는 `split_by_sentence_tokenizer`다. 그 함수는 NLTK Punkt의 `span_tokenize`로 구간을 잡고, 각 문장 문자열을 다음 구간의 시작까지 잘라 원문의 공백을 문장 문자열 안에 남긴다. — [utils.py](https://github.com/run-llama/llama_index/blob/7fd33e00/llama-index-core/llama_index/core/node_parser/text/utils.py)
2. 창 조립. 인덱스 `i`의 `combined_sentence`는 `[i - buffer_size, i)`와 문장 `i`와 `[i + 1, i + 1 + buffer_size)`를 범위 안에서 이어 붙인다. `buffer_size=1`이면 끝부분만 잘린 세 문장 창이다. `buffer_size=0`이면 범위가 비어 문장 자체만 남는다.
3. 창 임베딩. `get_text_embedding_batch`에 창 문자열 목록을 넣는다.
4. 이웃 거리. `embed_model.similarity`의 기본 모드는 코사인이다. 구현은 내적을 두 노름의 곱으로 나눈다. 분할기는 `mode`를 넘기지 않는다. 거리는 `1 - similarity`다. — [base.py](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/base/embeddings/base.py)
5. 임계값. 거리 목록이 비어 있지 않으면 `np.percentile(distances, breakpoint_percentile_threshold)`. 끊는 인덱스는 `distance > threshold`인 위치만이다. 같으면 끊지 않는다.
6. 청크 조립. 끊긴 인덱스 `index`에 대해 `sentences[start:index+1]`의 원문 `sentence`를 `"".join`한다. 창 텍스트는 청크에 들어가지 않는다. Punkt 경로가 공백을 문장에 포함하므로 기본 경로에서는 단어가 붙지 않는다. 거리를 만들지 못한 매우 짧은 문서는 문장들을 `" ".join`한 노드 하나다.

파라미터는 소스의 `Field`와 `from_defaults`에 있다.

- `buffer_size` 기본 1. 설명 문자열은 “1이면 각 문장을 개별적으로 보고, 1보다 크면 문장을 묶는다”이다. 루프는 1에서도 앞뒤를 포함한다. 값을 키우면 이웃 창이 더 많은 문장을 공유해 거리 곡선이 완만해진다. 값을 0에 두면 임베딩 입력이 문장 하나가 된다. 청크를 붙이는 단계에는 `buffer_size`가 없다.
- `breakpoint_percentile_threshold` 기본 95. 설명은 “코사인 비유사 백분위를 넘어야 노드를 나누며, 숫자가 작을수록 노드가 많아진다”이다. 100이면 임계값이 최댓값이고 `>` 비교라 끊김이 0이다. 그 문서는 청크 하나가 된다.
- `embed_model`은 모델 필드에서 필수다. `from_defaults(embed_model=None)`은 `llama_index.embeddings.openai.OpenAIEmbedding`을 가져오고, 패키지가 없으면 `pip install llama-index-embeddings-openai`를 요구하는 `ImportError`를 낸다.
- `from_defaults`의 다른 기본값: `breakpoint_percentile_threshold=95`, `buffer_size=1`, `original_text_metadata_key="original_text"`, `include_metadata=True`, `include_prev_next_rel=True`.
- 개발자 문서의 주의는 “정규식은 주로 영어 문장에 동작한다”와 “백분위는 조정이 필요할 수 있다”이다. 2026-11-07에 연 `main` 소스는 정규식이 아니라 Punkt다. 문서 문장과 소스가 다르다. — [Node Parser Modules](https://developers.llamaindex.ai/python/framework/module_guides/loading/node_parsers/modules/)
- 절대 코사인 컷(예: 0.5) 파라미터는 이 클래스에 없다. 임계값은 그 문서의 거리 분포에서 나온 백분위다.

LangChain 쪽.

- 2026-05-22 이슈 #87은 `langchain-experimental`을 즉시 유지 중단한다고 말한다. 마지막 릴리스는 2025년 12월이고 새 기능을 받지 않았다고 적는다. 저장소 README는 유지 중단과 아카이브를 표시한다. — [이슈 #87](https://github.com/langchain-ai/langchain-experimental/issues/87), [저장소](https://github.com/langchain-ai/langchain-experimental/)
- 2026-03-08, 메인테이너는 `SemanticChunker`를 `langchain-text-splitters`에 넣지 말고 별도 패키지로 내라고 이슈 #35553을 닫았다. — [이슈 #35553](https://github.com/langchain-ai/langchain/issues/35553)
- 2026-11-07에 `https://raw.githubusercontent.com/langchain-ai/langchain/master/libs/text-splitters/langchain_text_splitters/semantic.py`는 404였다. 현재 공식 텍스트 스플리터 트리에서 이 파일을 확인하지 못했다.
- 아카이브 쪽 소스로 검색에 잡힌 커밋 `a6c66481`의 `SemanticChunker.__init__` 기본값은 `buffer_size=1`, `add_start_index=False`, `breakpoint_threshold_type="percentile"`, `breakpoint_threshold_amount=None`, `number_of_chunks=None`, `sentence_split_regex=r"(?<=[.?!])\s+"`, `min_chunk_size=None`이다. `breakpoint_threshold_amount`가 `None`이면 타입별 기본값은 percentile 95, standard_deviation 3, interquartile 1.5, gradient 95다. percentile은 `np.percentile`. standard_deviation은 평균 + 배수 × 표준편차. interquartile는 평균 + 배수 × IQR. gradient는 거리의 `np.gradient`에 대한 백분위다. — [text_splitter.py @ a6c66481](https://github.com/langchain-ai/langchain-experimental/blob/a6c66481ee56b38166b3daeea7eb767eac92146b/libs/experimental/langchain_experimental/text_splitter.py)
- 2026-10-22 가이드는 같은 기본값과 문장 정규식을 반복하고, 백분위를 낮추면 청크가 늘어난다고 적는다. `number_of_chunks`로 목표 개수에서 임계값을 역산할 수 있다고 적는다. 이 가이드는 2차 문헌이다. 아카이브 파일 전체를 2026-11-07에 다시 열지는 못했다. — [Semantic Chunking for RAG](https://www.rapidfire.ai/learn/semantic-chunking)
- 그 가이드는 LangChain·LlamaIndex·Bedrock 관리형 시맨틱 청킹이 같은 여섯 단계(문장, 이웃 창, 임베딩, 이웃 거리, 임계값, 병합)를 따른다고 요약한다. Bedrock 파라미터는 AWS 문서를 열지 않아 여기 적지 않는다.

### Inferences

- 기본 95와 `>`의 조합은 “주제 수만큼 자른다”가 아니라 “이 문서에서 유난히 큰 거리만 자른다”이다. 문장 쌍이 적으면 95 백분위는 최댓값 옆에 붙고, 끊김은 0개 또는 1개에 가깝다.
- `buffer_size`를 키우는 효과는 출력 청크를 억지로 합치는 것이 아니라 거리 신호를 평활하는 것이다. 청크가 문장 단위로 잘게 쪼개지는 직접 원인은 낮은 백분위다.
- 공백을 제거해 돌려주는 커스텀 `sentence_splitter`를 넣으면 `"".join`이 단어를 붙인다. 기본 Punkt 경로는 구간을 다음 시작까지 잡아 그 문제를 피한다.
- 2026-11-07에 새 코드가 기대야 할 LangChain 경로는 공식 패키지에 없다. 쓸 거면 아카이브된 `langchain_experimental.text_splitter.SemanticChunker`를 고정하거나, 그 모듈을 자기 저장소로 복사하는 쪽이다. import가 오늘 설치에서 성공하는지는 실행하지 않았다.

### Gaps

- `globals_helper.punkt_tokenizer`가 어떤 언어 모델인지는 그 파일까지 열지 못했다. 문서의 영어 주의와 소스의 Punkt가 동시에 있으므로, 한국어 문장 경계는 미검증이다.
- LangChain 분할 루프가 `>`인지 `>=`인지는 `a6c66481` 발췌에 없었다.
- 명제 단위 분할 라이브러리의 2026년 API는 찾지 않았다. 연 구현은 문장이다.
- Bedrock 시맨틱 청킹의 파라미터는 1차 문서를 열지 못했다.

## 짧은 예시

### Takeaway

아래 원문 175단어에서 고정 200토큰 창은 가마 문장의 후반이나 버스 문장의 초반에 떨어질 가능성이 크고, 그 위치는 토크나이저마다 달라 여기서 확정하지 않는다. 시맨틱 분할의 후보 경계는 “reclaim bucket.” 다음의 “The evening bus”다. 그 경계가 기본 95에서 실제로 끊기는지는 열 개의 거리 중 최댓값 근처의 백분위와 `>` 비교에 달리고, 짧은 글에서는 문서 전체가 청크 하나로 남기 쉽다.

### Cited Findings

예시는 이 노트를 위해 쓴 원문이다. 저작권 있는 책 문장을 쓰지 않았다. 공백 기준 단어 수는 2026-11-07에 로컬에서 `str.split()`으로 세어 175다. 토크나이저는 돌리지 않았다.

문단 1, 점토.

The Saturday clay studio opens at nine. Students start with a bag of stoneware and a bucket of water. Wedging the clay removes pockets of air before it ever touches the wheel. The morning group throws small bowls, then sets them on a board to dry until the walls are firm enough to trim.

문단 2, 같은 공방의 가마.

The kiln is a separate job that still belongs to the same workshop. We load bisque on Friday night and fire to cone six, holding the last hour so the glaze melts evenly. The shelves must stay level, the cones must be visible through the spy hole, and nobody opens the door until the pyrometer reads below two hundred degrees, because a rushed cool-down cracks the glaze and sends a week of bowls back to the reclaim bucket.

문단 3, 버스.

The evening bus is a different matter. Route twelve leaves the harbor at six fifteen and again at seven. It stops at the mill, then at the hall where the studio rents a room. Bring coins, since the driver does not make change.

같은 정규식 `r"(?<=[.?!])\s+"`로 나누면 문장 11개, 이웃 거리 10개다. 단어 누적은 가마의 긴 문장(선반, 콘, 파이로미터, 서랭)이 132번째 단어에서 끝나고, 그 다음 문장 “The evening bus is a different matter.”가 139번째 단어에서 끝난다. 200토큰은 영어 산문에서 대략 130–170단어 자리다. 그 구간은 긴 가마 문장의 후반에서 첫 버스 문장까지다. 정확한 오프셋은 토크나이저에 따라 이 구간 안에서 움직인다.

고정 창은 이 구간에서 두 가지 중 하나를 한다. 긴 가마 문장을 반으로 갈라, “cone six까지 굽고 마지막 한 시간을 유지한다”와 “문이 뜨거울 때 열면 유약이 갈라진다”를 다른 청크에 두거나, 서랭 경고의 끝에 버스 출발 시각을 붙인다. 어느 쪽이든 토큰 계수만 보고 주제 경계를 고르지 않는다.

시맨틱 후보는 문장 경계 하나다. 점토, 물레, 가마, 서랭은 한 공방 이야기다. 이웃 창의 임베딩은 이 구간에서 같은 주제에 머물 것으로 보는 것이 맞다. “reclaim bucket.”과 “The evening bus” 사이의 창은 공방 작업에서 배차 시각으로 바뀐다. 이 짧은 글에서 그 쌍이 가장 큰 주제 전환이다. 수치는 없다.

기본 95를 이 10개 거리에 적용하면 임계값은 가장 큰 거리 옆에 놓인다. 코드는 그 값보다 큰 거리만 자른다. 가장 큰 거리가 보간된 백분위와 같으면 끊김은 0이고, 175단어 전체가 노드 하나다. 그때 고정 200토큰 분할이 문장 한가운데를 자르는 바로 그 문서가, 시맨틱 분할에서는 통째로 남는다.

2026-10-22 가이드는 자기 실험으로, 세 주제의 짧은 문서에서 LangChain 기본 설정이 두 주제 전환을 모두 놓쳤다고 적는다. 임베딩은 `all-MiniLM-L6-v2`였다. 같은 글은 `buffer_size=0`과 80 백분위에서 네 개의 갭이 임계값을 넘었고, 그중 둘이 실제 주제 경계, 둘이 같은 절 내부였다고 적는다. 재현하지 않았다. — [Semantic Chunking for RAG](https://www.rapidfire.ai/learn/semantic-chunking)

### Inferences

- 이 예시에서 조정한다면 백분위를 95보다 낮춰 가장 큰 갭 하나가 `>`를 통과하게 만드는 쪽이다. 얼마로 낮출지는 거리 목록을 찍어 보기 전에는 정할 수 없다. 0에 가깝게 낮추면 11문장이 거의 그대로 11청크가 된다.
- `buffer_size=1`이면 “The evening bus” 창에 앞 가마 문장의 끝이 섞이고, 직전 창에는 버스 문장의 시작이 섞인다. 전환이 한 쌍의 거리에서 완만해진다. 짧은 글에서 기본 버퍼와 기본 95를 같이 쓰면 주제 하나를 놓치기 쉽다.
- 공식 튜토리얼이 보여주는 긴 수필과 이 예시는 분포가 다르다. 문장 쌍이 수백 개면 95 백분위도 여러 끊김을 만든다. 짧은 메모에 같은 기본값을 쓰면 안 된다.

### Gaps

- 이 원문에 대한 측정된 코사인, 백분위 수치, 토큰 오프셋은 없다.
- 가이드의 18문장 실험 원문과 거리 표는 그 페이지의 “도식이며 측정값이 아니다”라는 주의가 붙어 있어, 여기 숫자로 가져오지 않았다.

## 로컬 우선 임베딩과 벡터 저장소

### Takeaway

2026-11-07에 모델 카드가 살아있는 로컬 선택지는 `nomic-embed-text-v1.5`, `BAAI/bge-m3`, EmbeddingGemma, `google/embeddinggemma-2`다. 넷 다 차원이 다르거나 자를 수 있고, 앞의 둘과 EmbeddingGemma 2는 카드상 8K 전후, EmbeddingGemma 1은 2K다. 모델을 바꾸거나 차원·접두사·절단 길이를 바꾸면 저장된 벡터를 전부 다시 계산한다. LanceDB는 차원이 바뀌면 컬럼을 제자리에서 캐스트하지 못하는 경우가 문서에 있다.

### Cited Findings

`nomic-ai/nomic-embed-text-v1.5` 모델 카드는 시퀀스 길이 8192, 기본 차원 768, Matryoshka로 512, 256, 128, 64를 적는다. 카드의 MTEB는 768에서 62.28, 512에서 61.96, 256에서 61.04, 128에서 59.34, 64에서 56.10이다. RAG에서는 문서에 `search_document: `, 질의에 `search_query: `를 붙이라고 한다. `sentence-transformers`로 로컬 로드하는 코드가 카드에 있다. Nomic 클라이언트 `embed.text`의 `inference_mode` 기본값은 `remote`이고, `local`을 고를 수 있다고 플랫폼 문서가 적는다. 원격 모드는 사설 코퍼스를 밖으로 보낸다. — [nomic-embed-text-v1.5](https://huggingface.co/nomic-ai/nomic-embed-text-v1.5), [Generate Embeddings](https://docs.nomic.ai/atlas/python-api/generate-embeddings)

`BAAI/bge-m3` 모델 카드 표는 차원 1024, 시퀀스 8192, 밀집·희소·다중벡터를 한 모델로 한다고 적는다. 100개 이상 언어, 짧은 문장부터 8192토큰 문서까지를 카드 본문이 말한다. 연 발췌에는 필수 태스크 접두사가 없었다. — [BAAI/bge-m3](https://huggingface.co/BAAI/bge-m3)

EmbeddingGemma 모델 카드(Last updated 2025-09-25 UTC)는 300M, 입력 최대 2K, 출력 768, MRL로 512, 256, 128을 적는다. 검색 질의 프롬프트는 `task: search result | query: {content}`, 문서 프롬프트는 `title: {title | "none"} | text: {content}`다. 다국어 100개 이상, 온디바이스를 목적으로 한다고 적는다. MTEB 다국어 v2 과제 평균은 768에서 61.15, 128에서 58.23이다. — [EmbeddingGemma model card](https://ai.google.dev/gemma/docs/embeddinggemma/model_card)

`google/embeddinggemma-2` 카드는 이와 다른 모델이다. 전체 740M, 텍스트만 로드하면 270M, 네이티브 768, MRL 128·256·512, 컨텍스트 8192, 텍스트·이미지·영상·오디오를 한 공간에 둔다. 검색은 `prompt_name="SearchQuery"`와 `prompt_name="Document"`다. `Document`는 `title: none`을 붙이고, 제목이 있으면 `title: {title} | text: {document}`를 직접 만들어야 한다고 적는다. 접두사를 빼도 동작은 하나 정밀도가 떨어진다고 적는다. 절단 뒤에는 L2 재정규화가 필요하고, 건너뛰면 점수는 그럴듯한데 순위가 조용히 나빠진다고 적는다. 768 질의와 128 코퍼스는 비교할 수 없다고 적는다. 다국어 MTEB 과제 평균은 768에서 61.36으로, 카드가 비교한 EmbeddingGemma 1의 61.15와 거의 같다. 코드 MTEB는 68.76에서 78.68로 올라간다. — [google/embeddinggemma-2](https://huggingface.co/google/embeddinggemma-2)

2026-11-02 측정 글은 Ollama 0.34.0에서 `nomic-embed-text`, `bge-m3`, `embeddinggemma`를 당겼다고 적는다. 그 글의 표는 bge-m3 1024차원·파일 1.16GB·컨텍스트 8192, nomic 768차원·0.27GB·컨텍스트 2048, embeddinggemma 768차원·0.62GB·컨텍스트 2048이다. 같은 글은 Ollama `/api/embed`가 긴 입력을 기본으로 잘라 실패하지 않는다고 2026-11-02에 확인했다고 적는다. nomic의 2048은 Hugging Face 카드의 8192와 다르다. Ollama 패키지 한도와 모델 카드 한도를 같은 숫자로 두면 안 된다. 이 글은 2차 문헌이다. — [Best Local Embedding Model for Spanish, Measured](https://vorluxai.com/en/blog/best-local-embedding-model-spanish-measured-en/)

LanceDB 스키마 문서는 임베딩 차원이 바뀌는 일을 보통 있는 일로 적는다. TypeScript와 Rust에서는 `FixedSizeList` 차원 변경(문서의 예 384에서 1024)이 제자리 캐스트가 아니다. 새 컬럼을 만들고, 옛 컬럼을 지우고, 이름을 되돌리라고 한다. 파이썬 예시는 호환되는 경우 `alter_columns`로 리스트 타입을 갱신한다. 문서는 값의 재계산을 명령하지 않는다. 컬럼을 지우는 작업은 되돌릴 수 없다고 적는다. — [Schema and Data Evolution](https://docs.lancedb.com/tables/schema)

2026년 중반을 비교 시점으로 적은 2차 글은 로컬 저장소를 이렇게 가른다. sqlite-vec는 SQLite 확장이고 정확 최근접만 있으며 1.0 전이다. LanceDB는 서버 없는 내장 라이브러리이고 기본 검색은 정확, 커지면 IVF-PQ 등을 올린다. Qdrant는 서버이고 로컬 모드는 개발용이라고 그 글이 적는다. 버전 번호와 규모 한도는 그 글의 주장이며 Qdrant·sqlite-vec 1차 문서로 확인하지 못했다. — [sqlite-vec vs LanceDB vs Qdrant](https://dreaming.press/posts/sqlite-vec-vs-lancedb-vs-qdrant-agent-memory.html)

### Inferences

- 사설 코퍼스를 벤더에 보내지 않는 기본 조합은, 텍스트만이면 EmbeddingGemma 1 또는 카드대로 로컬 로드한 `nomic-embed-text-v1.5`이고, 저장은 LanceDB다. 2K를 넘는 청크가 생기면 EmbeddingGemma 1의 카드 한도를 넘는다. 그때 카드상 8K인 nomic, bge-m3, EmbeddingGemma 2가 후보가 된다. “가장 점수가 높은 모델”로 하나를 고르지는 못했다. EmbeddingGemma 2의 텍스트 MTEB 이득은 카드 숫자로 0.21이다.
- 재색인 비용의 단위는 청크가 아니라 저장된 벡터 전체다. 시맨틱 분할에 같은 모델을 쓰면 문장 창도 다시 임베딩한다. 창 개수는 문장 수라 청크 수보다 많다.
- 차원이 그대로여도 모델이 바뀌면 옛 벡터는 틀리다. LanceDB 파이썬이 타입 캐스트를 받아 줘도 값 갱신은 별도 작업이다.
- 접두사를 문서·질의에 서로 바꿔 붙이거나, 한쪽만 절단하거나, 절단 후 재정규화를 빼면 인덱스 구축은 성공하고 검색 점수만 나빠진다. EmbeddingGemma 2 카드가 이 실패를 조용하다고 적는다.

### Gaps

- 네 모델의 라이선스 문장은 연 카드 발췌에 없어 적지 않았다.
- bge-m3의 질의 접두사 필요 여부는 연 발췌가 말하지 않는다.
- Ollama가 nomic을 2048에서 자르는지에 대한 1차 문서, sqlite-vec와 Qdrant 로컬 모드의 1차 한도, Chroma의 2026년 상태는 확인하지 못했다.
- `embeddinggemma-2`의 Ollama 태그 존재 여부는 확인하지 못했다.

## 신뢰하기 전에 할 평가와 조용한 실패

### Takeaway

최소 세트는 골든 질문, 정답 청크 id로 계산하는 recall@k, 그리고 검색된 문맥에 답이 기대는지를 보는 faithfulness다. 2026-11-07에도 이 용도의 문서는 RAGAS다. `docs.ragas.io`의 `evaluate()`가 데이터셋과 메트릭 목록을 받는다. faithfulness가 높아도 검색이 맞다는 뜻은 아니고, RAGAS의 Context Recall은 순위 지표 recall@k와 다른 계산이다.

### Cited Findings

- RAGAS `evaluate()`는 `dataset`으로 `Dataset` 또는 `EvaluationDataset`을 받고, `metrics`가 없으면 “완전한 그림을 주는 최선의 메트릭 집합”을 돌린다고 적는다. 그 집합의 이름은 연 페이지에 없었다. LLM이 필요한 메트릭은 `llm`을 넘기고, 임베딩이 필요한 메트릭은 `embeddings`를 넘긴다. 예외를 삼키는 기본값은 `raise_exceptions=False`라, 실패한 행은 `np.nan`이 된다. 비동기 앱용으로는 `aevaluate()`가 있다. — [evaluate()](https://docs.ragas.io/en/stable/references/evaluate/), [aevaluate()](https://docs.ragas.io/en/stable/references/aevaluate/)
- `EvaluationDataset`은 `SingleTurnSample` 또는 `MultiTurnSample`의 동질 목록이다. 문서가 적는 필드는 사용자 입력, 검색된 문맥, 응답, 참조 답이다. Hugging Face 데이터셋은 `EvaluationDataset.from_hf_dataset`으로 읽는다. 개수 하한은 연 페이지에 없었다. — [Evaluation Dataset](https://docs.ragas.io/en/stable/concepts/components/eval_dataset/)
- Faithfulness는 0에서 1이다. 응답의 주장을 뽑고, 각 주장이 검색된 문맥에서 추론되면 지원으로 센다. 점수는 지원된 주장 수 나누기 응답의 전체 주장 수다. 필요한 입력은 `user_input`, `response`, `retrieved_contexts`다. 참조 답은 이 메트릭의 공식에 없다. 두 번째 단계에 Vectara `HHEM-2.1-Open` 분류기를 쓸 수 있다고 같은 페이지가 적는다. — [Faithfulness](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/faithfulness/)
- Context Recall은 참조 답의 주장 가운데 검색된 문맥이 받치는 비율이다. 페이지는 참조가 항상 필요하다고 적는다. LLM 모드는 `reference`를 정답 문맥의 대용으로 쓴다. `NonLLMContextRecall`은 `retrieved_contexts`와 `reference_contexts`의 문자열 비교다. `IDBasedContextRecall`은 `retrieved_context_ids`와 `reference_context_ids`의 교집합 크기를 참조 id 수로 나눈다. 순위 위치 `k`는 이 공식에 없다. 상위 k개의 id만 넘기면 그 집합에 대한 재현율이 된다. — [Context Recall](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_recall/)
- RAG 메트릭 목록 페이지는 Context Precision, Context Recall, Context Entities Recall, Noise Sensitivity, Response Relevancy, Faithfulness, Multimodal Faithfulness, Multimodal Relevance를 나열한다. — [List of available metrics](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/)
- 2차 문서(2026-09-19에 `en/stable`을 읽었다고 적음)는 배포 패키지가 `ragas` 0.4.3이고 저장소가 `vibrantlabsai/ragas`라고 적는다. 논문의 Answer Relevance는 지금의 Response Relevancy라고 그 글이 말한다. 1차 페이지로 버전 핀은 확인하지 못했다. — [RAGAS Metrics Explained](https://mnemoverse.com/docs/research/evaluation/ragas-framework-deepdive)

조용히 망가지는 경우. 각 항목은 연 소스의 동작에서 따라 나온다.

- 백분위가 너무 높다. LlamaIndex는 `distance > np.percentile(...)`이다. 100이거나, 짧은 거리 목록에서 95가 최댓값과 같으면 끊김이 0이고 청크는 문서 전체가 된다. 검색은 그 큰 벡터 하나로 동작하므로 예외가 없다. 2026-10-22 가이드는 짧은 세 주제 문서에서 기본 설정이 주제 전환을 놓쳤다고 보고한다.
- 백분위가 너무 낮다. 거의 모든 이웃 쌍이 끊겨 청크가 문장과 같아진다. `buffer_size`는 창 텍스트만 바꾸고 출력 병합에는 쓰지 않는다.
- 질의 모델과 색인 모델이 다르다. LlamaIndex 기본 임베딩을 가이드는 `text-embedding-ada-002`라고 적으므로, 색인만 로컬 모델로 두고 질의 경로의 설정을 비우면 서로 다른 공간의 벡터를 비교한다. 적재는 성공한다.
- 접두사, 절단 차원, 절단 후 정규화가 색인과 질의에서 다르다. EmbeddingGemma 2 카드는 재정규화 생략과 차원 불일치가 그럴듯한 점수를 낸다고 적는다. nomic 카드는 문서와 질의의 접두사를 다르게 요구한다.
- 문장 분리기가 한국어나 약어에서 문장 중간을 자른다. LlamaIndex 문서는 영어 문장에 주로 동작한다고 주의하고, 현재 소스는 Punkt다. LangChain 아카이브 정규식은 `[.?!]` 뒤의 공백이다.
- Ollama 경로는 긴 청크를 오류 없이 자른다는 2026-11-02 2차 보고가 있다. 잘린 끝은 색인에 없다.
- `CitationQueryEngine` 기본값이 검색된 시맨틱 청크를 512 크기로 다시 자른다. 인용만 보고 색인 경계를 판단하면 실제 검색 단위와 어긋난다.
- RAGAS 기본 `raise_exceptions=False`는 메트릭 실패를 `nan`으로 둔다. 평균을 그대로 읽으면 실패가 점수처럼 보인다.

### Inferences

- 색인을 믿기 전의 최소 산출물은 질문 목록, 각 질문의 정답 청크 id, 상위 k 재현율, 그리고 생성까지 할 거면 faithfulness다. 재현율은 검색기만 검사하고, faithfulness는 생성기가 검색 결과에 없는 말을 보태는지 검사한다. 둘 다 낮으면 원인이 다르다.
- Context Recall만 올리면 정답 문장과의 포함 관계는 보이지만, 옳은 청크가 1위였는지는 보이지 않는다. 순위가 필요하면 정답 id로 recall@k를 직접 계산하거나, 상위 k id만 `IDBasedContextRecall`에 넣는다.
- 골든 질문 개수의 하한은 문서가 주지 않는다. 분포를 대표해야 한다는 문장만 있다. 숫자를 지어 넣지 않는다.
- 백분위 튜닝의 합격 조건도 이 골든 집합이다. 청크가 문서 전체이거나 문장 전체이면 recall@k를 보기 전에 청크 길이 분포로 먼저 걸린다.

### Gaps

- `evaluate()`가 `metrics=None`일 때 실제로 고르는 메트릭 이름 목록은 연 페이지에 없었다.
- RAGAS를 대체하는 2026년 후속 라이브러리는 이 조사에서 확인하지 못했다. 현재 문서가 있는 라이브러리는 RAGAS다.
- `ragas` 0.4.3이 2026-11-07의 최신 릴리스인지는 PyPI를 열지 못했다.
- recall@k의 표준 정의는 정보검색의 통념이며, 이번 조사에서 특정 라이브러리 문서로 다시 열지는 않았다. RAGAS 공식과 혼동하지 않기 위해 계산을 위와 같이 갈랐다.

## 색인 비용, 질의 비용, 문서가 바뀔 때

### Takeaway

색인 때 한 문서는 문장 수만큼의 창 임베딩과, 그 결과 청크 수만큼의 색인 임베딩을 한다. 질의 때는 질문 임베딩 하나와 검색, 선택적 재정렬, 생성이다. 문서 하나가 바뀌면 그 문서의 창, 백분위, 청크, 벡터를 전부 다시 만들고 그 문서의 옛 벡터를 지운다. 다른 문서는 그대로다. 임베딩 모델이 바뀌면 모든 문서의 창과 색인 벡터를 다시 만든다.

### Cited Findings

- `build_semantic_nodes_from_documents`는 문서 루프 안에서 그 문서의 문장, 창 임베딩, 거리, 백분위, 청크를 끝낸다. 백분위는 문서 간 거리를 모으지 않는다. — [semantic_splitter.py](https://github.com/run-llama/llama_index/blob/main/llama-index-core/llama_index/core/node_parser/text/semantic_splitter.py)
- 거리가 한 문장만 바뀌어도 그 문서의 거리 목록 전체가 바뀌고, `np.percentile`의 임계값도 바뀔 수 있다. 다른 경계가 임계값 위아래로 이동한다. 소스에는 문장 단위 증분 갱신이 없다.
- 창 임베딩은 함수 지역 변수에 머물다 노드 생성 후 사라진다. `VectorStoreIndex(nodes)`는 노드를 받아 색인을 만든다. 공식 시맨틱 페이지가 그 순서로 호출한다. 창 벡터를 색인 벡터로 넘기는 코드는 두 페이지 모두에 없다. — [Semantic Chunker](https://developers.llamaindex.ai/python/examples/node_parsers/semantic_chunking/)
- 질의 경로는 `as_query_engine().query()`다. 이 호출이 문서를 다시 분할하거나 코퍼스를 다시 임베딩한다는 문장은 연 페이지에 없다. `no_text` 모드는 검색된 노드만 돌려준다고 질의 문서가 적는다.
- 2026-10-22 가이드는 시맨틱 청킹의 추가 비용을 “수집 때 문장 창을 전부 임베딩하는 것”으로 적고, 경계를 바꾸면 청크 임베딩과 색인을 다시 만든다고 적는다. 같은 글은 고정 크기 분할의 비용을 가장 낮다고 적는다. 2차 문헌이다. — [Semantic Chunking for RAG](https://www.rapidfire.ai/learn/semantic-chunking)
- LanceDB는 차원 변경을 스키마 변경으로 다룬다. 값의 재임베딩 절차는 그 페이지에 없다. — [Schema and Data Evolution](https://docs.lancedb.com/tables/schema)

다시 계산하는 범위.

- 한 문서의 본문이 바뀜: 그 문서의 문장 분리, 모든 창 임베딩, 모든 이웃 거리, 백분위, 청크 조립, 새 청크의 색인 임베딩, 그 문서 id에 연결된 옛 벡터 삭제. 다른 문서의 창과 벡터는 유지된다.
- `breakpoint_percentile_threshold`만 바뀜: 창 임베딩은 이론상 재사용할 수 있으나 이 클래스는 거리를 캐시하지 않는다. 호출을 다시 하면 창 임베딩부터 다시 한다. 경계가 바뀐 청크만 색인 벡터가 새로 필요하다. 경계가 같은 청크의 벡터는 본문이 같으면 유지할 수 있다. 클래스가 그 재사용을 해 주지는 않는다.
- `buffer_size`가 바뀜: 창 문자열이 바뀌므로 창 임베딩을 전부 다시 한다.
- `embed_model`이 바뀜: 모든 문서의 창과 모든 색인 벡터. 차원이 바뀌면 컬렉션 스키마도 바꾼다.
- 질의, 재정렬, 프롬프트, 생성: 코퍼스 임베딩을 다시 하지 않는다.

### Inferences

- 시맨틱 분할의 지배적 색인 비용은 청크 수가 아니라 문장 수다. 문서가 2,000문장이면 창 임베딩이 2,000번이고, 그 다음 청크 임베딩이 따로 있다.
- 증분 갱신의 단위는 문장이나 청크가 아니라 문서다. 백분위가 문서 지역이기 때문이다.
- 질의 지연에 창 임베딩은 들어가지 않는다. 그 비용은 수집과 재색인에만 있다.
- 모델 교체는 스키마 마이그레이션과 전체 재임베딩이 한 세트다. 스키마만 고치고 옛 벡터를 두면 검색이 조용히 틀린다.

### Gaps

- LlamaIndex가 노드 임베딩을 지연 계산하는지, 배치 크기 기본값이 몇인지는 `VectorStoreIndex` 소스를 열지 못했다. 임베딩 가이드의 배치 기본값은 확인하지 못했다. 읽은 `BaseEmbedding` 스키마 미러에는 `embed_batch_size` 기본 10이 있었으나, 그 페이지는 서드파티 미러(`llamaindexxx.readthedocs.io`)라 1차로 채택하지 않는다.
- 삭제에 쓸 메타데이터 키 이름(`ref_doc_id` 등)의 2026년 현재 값은 연 문서에서 확인하지 못했다. “그 문서의 옛 벡터를 지운다”는 필요한 작업이고, 호출 시그니처는 비어 있다.
