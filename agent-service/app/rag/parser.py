"""
文档解析器（Document Parser）

将多种格式的原始文件解析为纯文本字符串，供 chunker 进一步切分。
支持的格式：

- PDF：使用 pypdf 提取每页文本
- DOCX：使用 python-docx 提取段落与表格内容
- TXT：自动探测编码（chardet）后读取
- MD：作为纯文本读取，保留 Markdown 标记给 chunk_markdown 处理
- CSV：按行拼接为 "header: value, ..." 形式，方便检索

所有解析失败均抛出 DocumentParseError，由调用方决定如何处理（重试/记错/标记失败）。
"""
from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from typing import BinaryIO

# 支持的扩展名集合（小写、不含点号）
SUPPORTED_EXTENSIONS = {"pdf", "docx", "txt", "md", "markdown", "csv"}


class DocumentParseError(Exception):
    """文档解析失败的统一异常类型。"""


@dataclass
class ParsedDocument:
    """解析结果：text 为提取出的纯文本，metadata 含格式与统计信息。"""
    text: str
    metadata: dict


def detect_format(filename: str, content_type: str | None = None) -> str:
    """
    根据文件名和 MIME 推断格式：
    - 优先用扩展名（小写）
    - 当扩展名缺失时退化到 content_type 关键字匹配
    返回格式标签：pdf | docx | txt | md | csv
    """
    name = (filename or "").lower()
    if "." in name:
        ext = name.rsplit(".", 1)[-1]
        if ext == "markdown":
            return "md"
        if ext in SUPPORTED_EXTENSIONS:
            return ext
    ct = (content_type or "").lower()
    if "pdf" in ct:
        return "pdf"
    if "word" in ct or "officedocument" in ct:
        return "docx"
    if "csv" in ct:
        return "csv"
    if "markdown" in ct:
        return "md"
    if "text" in ct:
        return "txt"
    raise DocumentParseError(f"无法识别的文件格式: filename={filename}, content_type={content_type}")


def parse_document(data: bytes, fmt: str) -> ParsedDocument:
    """
    主入口：根据 fmt 调度到对应的解析器。
    fmt 由 detect_format 返回，调用方可直接传入。
    """
    fmt = (fmt or "").lower()
    if fmt == "pdf":
        return _parse_pdf(data)
    if fmt == "docx":
        return _parse_docx(data)
    if fmt in ("txt", "md"):
        return _parse_text(data, fmt)
    if fmt == "csv":
        return _parse_csv(data)
    raise DocumentParseError(f"不支持的文档格式: {fmt}")


# ---------------------------------------------------------------------------
# 各格式实现
# ---------------------------------------------------------------------------

def _parse_pdf(data: bytes) -> ParsedDocument:
    """使用 pypdf 逐页提取文本，页与页之间用双换行分隔。"""
    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise DocumentParseError("缺少 pypdf 依赖，请安装 pypdf>=5.0.0") from exc

    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001
        raise DocumentParseError(f"PDF 读取失败: {exc}") from exc

    pages: list[str] = []
    for i, page in enumerate(reader.pages):
        try:
            content = page.extract_text() or ""
        except Exception as exc:  # noqa: BLE001
            print(f"[parser] pdf page {i} extract failed: {exc}")
            content = ""
        if content.strip():
            pages.append(content.strip())

    text = "\n\n".join(pages)
    return ParsedDocument(
        text=text,
        metadata={"format": "pdf", "pages": len(reader.pages), "extracted_pages": len(pages)},
    )


def _parse_docx(data: bytes) -> ParsedDocument:
    """使用 python-docx 提取段落与表格。"""
    try:
        from docx import Document  # python-docx
    except ImportError as exc:
        raise DocumentParseError("缺少 python-docx 依赖，请安装 python-docx>=1.1.0") from exc

    try:
        doc = Document(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001
        raise DocumentParseError(f"DOCX 读取失败: {exc}") from exc

    parts: list[str] = []
    # 段落
    for p in doc.paragraphs:
        text = (p.text or "").strip()
        if text:
            parts.append(text)
    # 表格：每行 cell 以 " | " 拼接
    table_count = 0
    for table in doc.tables:
        table_count += 1
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
            if cells:
                parts.append(" | ".join(cells))

    text = "\n\n".join(parts)
    return ParsedDocument(
        text=text,
        metadata={
            "format": "docx",
            "paragraphs": len(doc.paragraphs),
            "tables": table_count,
        },
    )


def _parse_text(data: bytes, fmt: str) -> ParsedDocument:
    """TXT/MD：自动检测编码后解码。"""
    encoding = "utf-8"
    try:
        import chardet

        detected = chardet.detect(data[:4096])
        if detected and detected.get("encoding"):
            encoding = detected["encoding"]
    except ImportError:
        pass  # 没装 chardet 时退到 utf-8

    try:
        text = data.decode(encoding, errors="replace")
    except Exception as exc:  # noqa: BLE001
        raise DocumentParseError(f"文本解码失败: {exc}") from exc

    return ParsedDocument(
        text=text,
        metadata={"format": fmt, "encoding": encoding, "length": len(text)},
    )


def _parse_csv(data: bytes) -> ParsedDocument:
    """
    CSV：第一行作 header，后续每行格式化为 "col1: v1, col2: v2"，
    便于按字段语义检索。无 header 时退化为按字段拼接。
    """
    encoding = "utf-8"
    try:
        import chardet

        detected = chardet.detect(data[:4096])
        if detected and detected.get("encoding"):
            encoding = detected["encoding"]
    except ImportError:
        pass

    try:
        text_raw = data.decode(encoding, errors="replace")
    except Exception as exc:  # noqa: BLE001
        raise DocumentParseError(f"CSV 解码失败: {exc}") from exc

    reader = csv.reader(io.StringIO(text_raw))
    rows = list(reader)
    if not rows:
        return ParsedDocument(text="", metadata={"format": "csv", "rows": 0, "encoding": encoding})

    header = rows[0]
    body = rows[1:] if len(rows) > 1 else []

    lines: list[str] = []
    if all(isinstance(h, str) and h.strip() for h in header) and body:
        for row in body:
            kv = []
            for i, val in enumerate(row):
                key = header[i] if i < len(header) else f"col{i}"
                if val and val.strip():
                    kv.append(f"{key}: {val.strip()}")
            if kv:
                lines.append(", ".join(kv))
    else:
        # 没有可识别的 header
        for row in rows:
            cells = [c.strip() for c in row if c and c.strip()]
            if cells:
                lines.append(", ".join(cells))

    text = "\n".join(lines)
    return ParsedDocument(
        text=text,
        metadata={
            "format": "csv",
            "rows": len(rows),
            "columns": len(header),
            "encoding": encoding,
        },
    )


# ---------------------------------------------------------------------------
# 便捷入口：直接接受 file-like / 路径
# ---------------------------------------------------------------------------

def parse_file(file: BinaryIO, filename: str, content_type: str | None = None) -> ParsedDocument:
    """从 file-like 对象解析。"""
    fmt = detect_format(filename, content_type)
    data = file.read()
    return parse_document(data, fmt)


def parse_path(path: str) -> ParsedDocument:
    """从本地路径解析。"""
    fmt = detect_format(path)
    with open(path, "rb") as f:
        data = f.read()
    return parse_document(data, fmt)
