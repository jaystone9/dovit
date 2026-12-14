// Builds a ranked shortlist from saved places, new ideas from Google, or a mix.
// Body: { prompt, list_id?, count?, source?: "saved"|"mix"|"new", as_user? }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { askJSON, findIdeas, MODE_TEXT } from "./ideas.ts";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const MAX_POOL = 600;
const escRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try { return await handle(req); } catch (e) { console.error(e); return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500, headers: cors }); }
});
async function handle(req: Request) {
  const aKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!aKey) return Response.json({ error: "Shortlists aren't set up yet." }, { status: 503, headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } } });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401, headers: cors });
  const body = await req.json().catch(() => ({}));
  const prompt = String(body.prompt ?? "").trim().slice(0, 600);
  if (prompt.length < 4) return Response.json({ error: "Tell me what you're looking for first." }, { status: 400, headers: cors });
  const count = Math.min(Math.max(parseInt(body.count) || 5, 1), 15);
  const owner = body.as_user ?? user.id;
  const source = ["saved", "mix", "new"].includes(body.source) ? body.source : "saved";

  let ids: Set<string> | null = null;
  if (body.list_id) { const { data: li } = await db.from("list_items").select("save_id").eq("list_id", body.list_id); ids = new Set((li ?? []).map((x: any) => x.save_id)); }
  const all: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await db.from("saves").select("id, note, my_review, status, places(name, address, primary_type, types, mood, vibes, crowd_summary, rating, google_place_id)")
      .eq("owner", owner).not("place_id", "is", null).range(from, from + 999);
    if (!data?.length) break; all.push(...data); if (data.length < 1000) break;
  }
  let pool = all.filter((s: any) => s.places && (!ids || ids.has(s.id)));
  const q = prompt.toLowerCase();
  const tails = new Set<string>();
  pool.forEach((s: any) => (s.places.address ?? "").split(",").slice(-3).forEach((t: string) => { const w = t.replace(/[0-9〒-]/g, "").trim().toLowerCase(); if (w.length > 2) tails.add(w); }));
  const named = [...tails].filter((t) => new RegExp(`\\b${escRe(t)}\\b`).test(q));
  if (named.length) pool = pool.filter((s: any) => named.some((t) => (s.places.address ?? "").toLowerCase().includes(t)));
  const consideredAll = pool.length;
  if (source === "saved" && !pool.length) return Response.json({ error: "None of your looked-up places match that yet. Try “a mix” to add new ideas, or a different list." }, { status: 400, headers: cors });
  if (pool.length > MAX_POOL) pool = [...pool.filter((s: any) => s.note || s.my_review), ...pool.filter((s: any) => !(s.note || s.my_review))].slice(0, MAX_POOL);
  if (source === "new") pool = pool.slice(0, 60);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: allowed } = await admin.rpc("take_quota", { p_sku: "claude_shortlist" });
  if (!allowed) return Response.json({ error: "Shortlists are resting until next month." }, { status: 429, headers: cors });
  const { data: prof } = await db.from("profiles").select("taste").eq("id", owner).maybeSingle();

  let ideas: any[] = [];
  if (source !== "saved") {
    ideas = await findIdeas(admin, [prompt, prof?.taste && named.length ? `${prof.taste} in ${named[0]}` : ""], null);
    const mine = new Set(all.map((s: any) => s.places?.google_place_id));
    ideas = ideas.filter((x) => !mine.has(x.gid));
  }
  if (!pool.length && !ideas.length) return Response.json({ error: "Couldn't find places for that. Try describing it differently." }, { status: 400, headers: cors });

  const rows = pool.map((s: any) => {
    const p = s.places, parts = (p.address ?? "").split(",").map((x: string) => x.trim()).filter(Boolean);
    return { id: s.id, name: p.name, kind: (p.primary_type ?? (p.types ?? [])[0] ?? "").replace(/_/g, " "), where: parts.slice(-3).join(", "),
      note: (s.note || s.my_review || "").slice(0, 140) || undefined, been: s.status === "been" || undefined,
      vibes: p.vibes?.length ? p.vibes.join(", ") : undefined, people_say: p.crowd_summary?.slice(0, 160) || undefined };
  });
  const newRows = ideas.map((x) => ({ id: "g:" + x.gid, name: x.name, kind: x.kind, where: (x.address ?? "").split(",").slice(-3).join(",").trim() }));
  const sys = `You help someone choose places. ${MODE_TEXT[source]} Pick up to ${count} that best fit their request and rank them.
Saved places have plain ids; NEW_IDEAS have ids starting "g:". Only use ids from these lists.
Judge by name, kind, location, their own note, vibes and what people say. You may use well-known general knowledge (for example that a town is known for hot springs) but say so plainly in "to_check", and never invent specific facts like prices, hours or distances. For new ideas, say why they suit this person's interests.
If fewer genuinely fit, return fewer and say why in "note". Write simply and warmly.
Answer with the answer tool, in this shape: {"title": string, "note": string, "picks": [{"id": string, "name": string, "where": string, "why": [string, string], "to_check": string}]}`;
  const msg = `Their request: ${prompt}\nWhat they love, in their words: ${prof?.taste ?? "(not written)"}\nTHEIR SAVED PLACES (${rows.length}):\n${JSON.stringify(rows)}\nNEW_IDEAS (${newRows.length}):\n${JSON.stringify(newRows)}`;
  const out: any = await askJSON(aKey, sys, msg, { type: "object", properties: { title: { type: "string" }, note: { type: "string" }, picks: { type: "array", items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, where: { type: "string" }, why: { type: "array", items: { type: "string" } }, to_check: { type: "string" } }, required: ["id", "name", "why"] } } }, required: ["title", "picks"] }, 2500);
  if (!out) return Response.json({ error: "Couldn't make the shortlist right now. Try again in a minute." }, { status: 502, headers: cors });
  const byG = new Map(ideas.map((x) => ["g:" + x.gid, x]));
  const valid = new Set(rows.map((x: any) => x.id));
  out.picks = (out.picks ?? []).filter((p: any) => valid.has(p.id) || byG.has(p.id)).map((p: any) => byG.has(p.id) ? { ...p, id: null, new: true, idea: byG.get(p.id) } : p);
  out.kind = "shortlist"; out.source = source; out.considered = consideredAll; out.looked_at = rows.length; out.ideas = ideas.length;
  const { data: saved } = await db.from("itineraries").insert({ owner, title: out.title, prompt, body: out }).select("id").single();
  return Response.json({ id: saved?.id, ...out }, { headers: cors });
}
