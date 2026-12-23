import hashlib
import io
import re
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from pypdf import PdfReader

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}
ALLOWED_MIME_PREFIXES = (
    "application/pdf",
    "text/plain",
    "text/markdown",
    "text/x-markdown",
    "application/octet-stream",  # browsers sometimes send this for .md
)


@dataclass(frozen=True)
class ExtractedDocument:
    filename: str
    mime_type: str
    file_size_bytes: int
    sha256: str
    text: str


def _clean_text(raw: str) -> str:
    text = raw.replace("\x00", "")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


async def extract_upload(file: UploadFile, max_bytes: int) -> ExtractedDocument:
    """Validate and extract text from an uploaded PDF, TXT, or MD stream in memory."""
    filename = Path(file.filename or "document.txt").name
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Allowed: .pdf, .txt, .md.",
        )

    mime_type = (file.content_type or "application/octet-stream").split(";")[0].strip().lower()
    if mime_type not in ALLOWED_MIME_PREFIXES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported MIME type '{mime_type}'.",
        )

    raw_bytes = await file.read(max_bytes + 1)
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_ENTITY_TOO_LARGE
            if hasattr(status, "HTTP_413_CONTENT_ENTITY_TOO_LARGE")
            else 413,
            detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
        )
    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    sha256 = hashlib.sha256(raw_bytes).hexdigest()

    if ext == ".pdf":
        if not raw_bytes.startswith(b"%PDF"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File has .pdf extension but invalid PDF header.",
            )
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages_text: list[str] = []
            for idx, page in enumerate(reader.pages):
                extracted = page.extract_text() or ""
                if extracted.strip():
                    pages_text.append(f"[Page {idx + 1}]\n{extracted.strip()}")
            text = _clean_text("\n\n".join(pages_text))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Failed to parse PDF: {exc}",
            ) from exc
    else:
        try:
            decoded = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            decoded = raw_bytes.decode("latin-1", errors="replace")
        text = _clean_text(decoded)

    if not text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No extractable text found in document.",
        )

    return ExtractedDocument(
        filename=filename,
        mime_type=mime_type,
        file_size_bytes=len(raw_bytes),
        sha256=sha256,
        text=text,
    )
