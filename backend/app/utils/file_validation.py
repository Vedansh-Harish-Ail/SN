import os
import re
from fastapi import HTTPException, status

ALLOWED_MIME_TYPES: dict[str, str] = {
    "application/pdf": ".pdf",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")


def sanitize_filename(filename: str) -> str:
    """Strip directory paths and unsafe characters from an uploaded filename."""
    base = os.path.basename(filename or "document").strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip(" .")
    return cleaned[:200] or "document"


def verify_magic_bytes(content: bytes, declared_mime: str) -> bool:
    """Verify the file header matches the declared MIME type."""
    if declared_mime == "application/pdf":
        return content.startswith(b"%PDF-")
    if declared_mime == "image/png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if declared_mime == "image/jpeg":
        return content.startswith(b"\xff\xd8\xff")
    if declared_mime == "image/webp":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False


def validate_upload(content: bytes, declared_mime: str, max_size_bytes: int) -> str:
    """Validate file size, MIME allowlist, and magic bytes; return safe extension."""
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > max_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_size_bytes // (1024 * 1024)} MB.",
        )
    ext = ALLOWED_MIME_TYPES.get(declared_mime)
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported file type. Allowed types: PDF, PNG, JPEG, WebP.",
        )
    if not verify_magic_bytes(content, declared_mime):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match the declared file type.",
        )
    return ext
