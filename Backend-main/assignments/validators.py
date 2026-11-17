import os

ALLOWED_MATERIAL_EXTENSIONS = {
    ".pdf",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
    ".xls",
    ".xlsx",
    ".txt",
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".zip",
    ".rar",
    ".mp3",
    ".mp4",
    ".mov",
}

BLOCKED_EXTENSIONS = {
    ".exe",
    ".bat",
    ".cmd",
    ".com",
    ".msi",
    ".scr",
    ".js",
    ".sh",
    ".php",
    ".py",
    ".dll",
}

MAX_MATERIAL_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


def _content_matches(ext, head):
    """Magic-byte check: a renamed HTML page or program must not pose as a document."""
    from homework.validators import _sniff_ok

    if ext in {".gif"}:
        return head.startswith(b"GIF8")
    if ext in {".zip"}:
        return head.startswith(b"PK")
    if ext == ".rar":
        return head.startswith(b"Rar!")
    if ext == ".mov":
        return head[4:8] in {b"ftyp", b"moov", b"mdat", b"wide", b"free"}
    if ext == ".txt":
        lowered = head.lstrip().lower()
        return not lowered.startswith((b"<", b"\x00")) and b"\x00" not in head
    return _sniff_ok(ext, head)


def validate_material_file(uploaded_file):
    if not uploaded_file:
        return
    name = getattr(uploaded_file, "name", "") or ""
    ext = os.path.splitext(name)[1].lower()
    if ext in BLOCKED_EXTENSIONS or ext not in ALLOWED_MATERIAL_EXTENSIONS:
        raise ValueError(f"File type '{ext or 'without extension'}' is not allowed.")
    size = getattr(uploaded_file, "size", 0) or 0
    if size > MAX_MATERIAL_FILE_SIZE:
        raise ValueError("File exceeds maximum size of 50 MB.")
    head = uploaded_file.read(512)
    uploaded_file.seek(0)
    if not _content_matches(ext, head):
        raise ValueError(f"The file does not look like a {ext} file.")
