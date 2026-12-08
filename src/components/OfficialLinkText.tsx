import { splitOfficialLinks } from "@/lib/official-links";

export function OfficialLinkText({ text }: { text: string }) {
  return <>{splitOfficialLinks(text).map((p, i) => p.href
    ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="break-all underline">{p.text}<span className="sr-only"> (opens in a new tab)</span></a>
    : <span key={i}>{p.text}</span>)}</>;
}
