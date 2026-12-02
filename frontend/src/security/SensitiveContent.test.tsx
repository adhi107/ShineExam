import React from "react";
import { act, render, screen } from "@testing-library/react";
import { apiGet } from "../services/api";
import SensitiveContent from "./SensitiveContent";
import { useScreenProtection } from "./useScreenProtection";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }), { virtual: true });
jest.mock("./useScreenProtection", () => ({
  useScreenProtection: jest.fn(),
}));
let mockRole: "answerer" | "admin";
jest.mock("./SecurityContext", () => ({
  useSecurityContext: () => ({
    userId: "student-a",
    profile: { userId: "student-a", role: mockRole, tenantId: "A", sessionId: "active-session" },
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
  mockRole = "answerer";
  mockGuard.mockClear();
  mockPolicy.mockClear();
  jest.spyOn(document, "hasFocus").mockReturnValue(true);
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
  jest.restoreAllMocks();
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

test("an in-app keyboard shortcut follows the server's warning policy", async () => {
  const fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ warned: true, message: "A capture attempt was recorded." }),
  });
  window.fetch = fetch;
  render(<SensitiveContent module="exam">Exam questions</SensitiveContent>);
  await act(async () => {});
  const guard = mockGuard.mock.calls[mockGuard.mock.calls.length - 1][0];
  act(() => { guard?.onPrintScreenAttempt?.(); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Capture warning");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ reason: "screenshot_shortcut", module: "exam" });
  expect(screen.getByText("Exam questions")).toBeVisible();
});

test.each(["admin", "unfocused student"])("capture reporting ignores %s", async (scenario) => {
  if (scenario === "admin") mockRole = "admin";
  else jest.spyOn(document, "hasFocus").mockReturnValue(false);
  window.fetch = jest.fn();
  render(<SensitiveContent module="exam">Exam questions</SensitiveContent>);
  await act(async () => {});
  const guard = mockGuard.mock.calls[mockGuard.mock.calls.length - 1][0];
  act(() => { guard?.onPrintScreenAttempt?.(); });
  expect(window.fetch).not.toHaveBeenCalled();
  if (scenario === "admin") {
    expect(guard?.onScreenShareStart).toBeUndefined();
  }
});

test("a server-confirmed recording block hides the student content", async () => {
  const fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ blocked: true, message: "Capture policy threshold reached." }),
  });
  window.fetch = fetch;
  render(<SensitiveContent module="exam">Exam questions</SensitiveContent>);
  await act(async () => {});
  const guard = mockGuard.mock.calls[mockGuard.mock.calls.length - 1][0];
  act(() => { guard?.onScreenShareStart?.(); });
  expect(await screen.findByRole("heading", { name: "Account Suspended" })).toBeInTheDocument();
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ reason: "recording_detected", module: "exam" });
  expect(screen.getByText("Exam questions")).not.toBeVisible();
});
