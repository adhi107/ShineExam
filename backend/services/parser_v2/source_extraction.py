"""Source-preserving extraction. No network, database, answer inference or AI calls."""
import base64
import io
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import zipfile

QUESTION = re.compile(r"^(?:Q(?:uestion)?\s*\.?\s*)?(\d{1,4})\s*[.)\]:-]\s*", re.I)


def decode_text(data):
    if data.startswith((b'\xff\xfe', b'\xfe\xff')): return data.decode('utf-16')
    try: return data.decode('utf-8-sig')
    except UnicodeDecodeError:
        if b'\x00' in data: raise ValueError("This is not a readable text document. Choose the original document format.")
        return data.decode('cp1252')


def validate_office_archive(data):
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 10000 or sum(item.file_size for item in entries) > 256 * 1024 * 1024:
                raise ValueError("Expanded Office document exceeds the parsing limit. Split the document.")
    except zipfile.BadZipFile as error:
        raise ValueError("The Office document is damaged or does not match its extension.") from error


def image_uri(data, mime):
    return 'data:' + mime + ';base64,' + base64.b64encode(data).decode('ascii')


def image_pages(data, filename):
    from PIL import Image, ImageOps
    if filename.lower().endswith('.svg'):
        # MuPDF rasterizes SVG without handing raw active SVG to browser previews.
        if re.search(rb'(?:href\s*=\s*[\"\x27](?!#|data:)|<!DOCTYPE|<!ENTITY)', data, re.I):
            raise ValueError('SVG must contain embedded assets only. Export it as PNG and retry.')
        import fitz
        with fitz.open(stream=data, filetype='svg') as document:
            page = document[0]
            scale = min(2, 4000 / max(page.rect.width, page.rect.height))
            yield page.get_pixmap(matrix=fitz.Matrix(scale, scale)).tobytes('png')
        return
    try:
        with Image.open(io.BytesIO(data)) as image:
            if getattr(image, 'n_frames', 1) > 100: raise ValueError('Image exceeds 100 frames/pages. Split the document.')
            for frame in range(getattr(image, 'n_frames', 1)):
                image.seek(frame)
                page = ImageOps.exif_transpose(image).convert('RGB')
                if page.width * page.height > 40000000: raise ValueError('Image resolution is too large. Resize below 40 megapixels.')
                output = io.BytesIO(); page.save(output, format='PNG'); yield output.getvalue()
    except (Image.DecompressionBombError, Image.UnidentifiedImageError) as error:
        raise ValueError('The image is damaged or exceeds safe image limits. Export a clearer PNG/JPEG and retry.') from error


def docx_text(data):
    from docx import Document
    validate_office_archive(data)
    document = Document(io.BytesIO(data))
    w = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
    m = '{http://schemas.openxmlformats.org/officeDocument/2006/math}'
    a = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    r = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
    def content(element):
        tag = element.tag
        if tag in {w+'t', m+'t'}: return element.text or ''
        if tag in {w+'br', w+'cr'}: return '\n'
        if tag == w+'tab': return ' '
        if tag == m+'f':
            return '(' + ''.join(content(x) for x in element.find(m+'num')) + ')/(' + ''.join(content(x) for x in element.find(m+'den')) + ')'
        if tag in {m+'sSup', m+'sSub'}:
            base = element.find(m+'e'); exponent = element.find(m+('sup' if tag == m+'sSup' else 'sub'))
            return content(base) + ('^' if tag == m+'sSup' else '_') + '(' + content(exponent) + ')'
        if tag in {a+'blip', '{urn:schemas-microsoft-com:vml}imagedata'}:
            identifier = element.get(r+'embed') or element.get(r+'id')
            part = document.part.related_parts.get(identifier)
            if part is not None and part.content_type.startswith('image/'):
                return '![' + 'Source image' + '](' + image_uri(part.blob, part.content_type) + ')'
            return ''
        return ''.join(content(child) for child in element)
    lines = []
    for block in document.element.body:
        if block.tag == w+'p': lines.append(content(block))
        elif block.tag == w+'tbl':
            rows = []
            for row in block.findall(w+'tr'):
                cells = [' '.join(content(p).strip() for p in cell.findall(w+'p')) for cell in row.findall(w+'tc')]
                rows.append(cells)
            cells = [cell for row in rows for cell in row if cell.strip()]
            if len(cells) >= 2 and all(re.match(r'^\(?'+chr(65+index)+r'[).:]\s*', cell) for index, cell in enumerate(cells)):
                lines.extend(cells)
            else:
                lines.extend(['[TABLE_START]'] + [' | '.join(row) for row in rows] + ['[TABLE_END]'])
    return '\n'.join(lines)


