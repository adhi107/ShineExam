import React from 'react';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import TestInterface from './TestInterface';
import { apiPost } from '../services/api';

jest.mock('../services/api', () => ({ apiPost: jest.fn() }));
jest.mock('../security', () => ({ SensitiveContent: ({ children }: any) => <>{children}</> }));
jest.mock('./ShineLogo', () => () => <span>Portal</span>);
jest.mock('./QuestionNavigator', () => () => null);
jest.mock('./QuestionPanel', () => (props: any) => <div>
  <span aria-label="Current answer">{props.answer}</span>
  <button onClick={() => props.onAnswer('A')}>Choose A</button>
</div>);

const props = {
  userId: 'alice', examId: 'exam-1', testName: 'Assessment', duration: 0.25,
  questions: [{ id: 'q1', type: 'mcq' as const, question: 'Question', section: 'General', marks: 1, options: ['A', 'B'] }],
  onExit: jest.fn(),
};
const key = 'shine_exam_progress_A_exam-1_alice';
beforeEach(() => {
  jest.useFakeTimers();
  sessionStorage.clear();
  sessionStorage.setItem('tenantId', 'A');
  jest.spyOn(window, 'alert').mockImplementation(() => {});
  (apiPost as jest.Mock).mockImplementation(async (url: string) => {
    if (url.endsWith('/start')) return { attemptId: 'attempt-1', isResume: true, timeSpentSec: 0,
      updatedAt: '2026-01-01T00:00:00Z', answers: [{ questionId: 'q1', answer: 'B', marked: false }] };
    if (url.endsWith('/submit')) return { result: { attemptId: 'attempt-1', totalMarks: 1, scoredMarks: 1, percentage: 100, passed: true, percentile: 100 } };
    return { message: 'Saved' };
  });
});
afterEach(() => { cleanup(); jest.clearAllMocks(); jest.useRealTimers(); jest.restoreAllMocks(); sessionStorage.clear(); });

async function openAssessment() {
  await act(async () => { render(<TestInterface {...props} />); await Promise.resolve(); });
}

test('timer submission includes the answer edited after the countdown started', async () => {
  await openAssessment();
  fireEvent.click(screen.getByRole('button', { name: 'Choose A' }));
  await act(async () => { jest.advanceTimersByTime(16000); await Promise.resolve(); });
  const submissions = (apiPost as jest.Mock).mock.calls.filter(([url]) => url.endsWith('/submit'));
  expect(submissions).toHaveLength(1);
  expect(submissions[0][1].answers[0].answer).toBe('A');
});

test('background transition checkpoints the current response without waiting for debounce', async () => {
  await openAssessment();
  fireEvent.click(screen.getByRole('button', { name: 'Choose A' }));
  act(() => { window.dispatchEvent(new Event('shine:background')); });
  const checkpoint = JSON.parse(sessionStorage.getItem(key) || '{}');
  expect(checkpoint.answers[0].answer).toBe('A');
  expect(checkpoint.attemptId).toBe('attempt-1');
});

test('a newer offline checkpoint survives an older server resume response', async () => {
  sessionStorage.setItem(key, JSON.stringify({ attemptId: 'attempt-1', testStep: 'exam',
    savedAt: Date.parse('2026-01-02T00:00:00Z'), currentQuestionIndex: 0, timeLeft: 14,
    answers: [{ questionId: 'q1', answer: 'A', marked: false }] }));
  await openAssessment();
  expect(screen.getByLabelText('Current answer')).toHaveTextContent('A');
});
