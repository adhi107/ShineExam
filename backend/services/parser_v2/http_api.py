from flask import jsonify, request
from services.parser_v2.document_parser import parse_document_file, validate_parsed_test_data

def parse_request():

    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    if not file or not file.filename:
        return jsonify({"error": "Selected file is empty"}), 400

    filename = file.filename
    try:
        from services.parser_v2.multimodal_parser import DocumentIngestionService
        file_bytes = file.read(DocumentIngestionService.MAX_FILE_BYTES + 1)
        if len(file_bytes) > DocumentIngestionService.MAX_FILE_BYTES:
            return jsonify({"error": "Document exceeds the 50 MB parsing limit. Split it into smaller files."}), 413
        if not file_bytes:
            return jsonify({"error": "Uploaded file is empty"}), 400

        sections, questions = parse_document_file(file_bytes, filename)
        if not questions:
            return jsonify({"error": "No questions could be parsed from the document. Please check the document structure."}), 400

        validation_report = validate_parsed_test_data(sections, questions)

        # Summarise context types & visual stats for frontend info panel & preview modal
        di_count = sum(1 for q in questions if q.get("contextType") == "table" or q.get("tableData"))
        passage_count = sum(1 for q in questions if q.get("contextType") == "passage")
        graph_count = sum(1 for q in questions if q.get("contextType") == "graph" or q.get("chartData"))
        image_count = sum(1 for q in questions if "data:image" in (q.get("context") or "") or "![" in (q.get("context") or ""))
        
        passed_count = sum(1 for q in questions if q.get("validationStatus") == "passed")
        needs_review_count = sum(1 for q in questions if q.get("validationStatus") != "passed")

        return jsonify({
            "success": True,
            "filename": filename,
            "sections": sections,
            "questions": questions,
            "totalParsed": len(questions),
            "validation": validation_report,
            "stats": {
                "totalQuestions": len(questions),
                "textQuestions": len(questions) - graph_count - di_count - passage_count,
                "chartQuestions": graph_count,
                "tableQuestions": di_count,
                "passageBased": passage_count,
                "imagesCount": image_count,
                "validationPassed": passed_count,
                "needsReview": needs_review_count,
                "dataInterpretation": di_count,
                "graphBased": graph_count,
                "plainMCQ": len(questions) - di_count - passage_count - graph_count,
            }
        })
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503
    except Exception:
        from flask import current_app
        current_app.logger.exception("Question document parsing failed")
        return jsonify({"error": "Unable to parse this document. Export a fresh PDF/DOCX or check the document format and retry."}), 422