def presentation_text(data):
    try: from pptx import Presentation
    except ImportError as error: raise RuntimeError('PowerPoint parsing requires python-pptx on the server.') from error
    validate_office_archive(data)
    presentation = Presentation(io.BytesIO(data))
    lines = []
    def extract(shape):
        if hasattr(shape, 'shapes'):
            for child in sorted(shape.shapes, key=lambda item: (item.top, item.left)): extract(child)
        elif getattr(shape, 'has_table', False):
            lines.append('[TABLE_START]')
            lines.extend(' | '.join(cell.text for cell in row.cells) for row in shape.table.rows)
            lines.append('[TABLE_END]')
        elif hasattr(shape, 'image'):
            lines.append('![Source slide image](' + image_uri(shape.image.blob, shape.image.content_type) + ')')
        elif getattr(shape, 'has_text_frame', False): lines.append(shape.text_frame.text)
    for slide in presentation.slides:
        for shape in sorted(slide.shapes, key=lambda item: (item.top, item.left)): extract(shape)
    return '\n'.join(lines)


def spreadsheet_tables(data, extension):
    if extension == 'xls':
        import xlrd
        workbook = xlrd.open_workbook(file_contents=data)
        try: return [[sheet.row_values(index) for index in range(sheet.nrows)] for sheet in workbook.sheets()]
        finally: workbook.release_resources()
    import openpyxl
    validate_office_archive(data)
    workbook = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
    tables = []
    try:
        for sheet in workbook.worksheets:
            rows = [[str(value) if value is not None else '' for value in row] for row in sheet.iter_rows(values_only=True)]
            for image in sheet._images:
                anchor = getattr(image.anchor, '_from', None)
                if anchor is None: continue
                while len(rows) <= anchor.row: rows.append([])
                while len(rows[anchor.row]) <= anchor.col: rows[anchor.row].append('')
                rows[anchor.row][anchor.col] += ' ![Source cell image](' + image_uri(image._data(), 'image/'+image.format) + ')'
            tables.append(rows)
    finally: workbook.close()
    return tables


