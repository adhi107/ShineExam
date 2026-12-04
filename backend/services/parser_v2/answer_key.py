"""Read explicit question-number/answer pairs from a printed key."""

import re
from collections import defaultdict


_QUESTION_NUMBER = r"(?:Q(?:uestion)?\.?\s*)?([0-9]{1,4})"
_QUESTION_TOKEN = re.compile(_QUESTION_NUMBER, re.IGNORECASE)
_ANSWER_LABEL = r"(?:\([A-H]\)|\[[A-H]\]|[A-H](?![A-Z0-9]))"
_LABEL_SET = _ANSWER_LABEL + r"(?:\s*(?:[,/&;+]|\band\b)\s*" + _ANSWER_LABEL + r")*"
_KEY_PAIR = re.compile(
    r"(?<!\w)" + _QUESTION_NUMBER + r"(?:\s*[.:)\-=\u2013\u2014]\s*|\s+|(?=\())(" + _LABEL_SET + r")",
    re.IGNORECASE,
)
_SINGLE_ROW = re.compile(_QUESTION_NUMBER + r"\s*[.:)\-=\u2013\u2014]\s*(\S.*)", re.IGNORECASE)
_LABEL_ONLY = re.compile(r"(?:Ans(?:wer)?\.?\s*[:=\-]?\s+)?" + _LABEL_SET, re.IGNORECASE)
_LABEL_HEADER = {"q", "no", "question", "questions", "question no", "question number"}
_ANSWER_HEADER = {"ans", "answer", "answers", "key", "correct answer"}


def _number(text):
    match = _QUESTION_TOKEN.fullmatch(text)
    return int(match[1]) if match else None


class AnswerKey:
    def __init__(self, section=None):
        self.section = section
        self.entries = defaultdict(set)
        self.pending_number = None
        self.column_numbers = []

    def _add(self, number, value):
        value = value.strip()
        if number is not None and value:
            self.entries[number].add(value)

    def read(self, line):
        if not line or line in ("[TABLE_START]", "[TABLE_END]"):
            return
        if "|" in line:
            # Preserve empty cells so a blank answer cannot shift the remaining key.
            cells = line.removeprefix("|").removesuffix("|").split("|")
            cells = [cell.strip() for cell in cells]
            header = cells[0].casefold().rstrip(".")
            if header in _LABEL_HEADER and all(_number(cell) is not None for cell in cells[1:]):
                self.column_numbers = [_number(cell) for cell in cells[1:]]
            elif header in _ANSWER_HEADER and self.column_numbers:
                for number, answer in zip(self.column_numbers, cells[1:]):
                    self._add(number, answer)
                self.column_numbers = []
            else:
                for number, answer in zip(cells[::2], cells[1::2]):
                    self._add(_number(number), answer)
            self.pending_number = None
            return

        pairs = list(_KEY_PAIR.finditer(line))
        if pairs and not _KEY_PAIR.sub("", line).strip(" ,;\t"):
            for pair in pairs:
                self._add(int(pair[1]), pair[2])
            self.pending_number = None
            return
        pair = _SINGLE_ROW.fullmatch(line)
        if pair:
            self._add(int(pair[1]), pair[2])
            self.pending_number = None
            return
        if self.pending_number is not None and _LABEL_ONLY.fullmatch(line):
            self._add(self.pending_number, line)
        if line.casefold().rstrip(".") not in _LABEL_HEADER | _ANSWER_HEADER:
            self.pending_number = _number(line)
