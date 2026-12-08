import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, kindLabel } from "@/lib/feedback";

type Row = { id: string; kind: string; message: string; page: string | null; display_name: string | null; email: string | null; status: string; admin_note: string; created_at: string };
const STATUS_LABEL: Record<string, string> = { new: "New", reviewing: "Reviewing", resolved: "Resolved" };

export function useNewFeedbackCount(enabled: boolean) {
  return useQuery({
    queryKey: ["feedback-new"], enabled,
    queryFn: async () => {
      const { count, error } = await supabase.from("feedback").select("id", { count: "exact", head: true }).eq("status", "new");
      if (error) throw error;
      return count ?? 0;
    },
  });
}

export function FeedbackInbox() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>("all");
  const [kind, setKind] = useState<string>("all");
  const list = useQuery({
    queryKey: ["feedback", status, kind],
    queryFn: async () => {
      let q = supabase.from("feedback").select("id, kind, message, page, display_name, email, status, admin_note, created_at").order("created_at", { ascending: false }).limit(500);
      if (status !== "all") q = q.eq("status", status);
      if (kind !== "all") q = q.eq("kind", kind);
      const { data, error } = await q;
      if (error) throw error;
      return data as Row[];
    },
  });
  const save = async (id: string, s: string, note: string) => {
    const { error } = await supabase.rpc("update_feedback", { _id: id, _status: s, _note: note });
    if (error) { toast.error("Couldn't update this feedback."); return; }
    toast.success("Feedback updated");
    qc.invalidateQueries({ queryKey: ["feedback"] });
    qc.invalidateQueries({ queryKey: ["feedback-new"] });
  };
  const sel = "min-h-11 rounded-2xl border-[3px] border-ink bg-paper px-3 font-semibold";
  return (
    <section aria-labelledby="feedback-heading" className="mt-6">
      <h2 id="feedback-heading" className="font-display text-2xl font-bold">Feedback</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label htmlFor="fb-filter-status" className="flex items-center gap-2 font-semibold">Status</label>
          <select id="fb-filter-status" className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All</option>{FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        <label htmlFor="fb-filter-kind" className="flex items-center gap-2 font-semibold">Type</label>
          <select id="fb-filter-kind" className={sel} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">All</option>{FEEDBACK_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
      </div>
      {list.isLoading && <p className="mt-4">Loading…</p>}
      {list.error && <p role="alert" className="mt-4 text-coral">Couldn't load feedback.</p>}
      {list.data?.length === 0 && <p className="mt-4 text-ink/70">No feedback matches these filters.</p>}
      <ul className="mt-4 space-y-4">{list.data?.map((r) => <Item key={r.id} row={r} onSave={save} />)}</ul>
    </section>
  );
}

function Item({ row, onSave }: { row: Row; onSave: (id: string, s: string, n: string) => void }) {
  const [s, setS] = useState(row.status);
  const [note, setNote] = useState(row.admin_note);
  return (
    <li className="rounded-[22px] border-[3px] border-ink bg-paper p-4 shadow-hard">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-sun px-3 py-0.5 font-bold">{kindLabel(row.kind)}</span>
        <span className="rounded-full border-2 border-ink px-3 py-0.5 font-bold">{STATUS_LABEL[row.status] ?? row.status}</span>
        <span className="text-ink/60">{new Date(row.created_at).toLocaleString()}</span>
        {row.page && <span className="text-ink/60">· Page: {row.page}</span>}
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words">{row.message}</p>
      {(row.display_name || row.email) && <p className="mt-2 break-words text-sm text-ink/70">From: {row.display_name || "Name not provided"}{row.email && <> · <a className="font-semibold underline" href={`mailto:${row.email}`}>{row.email}</a></>}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-end">
        <label className="text-sm font-semibold">Status
          <select aria-label="Status" className="mt-1 block min-h-11 rounded-2xl border-[3px] border-ink bg-paper px-3" value={s} onChange={(e) => setS(e.target.value)}>
            {FEEDBACK_STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Admin note (private)
          <input className="mt-1 block min-h-11 w-full rounded-2xl border-[3px] border-ink bg-paper px-3" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button className="min-h-11" onClick={() => onSave(row.id, s, note)}>Save</Button>
      </div>
    </li>
  );
}