def convert_legacy_office(data, extension):
    command = os.getenv('SHINE_LIBREOFFICE_CMD') or shutil.which('libreoffice') or shutil.which('soffice')
    if not command:
        candidate = r'C:\Program Files\LibreOffice\program\soffice.exe'
        if Path(candidate).is_file(): command = candidate
    if not command:
        raise RuntimeError('Legacy DOC/PPT parsing needs LibreOffice on the server. Save the file as DOCX/PPTX or PDF and retry.')
    with tempfile.TemporaryDirectory(prefix='shine-parse-') as directory:
        root = Path(directory); source = root / ('source.' + extension); source.write_bytes(data)
        try:
            result = subprocess.run([command, '-env:UserInstallation=' + (root/'profile').as_uri(), '--headless', '--convert-to', 'pdf',
                                     '--outdir', str(root), str(source)], capture_output=True, timeout=60,
                                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        except subprocess.TimeoutExpired as error: raise ValueError('Office conversion timed out. Save as PDF and retry.') from error
        target = root/'source.pdf'
        if result.returncode or not target.is_file(): raise ValueError('Office conversion failed. Save the document as PDF or a modern Office format and retry.')
        return target.read_bytes()


def ordered_items(items, width):
    """Column-major only when numbered questions exist on both sides of a gutter."""
    middle = width / 2
    left = [item for item in items if item[1][2] <= middle + 5]
    right = [item for item in items if item[1][0] >= middle - 5]
    if not (any(QUESTION.match(item[2]) for item in left if item[0] == 'text') and
            any(QUESTION.match(item[2]) for item in right if item[0] == 'text')):
        return sorted(items, key=lambda item: (item[1][1], item[1][0]))
    spanning = [item for item in items if item not in left and item not in right]
    result, cursor = [], float('-inf')
    for anchor in sorted(spanning, key=lambda item: item[1][1]) + [None]:
        end = anchor[1][1] if anchor else float('inf')
        for column in (left, right):
            result.extend(sorted((item for item in column if cursor <= item[1][1] < end), key=lambda item: (item[1][1], item[1][0])))
        if anchor: result.append(anchor); cursor = end
    return result


def pdf_text(data, with_tables=True):
    import fitz
    from services.parser_v2.ocr_service import OCRService
    from services.parser_v2.document_parser import _extract_pdf_tables, _format_table_rows, _rects_overlap
    lines, positions, warnings, source_pages = [], [], [], {}
    started = time.monotonic()
    plumber = None
    if with_tables:
        try:
            import pdfplumber
            plumber = pdfplumber.open(io.BytesIO(data))
        except Exception: pass
    try:
        with fitz.open(stream=data, filetype='pdf') as document:
            if document.needs_pass: raise ValueError('This PDF is password protected. Upload an unlocked copy.')
            if len(document) > 100: raise ValueError('PDF exceeds 100 pages. Split it into smaller documents.')
            for number, page in enumerate(document, 1):
                if time.monotonic() - started > 85: raise ValueError('Parsing exceeded the time limit. Split the document into smaller parts.')
                native = page.get_text('text').strip()
                if len(re.sub(r'\s+', '', native)) < 15:
                    scan = page.get_pixmap(dpi=200).tobytes('png')
                    source_pages[number] = image_uri(scan, 'image/png')
                    text, confidence = OCRService.recognize(scan)
                    warnings.append(f'Page {number}: OCR text requires review' + (f' (mean word confidence {confidence}%).' if confidence is not None else '.'))
                    for line in text.splitlines():
                        lines.append(line)
                        match = QUESTION.match(line)
                        if match: positions.append((int(match.group(1)), number, None))
                    continue
                items, table_boxes = [], []
                if plumber:
                    for table in _extract_pdf_tables(plumber.pages[number-1]):
                        table_boxes.append(table['bbox'])
                        items.append(('table', table['bbox'], _format_table_rows(table['rows'])))
                # Extract individual lines, not whole blocks: a block may straddle a table.
                for block in page.get_text('dict')['blocks']:
                    for line in block.get('lines', []):
                        bbox = line['bbox']
                        if any(_rects_overlap(bbox, box) for box in table_boxes): continue
                        text = ''.join(span.get('text', '') for span in line['spans']).strip()
                        if text: items.append(('text', bbox, text))
                seen = set()
                for info in page.get_image_info(xrefs=True):
                    bbox = tuple(info['bbox'])
                    if bbox in seen: continue
                    seen.add(bbox)
                    rect = fitz.Rect(bbox) & page.rect
                    if rect.is_empty or rect.width < 4 or rect.height < 4: continue
                    uri = image_uri(page.get_pixmap(clip=rect, dpi=150).tobytes('png'), 'image/png')
                    items.append(('graph', bbox, uri))
                # Keep actual vector diagrams, not a full-page screenshot based on words like "line".
                drawings = page.get_drawings()
                clusters = []
                for drawing in drawings:
                    rect = drawing['rect']
                    if rect.width < 2 or rect.height < 2: continue
                    rect = fitz.Rect(rect)
                    overlaps = [box for box in clusters if (box + (-12, -12, 12, 12)).intersects(rect)]
                    for box in overlaps: rect |= box; clusters.remove(box)
                    clusters.append(rect)
                for rect in clusters:
                    if rect.width < 20 or rect.height < 20: continue
                    if any(_rects_overlap(tuple(rect), box) for box in table_boxes): continue
                    rect = (rect + (-8, -8, 8, 8)) & page.rect
                    uri = image_uri(page.get_pixmap(clip=rect, dpi=150).tobytes('png'), 'image/png')
                    items.append(('graph', tuple(rect), uri))
                for kind, bbox, text in ordered_items(items, page.rect.width):
                    if kind == 'table': lines.extend(['[TABLE_START]', text, '[TABLE_END]'])
                    elif kind == 'graph': lines.append('![Source visual](' + text + ')')
                    else:
                        lines.append(text)
                        match = QUESTION.match(text)
                        if match: positions.append((int(match.group(1)), number, list(bbox)))
    except fitz.FileDataError as error:
        raise ValueError('This PDF is damaged or does not match its extension. Export a fresh PDF and retry.') from error
    except RuntimeError: raise
    except ValueError: raise
    except Exception as error: raise ValueError('Unable to read this PDF. It may be damaged; export a fresh PDF and retry.') from error
    finally:
        if plumber: plumber.close()
    return '\n'.join(lines), positions, warnings, source_pages
