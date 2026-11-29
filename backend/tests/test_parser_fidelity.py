"""Real-format fixtures; no application startup, database, network or production files."""
import io
from pathlib import Path
from unittest.mock import patch

import pytest
from PIL import Image
from services.parser_v2.document_parser import parse_document_file
from services.parser_v2.source_extraction import docx_text, pdf_text


def png(color='red'):
    stream = io.BytesIO(); Image.new('RGB', (32, 24), color).save(stream, format='PNG'); return stream.getvalue()


def paper_pdf():
    from reportlab.pdfgen import canvas
    from reportlab.lib.utils import ImageReader
    output = io.BytesIO(); page = canvas.Canvas(output, pagesize=(600, 800))
    for x, number, color in [(40, 1, 'red'), (330, 2, 'blue')]:
        for index, line in enumerate([f'{number}. Which colour is shown?', 'A) Red', 'B) Blue', 'Answer: A' if number == 1 else 'Answer: B']):
            page.drawString(x, 750-index*18 if index == 0 else 660-index*18, line)
        page.drawImage(ImageReader(io.BytesIO(png(color))), x, 670, 64, 48)
    page.showPage()
    page.drawString(40, 750, '3. What is the score for Ben?')
    for y in (720, 695, 670): page.line(40,y,260,y)
    for x in (40,150,260): page.line(x,670,x,720)
    page.drawString(48,703,'Name'); page.drawString(160,703,'Score')
    page.drawString(48,678,'Ben'); page.drawString(160,678,'75')
    for index,line in enumerate(['A) 75','B) 90','Answer: A']): page.drawString(40,640-index*18,line)
    page.save(); return output.getvalue()


def test_pdf_column_order_small_images_table_and_pages():
    data = paper_pdf()
    fixture = Path(__file__).resolve().parents[2]/'build'/'parser-fixtures'
    fixture.mkdir(parents=True, exist_ok=True); (fixture/'source.pdf').write_bytes(data)
    sections, questions = parse_document_file(data, 'source.pdf')
    assert len(questions) == 3
    assert [q['questionNumber'] for q in questions] == [1, 2, 3]
    assert [q['pageNumber'] for q in questions] == [1, 1, 2]
    assert questions[0]['imageReference'].startswith('data:image/png;base64,')
    assert questions[0]['imageReference'] != questions[1]['imageReference']
    assert questions[0]['correctAnswer'] == 'Red' and questions[1]['correctAnswer'] == 'Blue'
    assert questions[2]['correctAnswer'] == '75'
    assert 'Ben' in questions[2]['context'] and questions[2]['tableData']
    assert questions[2]['sourceReference']['page'] == 2


def test_docx_inline_image_choices_preserved_without_byte_threshold():
    from docx import Document
    doc=Document(); doc.add_paragraph('1. Which image is red?')
    for label,color in [('A','red'),('B','blue')]:
        paragraph=doc.add_paragraph(label+') '); paragraph.add_run().add_picture(io.BytesIO(png(color)))
    doc.add_paragraph('Answer: A')
    output=io.BytesIO(); doc.save(output)
    _, questions=parse_document_file(output.getvalue(),'paper.docx')
    assert len(questions)==1 and len(questions[0]['options'])==2
    assert all('data:image/png;base64,' in option for option in questions[0]['options'])
    assert questions[0]['correctAnswer']==questions[0]['options'][0]


def test_docx_table_cells_keep_images_and_image_option_grid():
    from docx import Document
    document=Document(); document.add_paragraph('1. Select the red shape.')
    table=document.add_table(rows=1,cols=2)
    for index,color in enumerate(['red','blue']):
        table.cell(0,index).text=chr(65+index)+') '
        table.cell(0,index).paragraphs[0].add_run().add_picture(io.BytesIO(png(color)))
    document.add_paragraph('Answer: A')
    output=io.BytesIO(); document.save(output)
    text=docx_text(output.getvalue())
    assert text.count('data:image/png;base64,')==2
    _,questions=parse_document_file(output.getvalue(),'grid.docx')
    assert len(questions[0]['options'])==2


def test_scanned_image_requires_review_and_never_invents_answer():
    with patch('services.parser_v2.ocr_service.OCRService.recognize',return_value=('1. What is 2 + 2?\nA) 4\nB) 5',64.5)):
        _,questions=parse_document_file(png(),'scan.png')
    question=questions[0]
    assert question['correctAnswer']==''
    assert question['validationStatus']=='failed'
    assert question['ocrConfidence']==64.5
    assert question['sourcePageImage'].startswith('data:image/png;base64,')
    assert 'OCR' in question['validationError']


def test_missing_ocr_or_unreadable_scan_never_generates_sample_question():
    with patch('services.parser_v2.ocr_service.OCRService.recognize',side_effect=RuntimeError('OCR missing')):
        with pytest.raises(RuntimeError,match='OCR missing'): parse_document_file(png(),'scan.jpg')
    with patch('services.parser_v2.ocr_service.OCRService.recognize',side_effect=ValueError('No readable text')):
        with pytest.raises(ValueError,match='No readable'): parse_document_file(png(),'scan.png')


