// Looks up a person's not-yet-matched saves in Google Places, once per real place,
// then writes Dovit's short readout (what people say, one thing to know, vibes).
// Sources: Takeout lists (title + URL with CID), starred places / reviews (title + coords),
// and Timeline visits (a Google place id, no title).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { summarize } from "./summarize.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const F = ["id", "displayName", "formattedAddress", "location", "primaryType", "types", "rating",
  "userRatingCount", "regularOpeningHours.weekdayDescriptions", "photos", "reviews", "editorialSummary", "googleMapsUri"];

function cidFromUrl(url: string | null): string | null {
  const m = url?.match(/0x[0-9a-f]+:0x([0-9a-f]+)/i);
  if (m) return BigInt("0x" + m[1]).toString();
  const c = url?.match(/[?&]cid=(\d+)/);
  return c ? c[1] : null;
}
function moodFor(types: string[] = []): string {
  const has = (...t: string[]) => t.some((x) => types.includes(x));
  if (has("bar", "night_club", "wine_bar", "pub", "cocktail_bar", "karaoke")) return "night";
  if (has("restaurant", "cafe", "coffee_shop", "bakery", "food", "meal_takeaway", "tea_house", "ice_cream_shop")) return "food";
  if (has("park", "natural_feature", "hiking_area", "beach", "national_park", "garden", "botanical_garden", "campground")) return "nature";
  if (has("museum", "art_gallery", "place_of_worship", "church", "hindu_temple", "buddhist_temple", "shrine", "tourist_attraction", "historical_landmark", "cultural_landmark", "performing_arts_theater")) return "art";
  return "other";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const key = Deno.env.get("GOOGLE_MAPS_API_KEY");
  if (!key) return Response.json({ error: "GOOGLE_MAPS_API_KEY is not set yet" }, { status: 503, headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return Response.json({ error: "not signed in" }, { status: 401, headers: cors });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const body = await req.json().catch(() => ({}));
  let owner = user.id;
  if (body.as_user && body.as_user !== user.id) {
    const { data: ok } = await admin.from("admin_emails").select("email").eq("email", user.email ?? "").maybeSingle();
    if (!ok) return Response.json({ error: "not allowed" }, { status: 403, headers: cors });
    owner = body.as_user;
  }
  const { data: pending } = await admin.from("saves").select("id, raw_title, raw_url, timeline_place_id")
    .eq("owner", owner).eq("lookup_status", "pending").limit(Math.min(body.limit ?? 15, 30));

  const out = { matched: 0, unsure: 0, failed: 0, remaining: 0 };
  for (const s of pending ?? []) {
    const cid = cidFromUrl(s.raw_url);
    const cached = s.timeline_place_id
      ? await admin.from("places").select("id").eq("google_place_id", s.timeline_place_id).maybeSingle()
      : cid ? await admin.from("places").select("id").eq("cid", cid).maybeSingle() : { data: null };
    if (cached.data) {
      await admin.from("saves").update({ place_id: cached.data.id, lookup_status: "matched" }).eq("id", s.id);
      out.matched++; continue;
    }
    try {
      let p: any = null, exact = false;
      if (s.timeline_place_id) {
        const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(s.timeline_place_id)}`, { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": F.join(",") } });
        p = r.ok ? await r.json() : null; exact = !!p?.id;
      } else if (s.raw_title) {
        const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": F.map((f) => "places." + f).join(",") },
          body: JSON.stringify({ textQuery: s.raw_title, pageSize: 5 }),
        });
        const results: any[] = (await r.json()).places ?? [];
        const hit = cid ? results.find((x) => x.googleMapsUri?.includes(`cid=${cid}`)) : undefined;
        p = hit ?? results[0]; exact = !!hit || !cid;
      }
      if (!p?.id) { await admin.from("saves").update({ lookup_status: "failed" }).eq("id", s.id); out.failed++; continue; }
      const existing = await admin.from("places").select("id").eq("google_place_id", p.id).maybeSingle();
      let placeId = existing.data?.id;
      if (!placeId) {
        const row: any = {
          google_place_id: p.id, cid: cid ?? cidFromUrl(p.googleMapsUri), name: p.displayName?.text ?? s.raw_title,
          address: p.formattedAddress, lat: p.location?.latitude, lng: p.location?.longitude,
          primary_type: p.primaryType, types: p.types, mood: moodFor(p.types), rating: p.rating, rating_count: p.userRatingCount,
          hours: p.regularOpeningHours?.weekdayDescriptions ?? null,
          photos: (p.photos ?? []).slice(0, 6).map((ph: any) => ({ name: ph.name, w: ph.widthPx, h: ph.heightPx, credit: ph.authorAttributions?.[0]?.displayName })),
          reviews: (p.reviews ?? []).map((rv: any) => ({ rating: rv.rating, text: rv.text?.text, when: rv.relativePublishTimeDescription, author: rv.authorAttribution?.displayName })),
          editorial_summary: p.editorialSummary?.text ?? null, maps_url: p.googleMapsUri, enriched_at: new Date().toISOString(),
        };
        const sum = await summarize({ name: row.name, types: row.types, editorial: row.editorial_summary, reviews: row.reviews });
        if (sum) Object.assign(row, sum);
        const ins = await admin.from("places").upsert(row, { onConflict: "google_place_id" }).select("id").single();
        placeId = ins.data!.id;
      }
      await admin.from("saves").update({ place_id: placeId, raw_title: s.raw_title ?? p.displayName?.text, lookup_status: exact ? "matched" : "unsure" }).eq("id", s.id);
      exact ? out.matched++ : out.unsure++;
    } catch (_e) {
      await admin.from("saves").update({ lookup_status: "failed" }).eq("id", s.id); out.failed++;
    }
  }
  const { count } = await admin.from("saves").select("id", { count: "exact", head: true }).eq("owner", owner).eq("lookup_status", "pending");
  out.remaining = count ?? 0;
  return Response.json(out, { headers: cors });
});
