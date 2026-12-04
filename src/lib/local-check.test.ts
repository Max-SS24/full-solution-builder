import { describe, expect, it } from "vitest";
import { LOCAL_CHECK_LIMIT, SHUTDOWN_SECONDS, localCommand, localTargetSafe, parseLocalReport, type LocalJob } from "./local-check";

const job: LocalJob = { version: 1, jobId: "00000000-0000-4000-8000-000000000001", targets: [{ id: "00000000-0000-4000-8000-000000000002", name: "Clinic", url: "https://clinic.example/" }] };
const result = { id: "00000000-0000-4000-8000-000000000002", url: "https://clinic.example/", status: "working", reason: "HTTPS loaded", checkedAt: "2026-12-04T05:00:00Z" };
const report = { version: 1, jobId: job.jobId, results: [result] };

describe("local proxy check boundaries", () => {
  it("requires the agreed five-second shutdown", () => expect(SHUTDOWN_SECONDS).toBe(5));
  it("bounds a local batch", () => expect(LOCAL_CHECK_LIMIT).toBe(25));
  it("accepts only the prepared website and run", () => expect(parseLocalReport(report, job)).toEqual([result]));
  it("rejects a different run", () => expect(() => parseLocalReport({ ...report, jobId: result.id }, job)).toThrow());
  it("rejects a changed URL", () => expect(() => parseLocalReport({ ...report, results: [{ ...result, url: "https://other.example/" }] }, job)).toThrow());
  it("rejects duplicates", () => expect(() => parseLocalReport({ ...report, results: [result, result] }, job)).toThrow());
  it("rejects incomplete reports", () => expect(() => parseLocalReport({ ...report, results: [] }, job)).toThrow());
  it("never turns an unconfirmed report into a pass", () => expect(parseLocalReport({ ...report, results: [{ ...result, status: "unconfirmed" }] }, job)[0]?.status).toBe("unconfirmed"));
  it("does not accept shell syntax as an SSH destination", () => expect(() => localCommand("host; curl other.example", "1080")).toThrow());
  it("uses the local checker with a script-managed SSH destination", () => expect(localCommand("admin@server.example", "1080")).toBe("python3 local-socks5-check.py --job local-check-job.json --ssh admin@server.example --port 1080"));
  it("rejects invalid ports", () => expect(() => localCommand("admin@server.example", "0")).toThrow());
  it.each(["http://clinic.example", "https://user:password@clinic.example", "https://localhost", "https://clinic.example:8443", "https://clinic.example/?token=secret"])("does not export unsafe target %s", (url) => expect(localTargetSafe(url)).toBe(false));
});