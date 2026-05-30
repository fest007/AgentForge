"""
文档分块器（Document Chunker）
将长文档切分成可独立检索的 chunk，支持多种切分策略：

- recursive：递归字符切分（默认），按段落 → 行 → 句子 → 字符的层级降级寻找最佳切分点
- sentence：按句子边界切分（中英文句号、问号、感叹号）
- paragraph：按段落（双换行）切分
- semantic：基于句子向量相似度找语义边界（需要传入 embedder）

所有策略输出统一的 chunk 字典结构：
    {
        "knowledgeBaseId": str,
        "documentId": str,
        "chunkIndex": int,
        "content": str,
        "metadata": dict,
    }

旧调用方式（chunk_text / chunk_markdown）保留兼容。
"""
from __future__ import annotations

import re
from typing import Any, Optional

# 中英文句子结束标点
_SENTENCE_END_PATTERN = re.compile(r"(?<=[。！？!?\.])\s+|(?<=[。！？])(?=[^\s])")
# Markdown 标题（# 开头）
_MD_HEADING_PATTERN = re.compile(r"^(#{1,6})\s+", re.MULTILINE)

# 递归切分时使用的分隔符层级，从粗到细
_RECURSIVE_SEPARATORS = [
    "\n\n",   # 段落
    "\n",     # 行
    "。",      # 中文句号
    "！", "？",
    ". ", "! ", "? ",
    "；", "; ",
    "，", ", ",
    " ",
    "",        # 字符级兜底
]


