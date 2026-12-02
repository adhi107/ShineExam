import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { apiGet } from "../services/api";
import SensitiveContent from "./SensitiveContent";
import { useScreenProtection } from "./useScreenProtection";

jest.mock("./useScreenProtection", () => ({
  useScreenProtection: jest.fn(),
}));
jest.mock("./SecurityContext", () => ({
  useSecurityContext: () => ({
    userId: "student-a",
    profile: { userId: "student-a", role: "answerer", tenantId: "A", sessionId: "active-session" },
    clearSession: jest.fn(),
  }),
}));
jest.mock("./DynamicWatermark", () => () => null);
jest.mock("../services/api", () => ({
  apiGet: jest.fn(),
  buildUrl: (path: string) => `/api${path}`,
  getAuthHeaders: () => ({ "X-Tenant-Id": "A" }),
}));

const mockPolicy = apiGet as jest.MockedFunction<typeof apiGet>;
const mockGuard = useScreenProtection as jest.MockedFunction<typeof useScreenProtection>;
const originalFetch = window.fetch;

beforeEach(() => {
  mockGuard.mockReturnValue({
    isPageHidden: false,
    isScreenSharing: false,
    isWindowBlurred: false,
    isPrintScreenAttempted: false,
    lockRemainingSeconds: 0,
    unlockScreenshotBlock: jest.fn(),
  });
  mockPolicy.mockResolvedValue({ screenshotProtectedModules: ["exam"] });
});

afterEach(() => {
  sessionStorage.clear();
  window.fetch = originalFetch;
});

test("a failed capture report never suspends the student locally", async () => {
  window.fetch = jest.fn().mockRejectedValue(new Error("Network unavailable"));
  render(<SensitiveContent module="exam">Exam questions</SensitiveContent>);
  await act(async () => {});
  const guard = mockGuard.mock.calls[mockGuard.mock.calls.length - 1][0];
  act(() => { guard?.onPrintScreenAttempt?.(); });
  expect(await screen.findByRole("status")).toHaveTextContent("The capture report could not be saved.");
  expect(sessionStorage.getItem("account_permanently_blocked")).toBeNull();
  expect(screen.getByText("Exam questions")).toBeVisible();
});

test("a server-confirmed block hides protected content", async () => {
  window.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ blocked: true }) });
  render(<SensitiveContent module="exam">Exam questions</SensitiveContent>);
  await act(async () => {});
  const guard = mockGuard.mock.calls[mockGuard.mock.calls.length - 1][0];
  act(() => { guard?.onPrintScreenAttempt?.(); });
  await waitFor(() => expect(sessionStorage.getItem("account_permanently_blocked")).toBe("true"));
  expect(screen.getByText("Exam questions")).not.toBeVisible();
});