def test_scanned_pdf_uses_ocr_and_source_preview():
    import fitz
    with fitz.open() as doc:
        page=doc.new_page(); page.insert_image(page.rect,stream=png()); data=doc.tobytes()
    with patch('services.parser_v2.ocr_service.OCRService.recognize',return_value=('1. Choose the red colour.\nA) Red\nB) Blue\nAnswer: A',92)):
        _,questions=parse_document_file(data,'scan.pdf')
    assert questions[0]['correctAnswer']=='Red'
    assert questions[0]['validationStatus']=='failed'
    assert questions[0]['sourcePageImage']


def test_utf16_and_windows_text_preserve_symbols():
    for text,encoding in [('1. Select £5.\nA) £5\nB) £10\nAnswer: A','utf-16'),('1. Select café.\nA) café\nB) tea\nAnswer: A','cp1252')]:
        _,questions=parse_document_file(text.encode(encoding),'paper.txt')
        assert questions[0]['correctAnswer'] in questions[0]['options']
        assert questions[0]['correctAnswer'] in text


def test_unknown_glyph_is_not_invented_as_currency():
    _,questions=parse_document_file('1. What is ■?\nA) ■\nB) 7\nAnswer: A'.encode(),'paper.txt')
    assert '■' in questions[0]['question']
    assert questions[0]['correctAnswer']=='■'


def test_powerpoint_actual_format_and_image():
    from pptx import Presentation
    from pptx.util import Inches
    doc=Presentation(); slide=doc.slides.add_slide(doc.slide_layouts[6])
    slide.shapes.add_textbox(Inches(1),Inches(.4),Inches(7),Inches(.5)).text='1. Choose the red colour.'
    slide.shapes.add_picture(io.BytesIO(png()),Inches(1),Inches(1),Inches(1))
    slide.shapes.add_textbox(Inches(1),Inches(3),Inches(7),Inches(2)).text='A) Red\nB) Blue\nAnswer: A'
    stream=io.BytesIO(); doc.save(stream)
    _,questions=parse_document_file(stream.getvalue(),'paper.pptx')
    assert questions[0]['correctAnswer']=='Red' and questions[0]['imageReference']


def test_invalid_pdf_and_locked_pdf_fail_cleanly():
    with pytest.raises(ValueError): parse_document_file(b'not a pdf','bad.pdf')
    import fitz
    with fitz.open() as doc:
        doc.new_page(); data=doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='owner',user_pw='test')
    with pytest.raises(ValueError,match='password protected'): parse_document_file(data,'locked.pdf')


def test_legacy_office_requires_converter_instead_of_raw_binary_decode(monkeypatch):
    monkeypatch.delenv('SHINE_LIBREOFFICE_CMD',raising=False)
    with patch('services.parser_v2.source_extraction.shutil.which',return_value=None), patch('services.parser_v2.source_extraction.Path.is_file',return_value=False):
        with pytest.raises(RuntimeError,match='LibreOffice'): parse_document_file(b'legacy bytes','paper.doc')


def test_multiframe_image_preserves_question_page_ownership():
    stream=io.BytesIO(); Image.new('RGB',(64,64),'red').save(stream,format='TIFF',save_all=True,append_images=[Image.new('RGB',(64,64),'blue')])
    with patch('services.parser_v2.ocr_service.OCRService.recognize',side_effect=[('1. First?\nA) Red\nB) Blue\nAnswer: A',90),('2. Second?\nA) Red\nB) Blue\nAnswer: B',91)]):
        _,questions=parse_document_file(stream.getvalue(),'scan.tiff')
    assert [q['pageNumber'] for q in questions]==[1,2]
    assert questions[0]['sourcePageImage']!=questions[1]['sourcePageImage']


def test_workbook_sheets_keep_their_own_headers():
    import openpyxl
    from openpyxl.drawing.image import Image as WorksheetImage
    book=openpyxl.Workbook(); first=book.active
    first.append(['Question','A','B','Answer','Section']); first.append(['Choose red','','Blue','A','Colours'])
    image=WorksheetImage(io.BytesIO(png())); image.anchor='B2'; first.add_image(image)
    second=book.create_sheet('Numbers'); second.append(['Answer','B','Question','A','Section'])
    second.append(['A','5','What is 2 + 2?','4','Numbers'])
    stream=io.BytesIO(); book.save(stream); book.close()
    sections,questions=parse_document_file(stream.getvalue(),'sheets.xlsx')
    assert len(questions)==2 and len({q['id'] for q in questions})==2
    assert 'data:image/png;base64,' in questions[0]['options'][0]
    assert questions[0]['correctAnswer']==questions[0]['options'][0]
    assert questions[1]['correctAnswer']=='4'


def test_svg_is_rasterized_and_external_references_are_rejected():
    source=b'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="100" height="80" fill="red"/></svg>'
    with patch('services.parser_v2.ocr_service.OCRService.recognize',return_value=('1. Choose red.\nA) Red\nB) Blue\nAnswer: A',90)):
        _,questions=parse_document_file(source,'shape.svg')
    assert questions[0]['sourcePageImage'].startswith('data:image/png;base64,')
    with pytest.raises(ValueError,match='embedded assets'):
        parse_document_file(b'<svg><image href="https://untrusted.invalid/image.png"/></svg>','external.svg')
