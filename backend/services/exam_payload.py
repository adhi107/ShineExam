"""Expand the lossless image references used by large exam save requests."""

import json
import re

from flask import request
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

_IMAGE_PREFIX = "~shine-exam-image:"
_IMAGE_REFERENCE = re.compile(re.escape(_IMAGE_PREFIX) + r"([0-9]{1,8})~")
_INLINE_IMAGE = re.compile(r"data:image/[a-z0-9.+-]+;base64,[a-z0-9+/=]+", re.IGNORECASE | re.ASCII)
_MAX_EXAM_BYTES = 64 * 1024 * 1024


def read_exam_payload():
    body = request.get_json(silent=True)
    if body is None:
        return {}
    if not isinstance(body, dict):
        raise BadRequest("An exam must be a JSON object.")
    if "examPayload" not in body:
        return body

    packed = body["examPayload"]
    images = body.get("embeddedImages")
    if not isinstance(packed, str) or not isinstance(images, list):
        raise BadRequest("Invalid compact exam data.")
    if any(not isinstance(image, str) or not _INLINE_IMAGE.fullmatch(image) for image in images):
        raise BadRequest("Invalid embedded exam image.")

    size = len(packed.encode("utf-8", errors="surrogatepass"))
    references = 0
    for match in _IMAGE_REFERENCE.finditer(packed):
        index = int(match[1])
        if index >= len(images):
            raise BadRequest("An embedded exam image is missing.")
        references += 1
        size += len(images[index]) - len(match[0])
        if size > _MAX_EXAM_BYTES:
            raise RequestEntityTooLarge("This test is too large to save. Reduce the size of its images and try again.")
    if size > _MAX_EXAM_BYTES:
        raise RequestEntityTooLarge("This test is too large to save. Reduce the size of its images and try again.")
    if references != packed.count(_IMAGE_PREFIX):
        raise BadRequest("Invalid embedded exam image reference.")

    try:
        payload = json.loads(_IMAGE_REFERENCE.sub(lambda match: images[int(match[1])], packed))
    except (ValueError, RecursionError) as error:
        raise BadRequest("Invalid compact exam data.") from error
    if not isinstance(payload, dict) or payload.get("tenantId") != body.get("tenantId"):
        raise BadRequest("Invalid compact exam data.")
    return payload
