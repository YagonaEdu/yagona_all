import os

from rest_framework.exceptions import ValidationError

MB = 1024 * 1024
MAX_SUBMISSION_FILES = 10
MAX_SUBMISSION_FILE_SIZE = 20 * MB
MAX_ATTACHMENT_FILE_SIZE = 50 * MB

SUBMISSION_EXTENSIONS = {
    ".pdf",
    ".doc",
    ".docx",
    ".jpg",
    ".jpeg",
    ".png",
    ".heic",
    ".mp3",
    ".m4a",
    ".webm",
}
ATTACHMENT_EXTENSIONS = SUBMISSION_EXTENSIONS | {".ppt", ".pptx", ".xls", ".xlsx", ".mp4"}


def _sniff_ok(ext, head):
    """Cheap magic-byte check so a renamed .html/.exe can't pose as a document."""
    if ext == ".pdf":
        return head.startswith(b"%PDF")
    if ext in {".docx", ".pptx", ".xlsx"}:
        return head.startswith(b"PK")
    if ext in {".doc", ".ppt", ".xls"}:
        return head.startswith(b"\xd0\xcf\x11\xe0")
    if ext == ".png":
        return head.startswith(b"\x89PNG")
    if ext in {".jpg", ".jpeg"}:
        return head.startswith(b"\xff\xd8")
    if ext == ".webp":
        return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if ext in {".heic", ".m4a", ".mp4"}:
        return head[4:8] == b"ftyp"
    if ext == ".webm":
        return head.startswith(b"\x1a\x45\xdf\xa3")
    if ext == ".mp3":
        return head.startswith(b"ID3") or (
            len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0
        )
    return False


def _labels(extensions):
    return ", ".join(sorted({ext.lstrip(".").upper() for ext in extensions} - {"JPEG"}))


def validate_upload(uploaded, *, extensions, max_size):
    name = os.path.basename(getattr(uploaded, "name", "") or "")
    ext = os.path.splitext(name)[1].lower()
    if ext not in extensions:
        raise ValidationError(
            {"file": f"Файл «{name}»: такой тип не поддерживается. Можно: {_labels(extensions)}."}
        )
    size = getattr(uploaded, "size", 0) or 0
    if size > max_size:
        raise ValidationError({"file": f"Файл «{name}» больше {max_size // MB} МБ."})
    if size == 0:
        raise ValidationError({"file": f"Файл «{name}» пустой."})
    head = uploaded.read(16)
    uploaded.seek(0)
    if not _sniff_ok(ext, head):
        raise ValidationError(
            {"file": f"Файл «{name}» повреждён или не совпадает с расширением {ext}."}
        )
    return name, size


def validate_submission_file(uploaded):
    return validate_upload(
        uploaded, extensions=SUBMISSION_EXTENSIONS, max_size=MAX_SUBMISSION_FILE_SIZE
    )


def validate_attachment_file(uploaded):
    return validate_upload(
        uploaded, extensions=ATTACHMENT_EXTENSIONS, max_size=MAX_ATTACHMENT_FILE_SIZE
    )


UPLOAD_RULES = {
    "max_files": MAX_SUBMISSION_FILES,
    "max_file_size": MAX_SUBMISSION_FILE_SIZE,
    "extensions": sorted(SUBMISSION_EXTENSIONS),
}
