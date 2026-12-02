import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { apiGet } from "../services/api";
import BackendErrorLogs from "./BackendErrorLogs";

jest.mock("../services/api", () => ({ apiGet: jest.fn() }));

const fetchLogs = apiGet as jest.MockedFunction<typeof apiGet>;
const days = ["2026-12-02", "2026-12-01"];
const logs = Array.from({ length: 30 }, (_, index) => ({
  id: String(index),
  timestamp: "2026-12-01T18:31:00Z",
  kind: "api",
  error: `Test error ${index}`,
  file: index < 15 ? "routes/auth.py" : "routes/exam.py",
  line: 42,
  exception: null,
  status: index < 8 ? 401 : 503,
  operation: null,
  databaseCode: null,
  requestId: `request-${index}`,
  method: "POST",
  route: "/api/test",
}));

beforeEach(() => {
  fetchLogs.mockReset();
  fetchLogs.mockResolvedValue({ date: days[0], days, logs });
});

test("explains when file logging is disabled", async () => {
  fetchLogs.mockResolvedValueOnce({ date: days[0], days, enabled: false, logs: [] });
  render(<BackendErrorLogs />);
  expect(await screen.findByText("Backend error logging is disabled.")).toBeInTheDocument();
  expect(screen.queryByText("No errors recorded for this date.")).not.toBeInTheDocument();
});

test("paginates the selected day's entries and resets the page when page size changes", async () => {
  render(<BackendErrorLogs />);
  expect(await screen.findByText("1–25 of 30 events")).toBeInTheDocument();
  expect(screen.getAllByText("00:01:00")).toHaveLength(25);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("26–30 of 30 events")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Rows per page"), { target: { value: "10" } });
  expect(screen.getByText("1–10 of 30 events")).toBeInTheDocument();
  expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
});

test("combines status, source and search filters and can clear them", async () => {
  render(<BackendErrorLogs />);
  await screen.findByText("1–25 of 30 events");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(screen.getByLabelText("HTTP status"), { target: { value: "5xx" } });
  fireEvent.change(screen.getByLabelText("Source file"), { target: { value: "routes/auth.py" } });
  expect(screen.getByText("1–7 of 7 matching events")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "REQUEST-13" } });
  expect(screen.getByText("1–1 of 1 matching events")).toBeInTheDocument();
  expect(screen.getByText("Test error 13")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("HTTP status"), { target: { value: "401" } });
  expect(screen.getByText("No errors match these filters.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByText("1–25 of 30 events")).toBeInTheDocument();
  expect(fetchLogs).toHaveBeenCalledTimes(1);
});

test("loads a different day and removes previous log entries when a refresh fails", async () => {
  render(<BackendErrorLogs />);
  await screen.findByText("1–25 of 30 events");
  fetchLogs.mockResolvedValueOnce({ date: days[1], days, logs: [logs[29]] });
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: days[1] } });
  expect(await screen.findByText("Test error 29")).toBeInTheDocument();
  expect(fetchLogs).toHaveBeenLastCalledWith(`/super-admin/system/error-logs?date=${days[1]}`, { bypassCache: true });
  fetchLogs.mockRejectedValueOnce(new Error("Super administrator permission required"));
  fireEvent.click(screen.getByRole("button", { name: "Refresh errors" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load backend errors.");
  expect(screen.queryByText("Test error 29")).not.toBeInTheDocument();
});
