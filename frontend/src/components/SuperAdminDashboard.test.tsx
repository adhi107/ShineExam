import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { apiGet, apiPut } from "../services/api";
import SuperAdminDashboard from "./SuperAdminDashboard";

jest.mock("./TenantDomainSettings", () => () => null);
jest.mock("../services/api", () => ({ apiGet: jest.fn(), apiPut: jest.fn(), getMediaUrl: jest.fn() }));

afterEach(() => localStorage.clear());

test("Enrollment only changes state after the selected tenant returns the saved value", async () => {
  localStorage.setItem("superAdminActiveTab", "access");
  localStorage.setItem("superAdminSelectedTenantId", "B");
  (apiGet as jest.Mock).mockImplementation(async (path: string) =>
    path === "/super-admin/organizations" ? {
      organizations: [
        { id: "1", tenantId: "A", name: "Organization A", enabledModules: { enrollment: true } },
        { id: "2", tenantId: "B", name: "Organization B", enabledModules: { enrollment: true } },
      ],
    } : {},
  );
  const put = apiPut as jest.Mock;
  put.mockResolvedValueOnce({ tenantId: "B", modules: {} });
  put.mockResolvedValueOnce({ tenantId: "B", modules: { enrollment: false } });
  render(<SuperAdminDashboard onLogout={jest.fn()} />);
  const enrollment = screen.getByRole("switch", { name: "Enrollment & Optional" });
  await waitFor(() => expect(enrollment).toBeEnabled());
  fireEvent.click(enrollment);
  expect(await screen.findByText(/server did not save Enrollment/)).toBeInTheDocument();
  expect(enrollment).toHaveAttribute("aria-checked", "true");
  fireEvent.click(enrollment);
  await waitFor(() => expect(enrollment).toHaveAttribute("aria-checked", "false"));
  expect(put).toHaveBeenLastCalledWith("/super-admin/tenants/B/modules", { modules: { enrollment: false } });
});
