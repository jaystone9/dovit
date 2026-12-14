// Turns a place's Google reviews and description into Dovit's short readout:
// what people keep saying, one thing to know, and a few vibe words.
export async function summarize(p: { name: string; types?: string[]; editorial?: string | null; reviews?: any[] }) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key || !(p.reviews?.length || p.editorial)) return null;
  const prompt = `Place: ${p.name} (${(p.types ?? []).slice(0, 4).join(", ")})
Description: ${p.editorial ?? "none"}
Recent reviews:
${(p.reviews ?? []).map((r: any) => `- (${r.rating}/5) ${r.text ?? ""}`).join("\n").slice(0, 6000)}

Write, in plain warm English and only from what the reviews and description say:
crowd: one or two sentences on what people keep saying (the consensus, and any real split).
know: one practical thing to know before going (lines, booking, best time, what to order), starting lowercase.
vibes: 3 to 6 short lowercase vibe words or phrases someone might search for, like "quiet coffee", "date night", "rainy day", "views", "cheap eats", "locals".
Answer with only JSON: {"crowd": "...", "know": "...", "vibes": ["..."]}`;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("DOVIT_SUMMARY_MODEL") ?? "claude-haiku-5-5", max_tokens: 400, messages: [{ role: "user", content: prompt }] }),
    });
    const j = await r.json();
    const t: string = j.content?.find((c: any) => c.type === "text")?.text ?? "";
    const o = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    return { crowd_summary: o.crowd ?? null, know: o.know ?? null, vibes: Array.isArray(o.vibes) ? o.vibes.slice(0, 6) : null };
  } catch { return null; }
}
