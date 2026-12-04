import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalSocksCheck } from "./LocalSocksCheck";

const mocks = vi.hoisted(() => ({ mark: vi.fn(async () => ({ ok: true })) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/weekly-recheck.functions", () => ({ markManuallyValidated: mocks.mark }));
const targets = [{ id: "00000000-0000-4000-8000-000000000002", name: "Clinic", url: "https://clinic.example/" }];
afterEach(() => { cleanup(); vi.restoreAllMocks(); mocks.mark.mockClear(); });

describe("local report administrator confirmation", () => {
  it("requires explicit admin confirmation; only successful reports can use manual validation", async () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000001");
    const saved = vi.fn(async () => {});
    const user = userEvent.setup();
    render(<LocalSocksCheck targets={targets} onSaved={saved} />);
    await user.click(screen.getByRole("button", { name: "Local SOCKS5 check failed websites" }));
    const file = new File([""], "local-check-report.json", { type: "application/json" });
    Object.defineProperty(file, "text", { value: async () => JSON.stringify({ version: 1, jobId: "00000000-0000-4000-8000-000000000001", results: [{ id: targets[0]?.id, url: targets[0]?.url, status: "working", reason: "HTTPS loaded", checkedAt: "2026-12-04T05:00:00Z" }] }) });
    await user.upload(screen.getByLabelText("Local SOCKS5 report"), file);
    const confirm = await screen.findByRole("button", { name: "Confirm manual validation (0)" });
    expect(confirm).toBeDisabled();
    expect(mocks.mark).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Confirm manual validation (1)" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(mocks.mark).toHaveBeenCalledExactlyOnceWith({ data: { id: targets[0]?.id, validated: true, note: "Admin reviewed local SOCKS5 report; reported HTTPS load at 2026-12-04T05:00:00Z. Local observation only; care and certificate evidence unchanged." } });
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
  it("never submits a firewall-blocked report", async () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000001");
    const user = userEvent.setup();
    render(<LocalSocksCheck targets={targets} onSaved={async () => {}} />);
    await user.click(screen.getByRole("button", { name: "Local SOCKS5 check failed websites" }));
    const file = new File([""], "report.json", { type: "application/json" });
    Object.defineProperty(file, "text", { value: async () => JSON.stringify({ version: 1, jobId: "00000000-0000-4000-8000-000000000001", results: [{ id: targets[0]?.id, url: targets[0]?.url, status: "unconfirmed", reason: "Firewall blocked", checkedAt: "2026-12-04T05:00:00Z" }] }) });
    await user.upload(screen.getByLabelText("Local SOCKS5 report"), file);
    await screen.findByRole("button", { name: "Confirm manual validation (0)" });
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(mocks.mark).not.toHaveBeenCalled();
  });
});