"""Files a student attaches to a Yagona AI question: a photo, a PDF, a DOCX or a text file.

The file is read in memory, checked by its content (the client's name and type are not
trusted) and sent to the model once. It is never stored: the chat keeps only its name.
- photo (JPG, PNG, WEBP) and PDF go to the model as they are (Gemini reads both);
- DOCX and text/code files become plain text inside the prompt.
"""

import io
import re
import zipfile
from html import unescape

from rest_framework.exceptions import ValidationError

from .notebook import sniff_image

MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TEXT_CHARS = 20000
TEXT_EXTENSIONS = {
    "txt", "md", "csv", "json", "xml", "html", "css", "js", "jsx", "ts", "tsx", "py",
    "java", "c", "cpp", "h", "cs", "go", "rs", "php", "rb", "kt", "swift", "sql", "sh",
}  # fmt: skip

TOO_BIG = "Fayl 8 MB dan katta bo‘lmasin."
NOT_SUPPORTED = "Rasm (JPG, PNG, WEBP), PDF, DOCX yoki matnli fayl yuklang."


def _extension(name):
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def _docx_text(data):
    """The text of a .docx (paragraphs kept), or None when it is not one."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            xml = archive.read("word/document.xml").decode("utf-8", "ignore")
    except (zipfile.BadZipFile, KeyError, OSError):
        return None
    xml = re.sub(r"</w:p>", "\n", xml)
    xml = re.sub(r"<w:tab/>", "\t", xml)
    text = unescape(re.sub(r"<[^>]+>", "", xml))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _plain_text(data):
    if b"\x00" in data[:4096]:
        return None
    for encoding in ("utf-8", "cp1251"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return None


def read_attachment(upload):
    """{"name", "kind": image|pdf|text, "mime", "data"?: bytes, "text"?: str} or 400."""
    name = str(getattr(upload, "name", "") or "file")[-120:]
    size = getattr(upload, "size", None)
    if size is not None and size > MAX_FILE_BYTES:
        raise ValidationError({"file": TOO_BIG})
    data = upload.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise ValidationError({"file": TOO_BIG})
    if not data:
        raise ValidationError({"file": NOT_SUPPORTED})

    mime = sniff_image(data)
    if mime:
        return {"name": name, "kind": "image", "mime": mime, "data": data}
    if data.startswith(b"%PDF-"):
        return {"name": name, "kind": "pdf", "mime": "application/pdf", "data": data}
    extension = _extension(name)
    if data.startswith(b"PK") and extension == "docx":
        text = _docx_text(data)
        if text:
            return {"name": name, "kind": "text", "mime": "text/plain", "text": text}
    if extension in TEXT_EXTENSIONS or not extension:
        text = _plain_text(data)
        if text and text.strip():
            return {"name": name, "kind": "text", "mime": "text/plain", "text": text}
    raise ValidationError({"file": NOT_SUPPORTED})


def for_model(attachment):
    """(images for the provider, extra prompt lines) for one attachment."""
    if attachment is None:
        return [], []
    name = attachment["name"]
    if attachment["kind"] == "text":
        text = attachment["text"][:MAX_TEXT_CHARS]
        cut = " (cut to the first part)" if len(attachment["text"]) > MAX_TEXT_CHARS else ""
        return [], [
            f'<attachment name="{name}" type="text"{cut}>',
            text,
            "</attachment>",
        ]
    what = "photo" if attachment["kind"] == "image" else "PDF document"
    return [(attachment["data"], attachment["mime"])], [
        f'<attachment name="{name}" type="{attachment["kind"]}">The student attached this '
        f"{what}; it is given to you above as a file.</attachment>",
    ]


def summary(attachment):
    """What the chat keeps about the file (never its content)."""
    if attachment is None:
        return None
    return {"name": attachment["name"], "kind": attachment["kind"]}
