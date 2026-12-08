import { streamResponse } from "@lovable.dev/ai-gateway";
import type { DraftInput } from "./portal-message";

/** Rewrites the template in the person's tone. Uses only the given fields; adds no facts. */
export async function draftWithAi(d: DraftInput, template: string): Promise<string> {
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    instructions: `Rewrite this appointment-request message for a patient portal or contact form. Tone: ${d.style.tone}; length: ${d.style.length}. Keep every fact exactly as given and add none: no diagnoses, dates, insurance, names, phone numbers or emails that aren't in the draft. Keep the [Your name] and [Best phone number or way to reach you] placeholders. Plain text only, under 140 words.`,
    input: [{ role: "user", content: template }],
  });
  let text = "";
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") text += ev.delta;
  }
  return text.trim();
}
