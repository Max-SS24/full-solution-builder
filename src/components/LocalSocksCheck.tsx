import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, MonitorCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { localCommand, localTargetSafe, LOCAL_CHECK_LIMIT, parseLocalReport, type LocalJob, type LocalResult, type LocalTarget } from "@/lib/local-check";
import { markManuallyValidated } from "@/lib/weekly-recheck.functions";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LocalSocksCheck({ targets, onSaved, small = false }: { targets: LocalTarget[]; onSaved: () => Promise<unknown>; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [job, setJob] = useState<LocalJob | null>(null);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("1080");
  const [results, setResults] = useState<LocalResult[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const mark = useServerFn(markManuallyValidated);
  // Refreshed provider URLs invalidate a report rather than validate another URL.
  useEffect(() => {
    if (job && job.targets.some((t) => !targets.some((current) => current.id === t.id && current.url === t.url))) {
      setResults([]); setSelected([]); setJob(null);
      setNote("These websites changed. Close this dialog and prepare a new check.");
    }
  }, [targets, job]);
  const prepare = () => {
    const safe = targets.filter((t) => localTargetSafe(t.url)).slice(0, LOCAL_CHECK_LIMIT);
    setJob({ version: 1, jobId: crypto.randomUUID(), targets: safe });
    setResults([]); setSelected([]); setSaved([]); setNote(""); setOpen(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(localCommand(host.trim(), port)); setNote("Command copied. Run it in the folder containing both downloads."); }
    catch (error) { setNote(error instanceof Error ? error.message : "Could not copy the command."); }
  };
  const importReport = async (file: File) => {
    if (!job) return;
    try {
      if (file.size > 100000) throw new Error("The report is too large.");
      const next = parseLocalReport(JSON.parse(await file.text()), job);
      setResults(next); setSelected([]); setSaved([]); setNote("Report loaded. Select only the successful websites you want to mark manually validated.");
    } catch (error) { setResults([]); setSelected([]); setNote(error instanceof Error ? error.message : "Could not read this report."); }
  };
  const save = async () => {
    setBusy(true); let completed = [...saved];
    try {
      for (const id of selected) {
        if (completed.includes(id)) continue;
        const result = results.find((r) => r.id === id && r.status === "working");
        if (!result || !targets.some((t) => t.id === id && t.url === result.url)) throw new Error("The website changed. Prepare a new check.");
        // Existing admin/MFA-checked RPC derives identity/time and appends history.
        // A local report is NOT independent evidence of care or certificate validity.
        await mark({ data: { id, validated: true, note: `Admin reviewed local SOCKS5 report; reported HTTPS load at ${result.checkedAt}. Local observation only; care and certificate evidence unchanged.` } });
        completed.push(id); setSaved([...completed]);
      }
      setSelected([]); setNote(`${completed.length} website checks marked manually validated. Care status and certificate restrictions are unchanged.`);
    } catch { setNote(`Saved ${completed.length}; remaining checks were not saved. Refresh or retry while signed in as an admin.`); }
    finally { await onSaved(); setBusy(false); }
  };
  return <>
    <Button variant="outline" size={small ? "sm" : "default"} className={small ? "mt-2 ml-1" : ""} disabled={!targets.some((t) => localTargetSafe(t.url))} onClick={prepare} aria-label={small ? `Local SOCKS5 check ${targets[0]?.name ?? "website"}` : "Local SOCKS5 check failed websites"}><MonitorCheck className="size-4" />Local SOCKS5 Check</Button>
    <Dialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Local SOCKS5 Check</DialogTitle><DialogDescription>{job?.targets.length ?? 0} websites · one script-owned SSH tunnel · closes 5 seconds after the report is saved.</DialogDescription></DialogHeader>
        <p className="text-sm">Requires Python 3.9+, curl, OpenSSH, and your own SSH server with key-based access already configured. No tabs open. Checks and website DNS use the proxy; a failed proxy never falls back to a direct connection. Your home connection still connects to your SSH server.</p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
          <label className="text-sm font-bold">SSH destination<input value={host} onChange={(e) => setHost(e.target.value)} placeholder="admin@your-server.example" autoComplete="off" className="mt-1 w-full rounded-md border-2 border-ink bg-paper p-2" /></label>
          <label className="text-sm font-bold">Local port<input value={port} onChange={(e) => setPort(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-md border-2 border-ink bg-paper p-2" /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { const a = document.createElement("a"); a.href = "/local-socks5-check.py"; a.download = "local-socks5-check.py"; a.click(); }}><Download className="size-4" />Download checker</Button>
          <Button variant="outline" disabled={!job?.targets.length} onClick={() => { if (job) download("local-check-job.json", JSON.stringify(job, null, 2)); }}><Download className="size-4" />Download website list</Button>
          <Button variant="outline" onClick={copy} disabled={!host.trim()}><Copy className="size-4" />Copy command</Button>
        </div>
        <p className="text-sm">Keep this dialog open while the command runs. Progress appears in your terminal. After completion, import the report here; nothing is automatically marked validated. An error or interruption closes the owned tunnel immediately. Existing VPNs and other tunnels are left alone.</p>
        <input ref={input} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Local SOCKS5 report" onChange={(e) => { const file = e.target.files?.[0]; if (file) void importReport(file); e.target.value = ""; }} />
        <Button variant="outline" disabled={!job || busy} onClick={() => input.current?.click()}><Upload className="size-4" />Import local-check-report.json</Button>
        {!!results.length && <>
          <div className="space-y-3 border-y border-ink/20 py-3">{results.map((r) => <label key={r.id} className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-4 shrink-0" disabled={busy || r.status !== "working" || saved.includes(r.id)} checked={selected.includes(r.id) || saved.includes(r.id)} onChange={(e) => setSelected((s) => e.target.checked ? [...s, r.id] : s.filter((id) => id !== r.id))} /><span className="min-w-0"><span className="block font-bold">{job?.targets.find((t) => t.id === r.id)?.name}</span><span className="block break-all">{r.url}</span><span className="block">{saved.includes(r.id) ? "Manually validated" : r.status === "working" ? "Reported successful — not independently verified" : r.status.replaceAll("_", " ")} · {r.reason}</span></span></label>)}</div>
          <Button disabled={busy || !selected.some((id) => !saved.includes(id))} onClick={() => void save()}>{busy ? "Saving…" : `Confirm manual validation (${selected.filter((id) => !saved.includes(id)).length})`}</Button>
        </>}
        <p role="status" aria-live="polite" className="text-sm">{note}</p>
      </DialogContent>
    </Dialog>
  </>;
}