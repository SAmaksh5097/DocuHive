from pathlib import Path

import fitz

from app.config import get_settings


def extract_pdf_chunks(file_path: str | Path) -> list[dict]:
    """Extract text page by page and split it into overlapping, page-cited chunks."""
    settings = get_settings()
    result: list[dict] = []
    with fitz.open(file_path) as document:
        for page_number, page in enumerate(document, start=1):
            text = " ".join(page.get_text("text").split())
            if not text:
                continue
            start = 0
            while start < len(text):
                end = min(start + settings.chunk_size, len(text))
                chunk = text[start:end].strip()
                if chunk:
                    result.append({"text": chunk, "page": page_number})
                if end == len(text):
                    break
                start = max(end - settings.chunk_overlap, start + 1)
    if not result:
        raise ValueError("No selectable text was found in this PDF. Upload a text-based PDF.")
    return result
