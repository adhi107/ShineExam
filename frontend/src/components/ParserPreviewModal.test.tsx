import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ParserPreviewModal } from "./ParserPreviewModal";

test("requires missing answers and keeps both selections for a multiple-choice key", () => {
  const onApprove = jest.fn();
  render(<ParserPreviewModal
    filename="paper.pdf"
    sections={[{ id: "s", name: "Section" }]}
    questions={[{
      id: "q", question: "Pick both colors.", type: "multiple", section: "s", marks: 1,
      options: ["Red", "Blue", "Yellow"], correctAnswer: "", validationStatus: "failed", answerReviewRequired: true,
    }]}
    stats={{ totalQuestions: 1, textQuestions: 1, chartQuestions: 0, tableQuestions: 0, passageBased: 0,
      imagesCount: 0, validationPassed: 0, needsReview: 1 }}
    onApprove={onApprove}
    onClose={jest.fn()}
  />);

  const approve = screen.getByRole("button", { name: /import 1 question/i }) as HTMLButtonElement;
  expect(approve.disabled).toBe(true);
  fireEvent.click(approve);
  expect(onApprove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /A\) Red/i }));
  fireEvent.click(screen.getByRole("button", { name: /B\) Blue/i }));
  expect(approve.disabled).toBe(false);
  fireEvent.click(approve);
  expect(onApprove.mock.calls[0][0][0].correctAnswer).toEqual(["Red", "Blue"]);
});
