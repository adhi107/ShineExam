import json

from services.parser_v2.document_parser import parse_document_file


def parse(text, filename="paper.txt"):
    return parse_document_file(text.encode(), filename)[1]


def test_inline_explanations_do_not_replace_exact_numeric_and_fraction_answers():
    questions = parse("""
1. Which value equals the target?
A) 2
B) 12
Answer: 2
Explanation: Compare the target value to each choice.
2. What fraction is shown?
A) 1/2
B) 1
C) 2
Answer: 1/2
Explanation: One of two parts is shaded.
""")
    assert [q["correctAnswer"] for q in questions] == ["2", "1/2"]
    assert [q["correct_option_id"] for q in questions] == ["A", "A"]


def test_restart_numbering_and_section_answer_keys_keep_questions_associated():
    questions = parse("""
Section: Language
1. Which word means quick?
A) Fast
B) Slow
Answer key
1(A)
Section: Numbers
1. Which number is odd?
A) 2
B) 3
2. Which is greater?
A) 10
B) 4
Answers: 1-B 2-(A)
""")
    assert [q["correctAnswer"] for q in questions] == ["Fast", "3", "10"]


def test_key_tables_preserve_empty_cells_and_multi_select_labels():
    questions = parse("""
1. First selection?
A) Alpha
B) Beta
2. Second selection?
A) One
B) Two
3. Select the valid colors.
A) Red
B) Green
C) Blue
Answer Key
| Question | 1 | 2 | 3 |
| Answer | A | | (A) and (C) |
""")
    assert [q["correctAnswer"] for q in questions] == ["Alpha", "", ["Red", "Blue"]]
    assert questions[1]["answerReviewRequired"] is True
    assert questions[2]["type"] == "multiple"


def test_conflicting_sources_and_unmatched_partial_answers_require_review():
    questions = parse("""
1. Pick the correct value.
A) First
B) Second
Answer: A
2. Pick the correct phrase.
A) Very large
B) Very small
Answer: Very
3. Select all available options.
A) Yes
B) No
Answer: A and C
4. Which fraction is shown?
A) 1
B) 2
Answer: 1/2
Answer key
1. B
""")
    assert len(questions) == 4
    assert all(q["correctAnswer"] == "" and q["answerReviewRequired"] for q in questions)
    assert "conflicting answers" in questions[0]["validationError"]
    assert questions[2]["type"] == "multiple"


def test_structured_imports_share_exact_option_mapping():
    items = [{"question": "Is the statement valid?", "options": ["True", "False"], "correctAnswer": False},
             {"question": "Choose the exact number.", "options": ["1", "0"], "correctAnswer": 0}]
    parsed = parse(json.dumps(items), "paper.json")
    assert [q["correctAnswer"] for q in parsed] == ["False", "0"]
    parsed = parse("Question,A,B,Answer\nChoose the option,2,12,2\n", "paper.csv")
    assert parsed[0]["correctAnswer"] == "2"


def test_missing_option_cells_do_not_shift_the_answer_label():
    questions = parse("Question,A,B,C,Answer\nPick a letter,First,,Third,C\nPick another,First,,Third,B\n", "paper.csv")
    assert questions[0]["correctAnswer"] == "Third"
    assert questions[1]["correctAnswer"] == "" and questions[1]["answerReviewRequired"]
    questions = parse("1. Which one?\nA) First\nC) Third\nAnswer: C\n")
    assert questions[0]["correctAnswer"] == "Third"
