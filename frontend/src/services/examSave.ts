import { apiPost, apiPut } from "./api";

const INLINE_IMAGE = /data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi;
const IMAGE_REFERENCE = "~shine-exam-image:";

export function compactExamPayload(exam: Record<string, unknown>) {
  const json = JSON.stringify(exam);
  if (json.length < 512 * 1024 || json.includes(IMAGE_REFERENCE)) return exam;

  const imageIndexes = new Map<string, number>();
  const packed = json.replace(INLINE_IMAGE, (image) => {
    let index = imageIndexes.get(image);
    if (index === undefined) {
      index = imageIndexes.size;
      imageIndexes.set(image, index);
    }
    return `${IMAGE_REFERENCE}${index}~`;
  });

  const compact = { examPayload: packed, embeddedImages: [...imageIndexes.keys()], tenantId: exam.tenantId };
  return imageIndexes.size && JSON.stringify(compact).length < json.length ? compact : exam;
}

export function saveExam(exam: Record<string, unknown>, examId?: string) {
  const payload = compactExamPayload(exam);
  return examId ? apiPut(`/admin/exams/${examId}`, payload) : apiPost("/admin/exams", payload);
}
