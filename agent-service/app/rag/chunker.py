"""
文档分块器
将长文档按固定大小切分为 chunk，支持重叠(overlap)以保留上下文连贯性。
分块后的内容存入 KnowledgeChunk 表供向量检索使用。
"""
from typing import Any


class DocumentChunker:
    def __init__(self, chunk_size: int = 512, overlap: int = 50):
        self.chunk_size = chunk_size
        self.overlap = overlap

    def chunk_text(self, text: str, document_id: str, knowledge_base_id: str) -> list[dict[str, Any]]:
        chunks = []
        start = 0
        index = 0

        while start < len(text):
            end = start + self.chunk_size
            chunk_content = text[start:end]

            if chunk_content.strip():
                chunks.append({
                    "knowledgeBaseId": knowledge_base_id,
                    "documentId": document_id,
                    "chunkIndex": index,
                    "content": chunk_content.strip(),
                    "metadata": {"start": start, "end": end},
                })
                index += 1

            start = end - self.overlap

        return chunks

    def chunk_markdown(self, text: str, document_id: str, knowledge_base_id: str) -> list[dict[str, Any]]:
        sections = text.split("\n#")
        chunks = []
        index = 0

        for i, section in enumerate(sections):
            if i > 0:
                section = "#" + section

            if len(section) > self.chunk_size:
                sub_chunks = self.chunk_text(section, document_id, knowledge_base_id)
                for sc in sub_chunks:
                    sc["chunkIndex"] = index
                    index += 1
                chunks.extend(sub_chunks)
            elif section.strip():
                chunks.append({
                    "knowledgeBaseId": knowledge_base_id,
                    "documentId": document_id,
                    "chunkIndex": index,
                    "content": section.strip(),
                    "metadata": {"section_index": i},
                })
                index += 1

        return chunks