class DocumentChunker:
    """文档分块器，支持多种切分策略，输出 KnowledgeChunk 友好的字典结构。"""

    def __init__(
        self,
        chunk_size: int = 512,
        overlap: int = 50,
        strategy: str = "recursive",
        embedder: Optional[Any] = None,
        semantic_threshold: float = 0.75,
    ):
        # 基础参数：单个 chunk 的目标字符数与相邻 chunk 之间的重叠字符数
        self.chunk_size = max(64, int(chunk_size))
        self.overlap = max(0, min(int(overlap), self.chunk_size // 2))
        self.strategy = strategy
        # semantic 策略需要 embedder，其它策略可以为 None
        self.embedder = embedder
        self.semantic_threshold = semantic_threshold

    # ------------------------------------------------------------------
    # 公共入口
    # ------------------------------------------------------------------

    async def chunk(
        self,
        text: str,
        document_id: str,
        knowledge_base_id: str,
        strategy: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """根据指定策略切分文本，未指定时使用实例默认策略。"""
        text = text or ""
        if not text.strip():
            return []

        active = (strategy or self.strategy or "recursive").lower()
        if active == "sentence":
            pieces = self._split_by_sentence(text)
        elif active == "paragraph":
            pieces = self._split_by_paragraph(text)
        elif active == "semantic":
            pieces = await self._split_by_semantic(text)
        else:
            # 默认 recursive
            pieces = self._split_recursive(text, _RECURSIVE_SEPARATORS, self.chunk_size)

        # 拼接重叠并构造统一格式
        return self._format(pieces, document_id, knowledge_base_id, active)

    # ------------------------------------------------------------------
    # 兼容旧接口（同步调用，仅 recursive / 简单字符切分）
    # ------------------------------------------------------------------

    def chunk_text(
        self,
        text: str,
        document_id: str,
        knowledge_base_id: str,
    ) -> list[dict[str, Any]]:
        """旧接口：同步、按字符大小滑窗切分，保留向后兼容。"""
        text = text or ""
        if not text.strip():
            return []
        pieces = self._split_recursive(text, _RECURSIVE_SEPARATORS, self.chunk_size)
        return self._format(pieces, document_id, knowledge_base_id, "recursive")

    def chunk_markdown(
        self,
        text: str,
        document_id: str,
        knowledge_base_id: str,
    ) -> list[dict[str, Any]]:
        """按 Markdown 标题层级切分，过大的小节再走递归切分。"""
        text = text or ""
        if not text.strip():
            return []
        sections = self._split_markdown_sections(text)
        all_pieces: list[str] = []
        for section in sections:
            if len(section) <= self.chunk_size:
                all_pieces.append(section)
            else:
                all_pieces.extend(self._split_recursive(section, _RECURSIVE_SEPARATORS, self.chunk_size))
        return self._format(all_pieces, document_id, knowledge_base_id, "markdown")

    # ------------------------------------------------------------------
    # 切分策略实现
    # ------------------------------------------------------------------

    def _split_recursive(
        self,
        text: str,
        separators: list[str],
        target_size: int,
    ) -> list[str]:
        """
        递归切分：依次尝试每个分隔符，将文本切成不超过 target_size 的块。
        若单段过长，则换更细的分隔符继续切；最终用 overlap 滑窗合并。
        """
        if len(text) <= target_size:
            return [text]

        # 选第一个出现在文本中的分隔符
        chosen_sep = ""
        rest_seps: list[str] = []
        for i, sep in enumerate(separators):
            if sep == "":
                chosen_sep = ""
                rest_seps = []
                break
            if sep in text:
                chosen_sep = sep
                rest_seps = separators[i + 1 :]
                break

        if chosen_sep == "":
            # 没有任何分隔符，强制按字符滑窗
            return self._sliding_window(text, target_size, self.overlap)

        # 切分并保留分隔符
        raw_parts = self._split_with_separator(text, chosen_sep)

        # 对超长片段递归再切
        normalized: list[str] = []
        for part in raw_parts:
            if len(part) <= target_size:
                normalized.append(part)
            else:
                normalized.extend(self._split_recursive(part, rest_seps or [""], target_size))

        # 合并相邻短片段，使每块尽量接近 target_size
        return self._merge_small(normalized, target_size, self.overlap)

    def _split_with_separator(self, text: str, sep: str) -> list[str]:
        """切分文本但保留分隔符在前一段尾部，避免丢失语义边界。"""
        if not sep:
            return [text]
        parts = text.split(sep)
        result: list[str] = []
        for i, p in enumerate(parts):
            if not p:
                continue
            if i < len(parts) - 1:
                result.append(p + sep)
            else:
                result.append(p)
        return result

    def _merge_small(self, parts: list[str], target_size: int, overlap: int) -> list[str]:
        """将相邻的小片段合并，使每个 chunk 大小逼近 target_size，并保留 overlap。"""
        merged: list[str] = []
        buffer = ""
        for part in parts:
            if not part:
                continue
            if len(buffer) + len(part) <= target_size:
                buffer += part
            else:
                if buffer:
                    merged.append(buffer)
                    # 用 overlap 字符做下一段的前缀，保证上下文连贯
                    if overlap > 0 and len(buffer) > overlap:
                        buffer = buffer[-overlap:] + part
                    else:
                        buffer = part
                else:
                    # 单个 part 已经超过 target，直接加入
                    merged.append(part)
                    buffer = ""
        if buffer:
            merged.append(buffer)
        return merged

    def _sliding_window(self, text: str, size: int, overlap: int) -> list[str]:
        """字符级滑窗切分，作为递归切分的最终兜底。"""
        chunks: list[str] = []
        start = 0
        step = max(1, size - overlap)
        while start < len(text):
            chunks.append(text[start : start + size])
            start += step
        return chunks

    def _split_by_sentence(self, text: str) -> list[str]:
        """按句子切分，并将相邻句子合并到 chunk_size。"""
        sentences = _SENTENCE_END_PATTERN.split(text)
        sentences = [s.strip() for s in sentences if s and s.strip()]
        return self._merge_small(sentences, self.chunk_size, self.overlap)

    def _split_by_paragraph(self, text: str) -> list[str]:
        """按段落（双换行）切分，过长的段落再走递归切。"""
        paragraphs = re.split(r"\n\s*\n", text)
        normalized: list[str] = []
        for p in paragraphs:
            p = p.strip()
            if not p:
                continue
            if len(p) <= self.chunk_size:
                normalized.append(p)
            else:
                normalized.extend(self._split_recursive(p, _RECURSIVE_SEPARATORS, self.chunk_size))
        return self._merge_small(normalized, self.chunk_size, self.overlap)

    async def _split_by_semantic(self, text: str) -> list[str]:
        """
        语义切分：先按句子拆分，计算相邻句子向量的余弦相似度，
        在相似度低于阈值的位置切断，再按 chunk_size 合并。
        embedder 不可用时退化为 sentence 策略。
        """
        if self.embedder is None:
            return self._split_by_sentence(text)

        sentences = _SENTENCE_END_PATTERN.split(text)
        sentences = [s.strip() for s in sentences if s and s.strip()]
        if len(sentences) < 2:
            return sentences

        try:
            vectors = await self.embedder.embed_batch(sentences)
        except Exception as exc:  # noqa: BLE001
            print(f"[chunker] semantic embed failed, fallback to sentence: {exc}")
            return self._split_by_sentence(text)

        groups: list[list[str]] = [[sentences[0]]]
        for i in range(1, len(sentences)):
            sim = _cosine(vectors[i - 1], vectors[i])
            if sim < self.semantic_threshold or sum(len(s) for s in groups[-1]) >= self.chunk_size:
                groups.append([sentences[i]])
            else:
                groups[-1].append(sentences[i])

        merged = ["".join(g) for g in groups]
        return self._merge_small(merged, self.chunk_size, self.overlap)

    def _split_markdown_sections(self, text: str) -> list[str]:
        """按 Markdown 标题切分文档为小节。"""
        # 找出每个标题的位置，按标题分段
        positions: list[int] = []
        for m in _MD_HEADING_PATTERN.finditer(text):
            positions.append(m.start())
        if not positions:
            return [text]
        sections: list[str] = []
        if positions[0] > 0:
            head = text[: positions[0]].strip()
            if head:
                sections.append(head)
        for i, pos in enumerate(positions):
            end = positions[i + 1] if i + 1 < len(positions) else len(text)
            section = text[pos:end].strip()
            if section:
                sections.append(section)
        return sections

    # ------------------------------------------------------------------
    # 输出格式化
    # ------------------------------------------------------------------

    def _format(
        self,
        pieces: list[str],
        document_id: str,
        knowledge_base_id: str,
        strategy_name: str,
    ) -> list[dict[str, Any]]:
        chunks: list[dict[str, Any]] = []
        for idx, content in enumerate(pieces):
            content = (content or "").strip()
            if not content:
                continue
            chunks.append({
                "knowledgeBaseId": knowledge_base_id,
                "documentId": document_id,
                "chunkIndex": len(chunks),
                "content": content,
                "metadata": {
                    "strategy": strategy_name,
                    "length": len(content),
                    "originalIndex": idx,
                },
            })
        return chunks


def _cosine(a: list[float], b: list[float]) -> float:
    """计算两个向量的余弦相似度，零向量返回 0。"""
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / ((na ** 0.5) * (nb ** 0.5))
