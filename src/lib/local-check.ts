import { z } from "zod";
import { expectedHomepageRedirect } from "./homepage-check";

export const LOCAL_CHECK_LIMIT = 25;
export const SHUTDOWN_SECONDS = 5;
export type LocalTarget = { id: string; name: string; url: string };
export type LocalJob = { version: 1; jobId: string; targets: LocalTarget[] };
const resultSchema = z.object({ id: z.uuid(), url: z.url().max(2048), status: z.enum(["working", "unavailable", "unexpected_redirect", "unconfirmed"]), reason: z.string().max(300), checkedAt: z.iso.datetime() }).strict();
const reportSchema = z.object({ version: z.literal(1), jobId: z.uuid(), results: z.array(resultSchema).max(LOCAL_CHECK_LIMIT) }).strict();
export type LocalResult = z.infer<typeof resultSchema>;

export function localTargetSafe(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && expectedHomepageRedirect(u, u) && !u.hash && !u.search && !/^localhost$|\.local$|\.localhost$/i.test(u.hostname);
  } catch { return false; }
}

export function parseLocalReport(input: unknown, job: LocalJob): LocalResult[] {
  const report = reportSchema.parse(input);
  if (report.jobId !== job.jobId) throw new Error("This report belongs to a different check. Prepare the matching check first.");
  const seen = new Set<string>();
  for (const result of report.results) {
    const target = job.targets.find((t) => t.id === result.id);
    if (!target || target.url !== result.url || seen.has(result.id)) throw new Error("Report contains an unexpected or repeated website.");
    seen.add(result.id);
  }
  if (report.results.length !== job.targets.length) throw new Error("The report is incomplete. Let the checks finish before importing it.");
  return report.results;
}

export function localCommand(host: string, port: string): string {
  if (!/^(?:[a-zA-Z0-9_.-]+@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(host)) throw new Error("Enter an SSH destination such as admin@your-server.example.");
  const n = Number(port);
  if (!/^\d+$/.test(port) || n < 1024 || n > 65535) throw new Error("Choose a local port between 1024 and 65535.");
  return `python3 local-socks5-check.py --job local-check-job.json --ssh ${host} --port ${n}`;
}