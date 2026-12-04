"""Map source answers to complete option values without inferring missing choices."""

import re
import unicodedata


_ANSWER_PREFIX = re.compile(r"^(?:(?:correct|right)\s+)?ans(?:wer)?\b\.?(?:\s*[:=\-]\s*|\s+)", re.IGNORECASE)
_EXPLICIT_LABEL = re.compile(
    r"^(?:opt(?:ion)?\.?\s+([A-H1-8])|\(([A-H1-8])\)|\[([A-H1-8])\]|([A-H])[.):\-])"
    r"\s*[:.\-]?\s*(.*)$", re.IGNORECASE,
)
_BARE_LABEL = re.compile(r"[A-H]", re.IGNORECASE)
_MULTI_SEPARATOR = re.compile(r"\s*[,;&/+\u3001]\s*|\s+and\s+", re.IGNORECASE)


def _normal_text(value):
    text = unicodedata.normalize("NFC", str(value))
    return " ".join(text.split()).casefold()


def _exact_option(value, options):
    exact = [option for option in options if option == value]
    if not exact:
        clean = _normal_text(value).rstrip(".")
        exact = [option for option in options if _normal_text(option).rstrip(".") == clean]
    return exact[0] if len(exact) == 1 else ""


def _option_for_label(label, options):
    index = int(label) - 1 if label.isdigit() else ord(label.upper()) - ord("A")
    if 0 <= index < len(options) and options.count(options[index]) == 1:
        return options[index]
    return ""


def map_answer(value, options, *, label_first=False):
    """Accept explicit labels, exact option text, or a complete set of choices."""
    if value is None or value == "":
        return ""
    if isinstance(value, list):
        selected = []
        for entry in value:
            option = map_answer(entry, options, label_first=label_first)
            if not option:
                return ""
            for item in option if isinstance(option, list) else [option]:
                if item not in selected:
                    selected.append(item)
        return selected

    original = str(value).strip()
    text = _ANSWER_PREFIX.sub("", original).strip()
    if not text or not options:
        return text
    if label_first and _BARE_LABEL.fullmatch(text):
        return _option_for_label(text, options)
    exact = _exact_option(original, options) or _exact_option(text, options)
    if exact:
        return exact

    explicit = _EXPLICIT_LABEL.fullmatch(text)
    if explicit:
        label = next(group for group in explicit.groups()[:4] if group is not None)
        option = _option_for_label(label, options)
        description = explicit[5].strip()
        if option and (not description or _exact_option(description, options) == option):
            return option
        if not _MULTI_SEPARATOR.search(text):
            return ""
    if _BARE_LABEL.fullmatch(text):
        return _option_for_label(text, options)
    if re.fullmatch(r"[1-8]", text) and not any(re.search(r"\d", option) for option in options):
        return _option_for_label(text, options)
    if re.fullmatch(r"[+-]?\d+\s*/\s*[+-]?\d+", text):
        return ""

    parts = _MULTI_SEPARATOR.split(text)
    if len(parts) > 1:
        selected = map_answer(parts, options, label_first=label_first)
        return selected[0] if isinstance(selected, list) and len(selected) == 1 else selected
    return ""
