import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { apiGet } from "../services/api";
import AuditLogs from "./AuditLogs";

jest.mock("../services/api", () => ({ ...jest.requireActual("../services/api"), apiGet: jest.fn() }));

test("clearing an applied audit search reloads the full list and displays legacy timestamps in IST", async () => {
  const get = apiGet as jest.MockedFunction<typeof apiGet>;
  get.mockResolvedValue({
    logs: [{
      id: "event", action: "SESSION_CREATED", userId: "admin-a", severity: "info",
      ip: "127.0.0.1", userAgent: "", details: {}, timestamp: "2026-12-01 18:31:00.123456",
    }],
    pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    stats: { totalLogs: 1, loginsToday: 0, securityAlerts: 0, criticalEvents: 0 },
  });
  render(<AuditLogs />);
  expect(await screen.findByText(/02 Dec 2026.*00:01:00/)).toBeVisible();
  fireEvent.change(screen.getByPlaceholderText("Search User ID, Event Name, IP address..."), { target: { value: "admin-a" } });
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith(
    "/admin/audit-logs?search=admin-a&page=1&limit=25", { bypassCache: true },
  ));
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  await waitFor(() => expect(get).toHaveBeenLastCalledWith("/admin/audit-logs?page=1&limit=25", { bypassCache: true }));
});
