// Finds real, currently listed places from Google to mix with someone's own saves.
// Uses only cheap "Pro" fields and counts against the monthly cap.
export const MODE_TEXT: Record<string, string> = {
  saved: "Use ONLY their saved places.",
  mix: "Use their saved places first, and add places from NEW_IDEAS only where they genuinely fit what this person loves. Aim for roughly a third new.",
  new: "Mostly use places from NEW_IDEAS that fit what this person loves. Include a saved place only if it is a perfect fit.",
};
export async function findIdeas(admin: any, queries: string[], near?: { lat: number; lng: number } | null, radiusM = 4000) {
  const key = Deno.env.get("GOOGLE_MAPS_API_KEY")!;
  const out = new Map<string, any>();
  for (const q of queries.filter(Boolean).slice(0, 2)) {
    const { data: ok } = await admin.rpc("take_quota", { p_sku: "google_search" });
    if (!ok) break;
    const body: any = { textQuery: q.slice(0, 200), pageSize: 15 };
    if (near) body.locationBias = { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: radiusM } };
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.photos,places.googleMapsUri" },
      body: JSON.stringify(body),
    });
    if (!r.ok) continue;
    for (const p of (await r.json()).places ?? []) if (!out.has(p.id)) out.set(p.id, {
      gid: p.id, name: p.displayName?.text, address: p.formattedAddress, lat: p.location?.latitude, lng: p.location?.longitude,
      kind: (p.primaryType ?? "").replace(/_/g, " "), photo: p.photos?.[0]?.name ?? null, maps_url: p.googleMapsUri,
    });
  }
  const ideas = [...out.values()];
  const photos = ideas.filter((x) => x.photo).map((x) => ({ name: x.photo }));
  if (photos.length) await admin.from("photo_allow").upsert(photos, { onConflict: "name", ignoreDuplicates: true });
  return ideas;
}

// Asks Claude for a structured answer through an "answer" tool. Falls back to reading JSON from plain text.
function parseLoose(text: string) {
  const i = text.indexOf("{"), j = text.lastIndexOf("}");
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(text.slice(i, j + 1)); } catch { return null; }
}
export async function askJSON(aKey: string, sys: string, msg: string, schema: any, maxTokens: number) {
  for (let attempt = 0; attempt < 2; attempt++, maxTokens *= 2) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "x-api-key": aKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("DOVIT_WRITER_MODEL") ?? "claude-sonnet-5-5", max_tokens: maxTokens,
        system: sys + "\nAlways give your final answer by calling the answer tool exactly once. Do not write the answer as text.",
        tools: [{ name: "answer", description: "Give your final answer.", input_schema: schema }], tool_choice: { type: "auto" },
        messages: [{ role: "user", content: msg }] }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("anthropic", r.status, JSON.stringify(j).slice(0, 300)); if (r.status < 500 && r.status !== 429) return null; continue; }
    if (j.stop_reason === "max_tokens") { console.error("answer cut off at", maxTokens, "tokens; retrying with more room"); continue; }
    const out = j.content?.find((c: any) => c.type === "tool_use")?.input;
    if (out && typeof out === "object") return out;
    const text = (j.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
    const loose = parseLoose(text);
    if (loose) return loose;
    console.error("no answer", attempt, j.stop_reason, text.slice(0, 200));
  }
  return null;
}

// Matches the AI's picks back to real places, forgiving small slips: a missing or extra "g:", stray spaces, or only a name.
export function resolvePicks(items: any, saved: { id: string; name?: string }[], ideas: any[]) {
  if (typeof items === "string") { try { items = JSON.parse(items); } catch { items = []; } }
  if (!Array.isArray(items)) return [];
  const norm = (t: any) => String(t ?? "").trim().toLowerCase();
  const savedById = new Map(saved.map((x) => [norm(x.id), x]));
  const ideaById = new Map(ideas.map((x) => [norm(x.gid), x]));
  const savedByName = new Map(saved.filter((x) => x.name).map((x) => [norm(x.name), x]));
  const ideaByName = new Map(ideas.filter((x) => x.name).map((x) => [norm(x.name), x]));
  const out: any[] = [], seen = new Set<string>();
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const raw = norm(it.id), bare = raw.replace(/^g:/, "");
    let s = savedById.get(raw) ?? savedById.get(bare);
    let g = s ? null : ideaById.get(bare);
    if (!s && !g) { s = savedByName.get(norm(it.name)); if (!s) g = ideaByName.get(norm(it.name)); }
    const key = s ? "s" + s.id : g ? "g" + g.gid : "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(s ? { ...it, id: s.id } : { ...it, id: null, new: true, idea: g });
  }
  return out;
}
