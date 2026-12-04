import { apiPost, apiPut } from "./api";
import { compactExamPayload, saveExam } from "./examSave";

jest.mock("./api");

test("creates and updates an image-heavy paper with one copy of each inline image", async () => {
  const firstImage = `data:image/png;base64,${"A".repeat(140_000)}`;
  const secondImage = `data:image/png;base64,${"B".repeat(140_000)}`;
  const exam = {
    tenantId: "A",
    questions: [
      { question: "Read the chart", context: `![Chart](${firstImage})`, correctAnswer: "A",
        visualReferences: [{ url: firstImage }, { url: secondImage }] },
      { question: "Compare both charts", imageReference: secondImage, correctAnswer: "B" },
    ],
  };

  await saveExam(exam);
  await saveExam(exam, "saved-exam");
  const packet = (apiPost as jest.Mock).mock.calls[0][1];
  expect(packet.embeddedImages).toEqual([firstImage, secondImage]);
  expect(packet.tenantId).toBe("A");
  expect(JSON.stringify(packet).length).toBeLessThan(JSON.stringify(exam).length);
  const unpacked = packet.examPayload.replace(/~shine-exam-image:([0-9]+)~/g, (_: string, index: string) =>
    packet.embeddedImages[Number(index)]
  );
  expect(JSON.parse(unpacked)).toEqual(exam);
  expect(apiPut).toHaveBeenCalledWith("/admin/exams/saved-exam", packet);
});

test("keeps the legacy request for a small exam or text that contains the reference prefix", () => {
  const exam = { questions: [{ question: "What is 2 + 2?", correctAnswer: "4" }] };
  const withReference = { questions: [{ question: "~shine-exam-image:0~", context: "x".repeat(525_000) }] };
  expect(compactExamPayload(exam)).toBe(exam);
  expect(compactExamPayload(withReference)).toBe(withReference);
});
