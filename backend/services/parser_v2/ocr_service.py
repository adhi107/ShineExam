"""
OCR Service for Exam Creation Engine.
Provides fallback text and layout extraction for scanned documents and image-only question papers.
"""

import io
import os
import shutil
from typing import Optional

try:
    from PIL import Image
    _HAVE_PIL = True
except ImportError:
    _HAVE_PIL = False

try:
    import pytesseract
    _HAVE_TESSERACT = True
except Exception:
    _HAVE_TESSERACT = False

class OCRService:
    @staticmethod
    def recognize(image_bytes: bytes, timeout: int = 25):
        """Return source OCR text and mean word confidence; never invent content."""
        if not _HAVE_PIL or not _HAVE_TESSERACT:
            raise RuntimeError("Image/scanned-paper parsing requires Pillow and Tesseract OCR on the server.")
        from PIL import ImageOps
        command = os.getenv("SHINE_TESSERACT_CMD") or shutil.which("tesseract")
        if not command:
            candidate = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
            if os.path.isfile(candidate): command = candidate
        if not command:
            raise RuntimeError("Tesseract OCR is not installed or configured. Upload a text PDF/DOCX, or configure SHINE_TESSERACT_CMD.")
        pytesseract.pytesseract.tesseract_cmd = command
        with Image.open(io.BytesIO(image_bytes)) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            image.thumbnail((4000, 4000))
            if image.width < 1600 and image.height < 2000:
                image = image.resize((image.width * 2, image.height * 2))
            image = ImageOps.autocontrast(ImageOps.grayscale(image))
            try:
                data = pytesseract.image_to_data(image, lang=os.getenv("SHINE_OCR_LANG", "eng"), config="--psm 3",
                                                output_type=pytesseract.Output.DICT, timeout=timeout)
            except Exception as error:
                raise RuntimeError("OCR could not finish. Check the installed OCR language packs or upload a clearer, smaller document.") from error
        lines, confidences = {}, []
        for index, word in enumerate(data.get("text", [])):
            if not word.strip(): continue
            key = tuple(data.get(field, [0] * len(data["text"]))[index] for field in ("block_num", "par_num", "line_num"))
            lines.setdefault(key, []).append(word.strip())
            try:
                confidence = float(data["conf"][index])
                if confidence >= 0: confidences.append(confidence)
            except (KeyError, ValueError, TypeError): pass
        text = "\n".join(" ".join(words) for words in lines.values()).strip()
        if not text: raise ValueError("No readable text was found in the image. Upload a clearer scan or enter the question manually.")
        return text, round(sum(confidences) / len(confidences), 1) if confidences else None

    @staticmethod
    def extract_text_from_image_bytes(image_bytes: bytes) -> str:
        """Extracts text from raw image bytes via Pytesseract OCR."""
        if not _HAVE_PIL or not _HAVE_TESSERACT or not image_bytes:
            return ""
        try:
            img = Image.open(io.BytesIO(image_bytes))
            return pytesseract.image_to_string(img)
        except Exception:
            return ""

    @staticmethod
    def extract_text_from_pil_image(img) -> str:
        """Extracts text from a PIL Image instance."""
        if not _HAVE_TESSERACT or img is None:
            return ""
        try:
            return pytesseract.image_to_string(img)
        except Exception:
            return ""
