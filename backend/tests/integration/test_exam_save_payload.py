import json

from services import exam_payload


def test_compact_exam_saves_questions_answers_and_visuals_under_the_proxy_limit(real_system, monkeypatch):
    db = real_system.db
    app = real_system.app
    monkeypatch.setitem(app.config, "MAX_CONTENT_LENGTH", 1024 * 1024)
    client = app.test_client()
    auth = real_system.login("admin-a")
    image = "data:image/png;base64," + "A" * 140_000
    ref = "~shine-exam-image:0~"
    exam = {
        "testName": "Banking mock",
        "duration": 60,
        "sections": ["Banking"],
        "questions": [
            {"id": str(i), "type": "mcq", "question": f"Read chart {i}", "section": "Banking",
             "options": ["A", "B"], "correctAnswer": "B", "imageReference": ref,
             "context": f"![Chart]({ref})", "marks": 1, "visualReferences": [{"url": ref}]}
            for i in range(5)
        ],
    }
    encoded = json.dumps(exam)
    plain = encoded.replace(ref, image)
    assert len(plain) > 1024 * 1024
    assert client.post("/api/admin/exams", headers=auth, data=plain, content_type="application/json").status_code == 413

    packed = {"examPayload": encoded, "embeddedImages": [image]}
    created = client.post("/api/admin/exams", headers=auth, json=packed)
    assert created.status_code == 201
    exam_id = created.json["test"]["id"]
    url = f"/api/admin/exams/{exam_id}"
    assert db.exams.count_documents({"tenantId": "A"}) == 1
    detail = client.get(url, headers=auth).json["test"]
    assert len(detail["questions"]) == 5
    for question in detail["questions"]:
        assert question["imageReference"] == image
        assert question["context"] == f"![Chart]({image})"
        assert question["visualReferences"] == [{"url": image}]
        assert question["correctAnswer"] == "B"

    exam["questions"][0]["correctAnswer"] = "A"
    updated = client.put(url, headers=auth, json={**packed, "examPayload": json.dumps(exam)})
    assert updated.status_code == 200
    questions = client.get(url, headers=auth).json["test"]["questions"]
    assert questions[0]["correctAnswer"] == "A" and questions[0]["imageReference"] == image

    bad_image = {**packed, "embeddedImages": []}
    assert client.put(url, headers=auth, json=bad_image).status_code == 400
    monkeypatch.setattr(exam_payload, "_MAX_EXAM_BYTES", 1024)
    too_big = client.put(url, headers=auth, json=packed)
    assert too_big.status_code == 413 and "too large" in too_big.json["error"]
    assert client.get(url, headers=auth).json["test"]["questions"] == questions
