// Plans a day from a person's saved places, new ideas from Google, or a mix.
// Body: { prompt, anchor_save_id?, anchor?: {lat,lng,name}, source?: "saved"|"mix"|"new", as_user? }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { askJSON, findIdeas, MODE_TEXT } from "./ideas.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const km = (a: any, b: any) => {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try { return await handle(req); } catch (e) { console.error(e); return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500, headers: cors }); }
});
async function handle(req: Request) {
  const aKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!aKey) return Response.json({ error: "Day planning isn't set up yet." }, { status: 503, headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } } });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401, headers: cors });
  const body = await req.json().catch(() => ({}));
  const owner = body.as_user ?? user.id;
  const source = ["saved", "mix", "new"].includes(body.source) ? body.source : "saved";

  const all: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await db.from("saves")
      .select("id, note, my_review, status, raw_title, places(name, lat, lng, mood, primary_type, vibes, crowd_summary, know, hours, address, google_place_id)")
      .eq("owner", owner).not("place_id", "is", null).range(from, from + 999);
    if (!data?.length) break; all.push(...data); if (data.length < 1000) break;
  }
  const located = all.filter((s: any) => s.places?.lat != null);
  const anchorSave: any = located.find((s: any) => s.id === body.anchor_save_id) ?? null;
  const center = anchorSave ? { lat: anchorSave.places.lat, lng: anchorSave.places.lng, name: anchorSave.places.name }
    : (body.anchor && typeof body.anchor.lat === "number") ? body.anchor : null;
  let pool: any[] = center ? located.map((s: any) => ({ ...s, d: km(center, s.places) })).filter((s: any) => s.d < 4).sort((a: any, b: any) => a.d - b.d).slice(0, 80) : located.slice(0, 150);
  if (source === "saved" && !pool.length) return Response.json({ error: center ? "You don't have saved places within walking distance of there yet. Try “a mix” to add new ideas." : "None of your places have been looked up yet. Give it a few minutes." }, { status: 400, headers: cors });
  if (source === "new") pool = pool.slice(0, 25);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: allowed } = await admin.rpc("take_quota", { p_sku: "claude_day" });
  if (!allowed) return Response.json({ error: "Day planning is resting until next month." }, { status: 429, headers: cors });
  const { data: prof } = await db.from("profiles").select("display_name, taste").eq("id", owner).maybeSingle();

  let ideas: any[] = [];
  if (source !== "saved") {
    const where = center?.name && center.name !== "Where you are" ? ` near ${center.name}` : "";
    ideas = await findIdeas(admin, [`${body.prompt}${where}`, prof?.taste ? `${prof.taste}${where}` : ""], center, 4000);
    const mine = new Set(located.map((s: any) => s.places.google_place_id));
    ideas = ideas.filter((x) => !mine.has(x.gid) && x.lat != null);
    if (center) ideas = ideas.filter((x) => km(center, x) < 6);
  }
  if (!pool.length && !ideas.length) return Response.json({ error: "Couldn't find places for that. Try describing it differently." }, { status: 400, headers: cors });

  const places = pool.map((s: any) => ({
    id: s.id, name: s.places.name, kind: s.places.primary_type, mood: s.places.mood, been: s.status === "been",
    my_note: s.note || s.my_review || null, vibes: s.places.vibes, people_say: s.places.crowd_summary, know: s.places.know,
    km_from_start: s.d != null ? Math.round(s.d * 100) / 100 : undefined, lat: s.places.lat, lng: s.places.lng, hours: s.places.hours?.slice(0, 7),
  }));
  const newIdeas = ideas.map((x) => ({ id: "g:" + x.gid, name: x.name, kind: x.kind, address: x.address, lat: x.lat, lng: x.lng }));

  const sys = `You plan one day for a person. ${MODE_TEXT[source]}
Saved places have plain ids; NEW_IDEAS have ids starting "g:". Only use ids from these lists.
Write warmly, simply and specifically, like a friend who read their notes. Quote their notes when useful. For new ideas, say plainly why they fit this person's interests, and never invent facts like prices or hours. Respect opening hours when given. Order stops so the walking makes sense using coordinates; estimate walk minutes at about 80 m per minute, written like "12 min walk".
Answer with the answer tool, in this shape: {"title": string, "stops": [{"time": "9:30", "id": string, "name": string, "walk": string, "why": string}], "left_out": [{"name": string, "why": string}]}. 4 to 9 stops.`;
  const msg = `Their request: ${body.prompt}\n${center ? `Starting point: ${center.name ?? "where they are now"}\n` : ""}What they love, in their words: ${prof?.taste ?? "(not written yet)"}\nTHEIR SAVED PLACES:\n${JSON.stringify(places)}\nNEW_IDEAS:\n${JSON.stringify(newIdeas)}`;
  const plan: any = await askJSON(aKey, sys, msg, { type: "object", properties: { title: { type: "string" }, stops: { type: "array", items: { type: "object", properties: { time: { type: "string" }, id: { type: "string" }, name: { type: "string" }, walk: { type: "string" }, why: { type: "string" } }, required: ["time", "id", "name", "why"] } }, left_out: { type: "array", items: { type: "object", properties: { name: { type: "string" }, why: { type: "string" } }, required: ["name", "why"] } } }, required: ["title", "stops"] }, 3000);
  if (!plan) return Response.json({ error: "Couldn't plan the day right now. Try again in a minute." }, { status: 502, headers: cors });
  const byG = new Map(ideas.map((x) => ["g:" + x.gid, x]));
  const savedIds = new Set(places.map((p) => p.id));
  plan.stops = (plan.stops ?? []).filter((st: any) => savedIds.has(st.id) || byG.has(st.id)).map((st: any) => byG.has(st.id) ? { ...st, new: true, idea: byG.get(st.id), id: null } : st);
  plan.source = source;
  const { data: saved } = await db.from("itineraries").insert({ owner, title: plan.title, prompt: body.prompt, anchor_save_id: anchorSave?.id ?? null, body: plan }).select("id").single();
  return Response.json({ id: saved?.id, ...plan }, { headers: cors });
}
