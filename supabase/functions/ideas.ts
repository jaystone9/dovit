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
