"""
文本向量化（Embedding）
调用 LLM 的 embedding API 将文本转换为向量表示，
用于知识库文档入库和检索时的 query 向量化。
"""
from typing import Any

from app.config import settings


class Embedder:
    def __init__(self):
        self.model = settings.embedding_model

    async def embed_text(self, text: str) -> list[float]:
        try:
            from langchain_openai import OpenAIEmbeddings

            embeddings = OpenAIEmbeddings(
                model=self.model,
                api_key=settings.openai_api_key,
                base_url=settings.openai_base_url,
            )
            result = await embeddings.aembed_query(text)
            return result
        except Exception:
            return [0.0] * 1536

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        try:
            from langchain_openai import OpenAIEmbeddings

            embeddings = OpenAIEmbeddings(
                model=self.model,
                api_key=settings.openai_api_key,
                base_url=settings.openai_base_url,
            )
            results = await embeddings.aembed_documents(texts)
            return results
        except Exception:
            return [[0.0] * 1536 for _ in texts]
