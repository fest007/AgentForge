"""
文本向量化（Embedding）
调用 LLM 的 embedding API 将文本转换为向量表示，
用于知识库文档入库和检索时的 query 向量化。

支持：
- 可配置的 embedding 模型与维度
- 单条 / 批量两种调用模式
- 调用失败时回退为正确维度的零向量（避免下游维度不匹配）
- 批量分片，避免单次请求过大触发 API 限制
"""
from __future__ import annotations

from typing import Optional

from app.config import settings


# 单次批量调用的最大文本数（OpenAI 限制为 2048，预留余量）
_BATCH_SIZE = 100


class Embedder:
    """文本向量化封装，统一对外提供 embed_text / embed_batch 接口。"""

    def __init__(
        self,
        model: Optional[str] = None,
        dimension: Optional[int] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ):
        # 允许调用方覆盖模型/维度，便于不同知识库使用不同的 embedding 配置
        self.model = model or settings.embedding_model
        self.dimension = dimension or settings.embedding_dimension
        self.api_key = api_key or settings.openai_api_key
        self.base_url = base_url or settings.openai_base_url

    def _build_client(self):
        """惰性构建 LangChain Embeddings 客户端，避免模块导入即触发依赖加载。"""
        from langchain_openai import OpenAIEmbeddings

        return OpenAIEmbeddings(
            model=self.model,
            api_key=self.api_key,
            base_url=self.base_url,
        )

    def _zero_vector(self) -> list[float]:
        """返回当前配置维度的零向量，作为调用失败的兜底，保证维度一致性。"""
        return [0.0] * self.dimension

    async def embed_text(self, text: str) -> list[float]:
        """对单条文本生成向量。失败时返回零向量。"""
        if not text or not text.strip():
            return self._zero_vector()
        try:
            client = self._build_client()
            return await client.aembed_query(text)
        except Exception as exc:  # noqa: BLE001
            print(f"[embedder] embed_text failed: {exc}")
            return self._zero_vector()

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """对一批文本生成向量。自动分片调用以规避 API 单批上限。"""
        if not texts:
            return []
        try:
            client = self._build_client()
            results: list[list[float]] = []
            for start in range(0, len(texts), _BATCH_SIZE):
                batch = texts[start : start + _BATCH_SIZE]
                # 过滤空文本，记录其位置以便结果回填零向量
                valid_idx: list[int] = []
                valid_texts: list[str] = []
                for i, t in enumerate(batch):
                    if t and t.strip():
                        valid_idx.append(i)
                        valid_texts.append(t)
                batch_results = [self._zero_vector()] * len(batch)
                if valid_texts:
                    embeddings = await client.aembed_documents(valid_texts)
                    for pos, emb in zip(valid_idx, embeddings):
                        batch_results[pos] = emb
                results.extend(batch_results)
            return results
        except Exception as exc:  # noqa: BLE001
            print(f"[embedder] embed_batch failed: {exc}")
            return [self._zero_vector() for _ in texts]
