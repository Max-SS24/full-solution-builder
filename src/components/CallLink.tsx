import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneContact } from "@/lib/care-display";

export function CallLink({ phone, compact = false }: { phone: string; compact?: boolean }) {
  const contact = phoneContact(phone);
  if (!contact) return <span className="text-sm">Phone listed: {phone}</span>;
  return (
    <span className={compact ? "inline-flex flex-wrap items-center gap-x-2" : "grid gap-1"}>
      {compact ? <a href={contact.href} className="underline">{phone}</a> : (
        <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal border-2 border-ink">
          <a href={contact.href}><Phone aria-hidden="true" />Call {phone.split(/[,;]|\s+(?:ext|x|#)/i)[0]}</a>
        </Button>
      )}
      {contact.extension && <span className="text-xs font-semibold text-ink/75">Ask for extension {contact.extension}</span>}
    </span>
  );
}