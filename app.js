// wander.earth — your saved places, made personal.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { ART, WOBBLE, FOOTER } from './art.js?v=17';

const SUPABASE_URL = 'https://mlmupewmjcfrjckkurwu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Ed860HAepDUk5YUSam0M0Q_c3Tm1_2X';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });

const COL = { nature: '#6E7F5C', art: '#A4533F', food: '#B8862F', night: '#5E4E73', other: '#8C7F70' };
const MOOD = { nature: 'Outdoors', art: 'Art & culture', food: 'Something to eat', night: 'After dark', other: 'Other' };
const MOODS = [['all', 'everything'], ['nature', 'the outdoors'], ['art', 'art & culture'], ['food', 'something to eat'], ['night', 'after dark'], ['noted', 'only my notes']];
const WALK_KM_PER_MIN = 0.08;

const S = {
  user: null, me: null, isAdmin: false, viewAs: null, viewAsName: '', view: 'nearby', src: (() => { try { return localStorage.getItem('we_src') || 'saved'; } catch { return 'saved'; } })(),
  saves: [], lists: [], loading: true, anchor: null, sel: null, mood: 'all', hideBeen: false,
  q: '', results: null, browse: null, plan: null, planBusy: false, plans: [],
  follows: [], shared: [], people: [], adminMenu: false, toast: '', busy: {}, shot: null,
  find: { q: '', results: null }, pending: null, requests: 0, here: null, recentAnchors: [],
};
const owner = () => S.viewAs || S.user?.id;
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = document.getElementById('app');

function toast(msg) { S.toast = msg; render(); clearTimeout(toast.t); toast.t = setTimeout(() => { S.toast = ''; render(); }, 3200); }
function km(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return Math.atan2(y, x); // radians, 0 = north, clockwise
}
const P = (s) => s.places || {};
const nameOf = (s) => P(s).name || s.raw_title || 'Untitled place';
const moodOf = (s) => P(s).mood || 'other';
const hasLoc = (s) => P(s).lat != null;
const listsOf = (s) => S.lists.filter((l) => (l.list_items || []).some((li) => li.save_id === s.id));
const mark = (s, size = 11, on = true) => `<span class="mk" style="width:${size}px;height:${size}px;border-color:${COL[moodOf(s)]};background:${s.status === 'been' ? 'transparent' : COL[moodOf(s)]};opacity:${on ? 1 : .2}"></span>`;

/* ---------- data ---------- */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  S.user = session?.user ?? null;
  sb.auth.onAuthStateChange((_e, sess) => {
    const was = S.user?.id; S.user = sess?.user ?? null;
    if (S.user && S.user.id !== was) loadAll(); else render();
  });
  if (S.user) await loadAll(); else { S.loading = false; render(); }
}

async function loadAll() {
  S.loading = true; render();
  const [{ data: me }, { data: admin }] = await Promise.all([
    sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle(),
    sb.rpc('is_admin'),
  ]);
  S.me = me; S.isAdmin = !!admin;
  restoreAnchor();
  await Promise.all([loadSaves(), loadRequests()]);
  S.loading = false;
  if (!S.saves.length && S.view === 'nearby') S.view = 'add';
  render(); pollPending();
}

async function loadSaves() {
  const o = owner();
  const cols = 'id, note, comment, status, raw_title, raw_url, source, my_rating, my_review, visit_count, last_visited, lookup_status, created_at, place_id, places(id, name, address, lat, lng, mood, primary_type, types, rating, rating_count, hours, vibes, crowd_summary, know, editorial_summary, maps_url, google_place_id, photos, enriched_at)';
  const all = [];
  for (let from = 0; from < 20000; from += 1000) { // the API returns at most 1,000 rows at a time
    const { data, error } = await sb.from('saves').select(cols).eq('owner', o).order('created_at', { ascending: false }).range(from, from + 999);
    if (error || !data?.length) break; all.push(...data); if (data.length < 1000) break;
  }
  const { data: lists } = await sb.from('lists').select('id, name, visibility, source, recommended_by, list_items(save_id)').eq('owner', o).order('name');
  S.saves = all; S.lists = lists || [];
  if (S.anchor && S.anchor !== 'here' && !S.saves.find((s) => s.id === S.anchor)) S.anchor = null;
}

/* ---------- views ---------- */
function render() {
  if (!S.user) return renderSignIn();
  const v = S.view;
  const nav = [['nearby', 'Wander nearby'], ['map', 'Map'], ['day', 'Plan & shortlist'], ['search', 'Search & lists'], ['add', 'Add places'], ['friends', 'Friends']];
  const body = S.loading ? `<div class="wrap"><p class="ital" style="font-size:24px">Gathering your places…</p></div>`
    : v === 'nearby' ? viewNearby() : v === 'map' ? viewMap() : v === 'day' ? viewDay() : v === 'search' ? viewSearch() : v === 'add' ? viewAdd() : viewFriends();
  const dot = S.requests ? '<i class="badge" aria-label="new friend request"></i>' : '';
  app.innerHTML = `
  <header class="top">
    <a class="mark" href="#" data-go="nearby" aria-label="wander.earth">wander<span style="color:var(--clay)">.earth</span></a>
    <nav class="nav" aria-label="Views">${nav.map(([k, l]) => `<button class="word ${v === k ? 'on' : ''}" data-go="${k}">${l}${k === 'friends' ? dot : ''}</button>`).join('')}</nav>
    <button class="acct" data-act="menu" aria-expanded="${S.adminMenu}"><span class="sc muted">Account</span> <span class="serif" style="font-size:20px">${esc(S.me?.display_name || 'You')}</span> <span aria-hidden="true">▾</span></button>
  </header>
  ${S.adminMenu ? accountMenu() : ''}
  ${S.viewAs ? `<div class="banner"><span>You're viewing <strong>${esc(S.viewAsName)}</strong>'s account as beta admin. Anything you change is changed for them.</span><button class="link" data-act="back-to-me">Back to my atlas</button></div>` : ''}
  <div class="rule-art">${WOBBLE}</div>
  ${body}
  <nav class="tabs" aria-label="Views">${tabBtn('nearby', 'Nearby', '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" fill="none"/>')}${tabBtn('map', 'Map', '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none"/><path d="M9 4v14M15 6v14" fill="none"/>')}${tabBtn('day', 'Plan', '<path d="M4 6h16M4 12h10M4 18h13" fill="none"/>')}${tabBtn('search', 'Search', '<circle cx="11" cy="11" r="6" fill="none"/><path d="M20 20l-4.5-4.5" fill="none"/>')}${tabBtn('add', 'Add', '<path d="M12 5v14M5 12h14" fill="none"/>')}${tabBtn('friends', 'Friends', '<circle cx="9" cy="9" r="3.2" fill="none"/><circle cx="16.5" cy="10" r="2.6" fill="none"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M14.5 15.2c2.6-.4 4.6.9 5.5 3.8" fill="none"/>', dot)}</nav>
  ${S.sel ? sheet() : ''}
  ${FOOTER}
  ${S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : ''}`;
  wire();
  if (v === 'map' && !S.loading) mountMap();
}
const tabBtn = (k, label, path, extra = '') => `<button class="${S.view === k ? 'on' : ''}" data-go="${k}" aria-label="${label}"><span style="position:relative;display:inline-block"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" fill="currentColor" aria-hidden="true">${path}</svg>${extra}</span><span>${label}</span></button>`;

function accountMenu() {
  return `<div class="panel">
    <form id="nameform" style="display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;max-width:520px">
      <div style="flex:1;min-width:200px"><label class="sc muted" for="dn">Your name in wander.earth</label>
      <input class="field" id="dn" value="${esc(S.me?.display_name || '')}" maxlength="40" autocomplete="nickname" placeholder="What friends will see"></div>
      <button class="link">Save</button></form>
    <form id="pwform" style="display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;max-width:520px;margin-top:14px">
      <div style="flex:1;min-width:200px"><label class="sc muted" for="npw">Set a new password</label>
      <input class="field" id="npw" type="password" minlength="8" autocomplete="new-password" placeholder="at least 8 characters"></div>
      <button class="link">Save</button></form>
    <div class="chipline" style="align-items:baseline;margin-top:14px"><span class="muted" style="font-size:14px">Signed in as ${esc(S.user.email)}</span><button class="btn" data-act="signout" style="min-height:40px;padding:8px 16px;box-shadow:none">Sign out</button></div>
    ${S.isAdmin ? `<div style="margin-top:14px"><div class="sc muted">Beta admin · only you see this</div>
      <div class="chipline" style="align-items:baseline;margin-top:4px"><span class="ital" style="font-size:20px">View as</span>
      ${S.people.length ? S.people.filter((p) => p.id !== S.user.id).map((p) => `<button class="word" data-viewas="${p.id}" data-name="${esc(p.display_name || p.email)}" style="color:var(--ink);text-decoration:underline;text-underline-offset:4px">${esc(p.display_name || p.email)}</button>`).join('') || '<span class="muted">nobody else has signed up yet</span>' : '<button class="link" data-act="load-people">show people</button>'}</div></div>` : ''}
  </div>`;
}

function renderSignIn() {
  const mode = S.busy.mode || 'in'; // in | new | link
  const sent = S.busy.sent;
  app.innerHTML = `<div class="wrap center signin-wrap"><div class="signin-art">${ART.sunrise}<div class="sticker" aria-hidden="true"><svg viewBox="0 0 120 120"><defs><path id="cir" d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0"/></defs><circle cx="60" cy="60" r="58" fill="#F7EFE6" stroke="#2A251F" stroke-width="1.4"/><text font-family="Hanken Grotesk" font-size="9.4" letter-spacing="1.4" fill="#2A251F"><textPath href="#cir">SLOW DAYS · SAVED PLACES · GOOD NOTES ·</textPath></text><circle cx="60" cy="60" r="9" fill="#E3A98F"/></svg></div></div><div class="signin">
    <div class="mark" style="font-size:56px">wander<span style="color:var(--clay)">.earth</span></div>
    <h1 style="margin-top:22px">Your saved places, <em>made personal.</em></h1>
    <p class="lede">Everything you've saved in Google Maps, your notes, and what people say about each place, turned into days worth having.</p>
    ${sent ? `<p class="lede" style="margin-top:32px"><span class="ital" style="font-size:24px">Check your email.</span><br>${esc(sent)}</p><button class="link" data-mode="in" style="margin-top:12px">Back</button>`
    : `<form id="signin" style="margin-top:36px;max-width:440px">
      <label class="ask" for="em">Your email</label>
      <input class="field" id="em" type="email" autocomplete="email" required placeholder="you@example.com" value="${esc(S.busy.email || '')}">
      ${mode !== 'link' ? `<label class="ask" for="pw" style="margin-top:18px">${mode === 'new' ? 'Choose a password' : 'Password'}</label>
      <input class="field" id="pw" type="password" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}" minlength="8" required placeholder="at least 8 characters">` : ''}
      ${mode === 'new' ? `<label class="ask" for="nm" style="margin-top:18px">What should wander.earth call you?</label><input class="field" id="nm" autocomplete="nickname" maxlength="40" placeholder="Your first name">` : ''}
      <button class="btn" style="margin-top:22px">${mode === 'new' ? 'Create my atlas' : mode === 'link' ? 'Email me a sign-in link' : 'Sign in'}</button>
      <p class="err" id="sierr" role="alert">${esc(S.busy.err || '')}</p>
      <div class="chipline" style="margin-top:6px">
        ${mode !== 'new' ? '<button type="button" class="link" data-mode="new">New here? Create an account</button>' : '<button type="button" class="link" data-mode="in">I already have an account</button>'}
        ${mode !== 'link' ? '<button type="button" class="link" data-mode="link">Email me a link instead</button>' : '<button type="button" class="link" data-mode="in">Use a password</button>'}
      </div>
      <p class="hint">wander.earth is in private beta.</p>
    </form>`}
  </div></div>${FOOTER}`;
  app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { S.busy.email = $('#em')?.value || S.busy.email; S.busy.mode = b.dataset.mode; S.busy.err = ''; S.busy.sent = null; renderSignIn(); }));
  $('#signin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#em').value.trim(); S.busy.email = email;
    const pw = $('#pw')?.value; let res;
    if (mode === 'link') res = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
    else if (mode === 'new') res = await sb.auth.signUp({ email, password: pw, options: { data: { display_name: $('#nm').value.trim() || undefined }, emailRedirectTo: location.origin + location.pathname } });
    else res = await sb.auth.signInWithPassword({ email, password: pw });
    if (res.error) {
      const m = res.error.message;
      S.busy.err = /rate limit/i.test(m) ? 'Too many emails went out this hour. Try again in a little while, or use a password.' : /Invalid login/i.test(m) ? 'That email and password don’t match. If you signed in with a link before, use “Email me a link instead”, then set a password from your name menu.' : /already registered/i.test(m) ? 'There’s already an account with that email. Sign in instead.' : m;
      return renderSignIn();
    }
    if (mode === 'link') { S.busy.sent = `We sent a sign-in link to ${email}. Open it on this device.`; return renderSignIn(); }
    if (mode === 'new' && !res.data.session) { S.busy.sent = `Almost there: confirm your email at ${email}, then come back and sign in.`; return renderSignIn(); }
  });
}

/* --- shared bits --- */
const photoName = (s) => P(s).photos?.[0]?.name;
const photoUrl = (name, w = 600) => `${SUPABASE_URL}/functions/v1/place-photo?n=${encodeURIComponent(name)}&w=${w}`;
const thumb = (s, size = 44) => photoName(s) ? `<img class="thumb" src="${photoUrl(photoName(s), 160)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">` : `<span class="thumb ph" style="width:${size}px;height:${size}px;background:${COL[moodOf(s)]}22"></span>`;
const dirUrl = (s) => `https://www.google.com/maps/dir/?api=1&destination=${P(s).lat},${P(s).lng}${P(s).google_place_id ? `&destination_place_id=${P(s).google_place_id}` : ''}&travelmode=walking`;
function anchorObj() {
  if (S.anchor === 'here' && S.here) return { id: 'here', places: { name: 'Where you are', lat: S.here.lat, lng: S.here.lng } };
  return S.saves.find((s) => s.id === S.anchor && hasLoc(s)) || null;
}

/* the add-a-place box: search Google by name, tap to save */
function findBox(id = 'fp') {
  const f = S.find;
  return `<form class="findbox" data-find="${id}"><label class="ask" for="${id}">Add a place by name</label>
    <div style="display:flex;gap:12px;align-items:flex-end"><input class="field big" id="${id}" type="search" autocomplete="off" placeholder="Kaikado Café, Kyoto" value="${esc(f.q)}" style="flex:1"><button class="btn">Find</button></div>
    ${f.busy ? '<p class="status">Looking…</p>' : ''}${f.err ? `<p class="err">${esc(f.err)}</p>` : ''}
    ${f.results?.length ? `<div style="margin-top:8px">${f.results.map((r, i) => `<div class="row" style="gap:14px">${r.photo ? `<img class="thumb" src="${photoUrl(r.photo, 160)}" alt="" width="48" height="48" style="width:48px;height:48px">` : '<span class="thumb ph" style="width:48px;height:48px"></span>'}
      <span class="grow"><span class="serif" style="font-size:21px">${esc(r.name)}</span><span class="sub">${[r.kind, r.address].filter(Boolean).map(esc).join(' · ')}</span></span>
      ${r.saved ? '<span class="ital" style="color:var(--sage);font-size:18px">Saved ✓</span>' : f.picked === i ? '' : `<button type="button" class="btn" data-pickfound="${i}" style="min-height:44px;padding:8px 16px">Add</button>`}</div>
      ${f.picked === i && !r.saved ? `<div class="panel" style="margin:4px 0 10px">
        <label class="sc" for="fnote" style="color:var(--clay)">Your note (optional)</label>
        <textarea class="field" id="fnote" rows="2" style="margin-top:6px" placeholder="Why you want to go, what to order, who told you…">${esc(f.note || '')}</textarea>
        <div class="chipline" style="margin-top:12px;align-items:baseline"><span class="muted" style="font-size:14px">I…</span>
          <button type="button" class="word ${f.status !== 'been' ? 'on' : ''}" data-fstatus="want" aria-pressed="${f.status !== 'been'}">want to go</button>
          <button type="button" class="word ${f.status === 'been' ? 'on' : ''}" data-fstatus="been" aria-pressed="${f.status === 'been'}">have been</button></div>
        <label style="display:block;margin-top:12px;font-size:15px">Put it on <select id="flist" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink);min-height:36px"><option value="">Added by me</option>${S.lists.filter((l) => l.name !== 'Added by me').map((l) => `<option value="${l.id}" ${f.list === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <div style="display:flex;gap:16px;align-items:center;margin-top:14px"><button type="button" class="btn" data-addfound="${i}" style="min-height:44px;padding:8px 18px">Save place</button><button type="button" class="link" data-act="cancel-pick">Cancel</button></div>
      </div>` : ''}`).join('')}</div>` : f.results && !f.busy ? '<p class="muted">Nothing found. Try adding the city, like “Kaikado Café Kyoto”.</p>' : ''}
  </form>`;
}

/* --- nearby / orbit --- */
function viewNearby() {
  const located = S.saves.filter(hasLoc);
  if (!located.length) return emptyState();
  const a = anchorObj();
  if (!a) return pickAnchor();
  const near = located.filter((s) => s.id !== a.id).map((s) => ({ s, d: km(P(a), P(s)) })).map((x) => ({ ...x, mins: Math.max(1, Math.round(x.d / WALK_KM_PER_MIN)) })).filter((x) => x.mins <= 30).sort((x, y) => x.mins - y.mins);
  const ok = (s) => (!S.hideBeen || s.status !== 'been') && (S.mood === 'all' || moodOf(s) === S.mood || (S.mood === 'noted' && (s.note || s.my_review)));
  const placed = []; // label boxes already drawn, in % of the orbit, so names don't pile on top of each other
  const dots = near.map(({ s, mins }) => {
    const r = Math.min(mins * 9.6, 296), t = bearing(P(a), P(s));
    const x = (320 + r * Math.sin(t)) / 6.4, y = (320 - r * Math.cos(t)) / 6.4, on = ok(s), sel = S.sel === s.id;
    const right = x > 66, w = Math.min(36, nameOf(s).length * 1.3 + 4), x0 = right ? x - w : x, box = [x0, y - 2.5, x0 + w, y + 2.5];
    const clash = placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    const label = on && (sel || !clash);
    if (label) placed.push(box);
    return `<button class="dot ${sel ? 'sel' : ''}" style="left:${x}%;top:${y}%;z-index:${sel ? 3 : 1}" data-open="${s.id}" aria-label="${esc(nameOf(s))}, ${mins} minute walk">${mark(s, sel ? 18 : 13, on)}${label ? `<b style="${right ? 'right:34px' : 'left:34px'}">${esc(nameOf(s))}</b>` : ''}</button>`;
  }).join('');
  const vis = near.filter(({ s }) => ok(s));
  const ring = (label, f) => { const items = vis.filter(f); return `<div style="margin-top:18px"><div class="ital muted" style="font-size:18px">${label}</div>${items.length ? items.map(({ s, mins }) => `<button class="row" data-open="${s.id}">${thumb(s, 40)}<span class="grow">${esc(nameOf(s))}<span class="sub">${MOOD[moodOf(s)]}${s.status === 'been' ? ' · been' : ''}</span></span><span class="muted" style="font-size:14px">${mins} min walk</span></button>`).join('') : '<div class="muted" style="padding:8px 0;font-size:15px">Nothing here for that mood.</div>'}</div>`; };
  const here = a.id === 'here';
  return `<main class="wrap"><div class="split"><section class="main">
    <div class="art">${ART.oak}</div><div class="sc eyebrow">${here ? 'Right now' : esc(cityOf(a)) + 'You’re headed to'}</div>
    <h1>${here ? 'What’s <em>near you</em>' : esc(nameOf(a))}</h1>
    <p class="lede">Everything you've saved within a 30-minute walk${here ? '' : ' of it'}, in rings of ten minutes. Tap any dot to see the place.</p>
    <div class="chipline" style="margin:14px 0 4px"><button class="link" data-act="change-anchor">Go somewhere else</button><button class="link" data-act="near-me">Use where I am</button>${here ? '' : `<a href="${dirUrl(a)}" target="_blank" rel="noopener">Directions there</a>`}</div>
    <div class="moods" role="group" aria-label="Filter by mood"><span class="lead">Show me</span>${MOODS.map(([k, l]) => `<button class="word ${S.mood === k ? 'on' : ''}" data-mood="${k}" aria-pressed="${S.mood === k}">${l}</button>`).join('')}</div>
    <div class="orbit">
      <svg class="bg" viewBox="0 0 640 640" aria-hidden="true">
        <circle cx="320" cy="320" r="150" fill="#EBD6C8" opacity=".7"/>
        <circle cx="320" cy="320" r="296" fill="none" stroke="#C9BBA8" stroke-width="1.2"/>
        <circle cx="320" cy="320" r="192" fill="none" stroke="#C9BBA8" stroke-width="1.2" stroke-dasharray="1 7" stroke-linecap="round"/>
        <circle cx="320" cy="320" r="96" fill="#F7EFE6" stroke="#B9A994" stroke-width="1.2"/>
        <text x="330" y="218" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">10 min walk</text>
        <text x="330" y="122" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">20 min</text>
        <text x="330" y="40" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">30 min</text>
        <g transform="translate(600 40)"><circle r="17" fill="#F7EFE6" stroke="#2A251F" stroke-width="1.2"/><path d="M0 -11 L5 4 L0 1 L-5 4Z" fill="#A4533F"/><text y="-21" text-anchor="middle" font-family="Hanken Grotesk" font-size="12" font-weight="600" fill="#2A251F">N</text></g>
        <circle cx="320" cy="320" r="11" fill="none" stroke="#2A251F" stroke-width="1.5"/><circle cx="320" cy="320" r="4" fill="#2A251F"/>
      </svg>${dots}
    </div>
    <p class="muted" style="text-align:center;font-size:14px;margin-top:14px">Up is north. Filled dots: places you want to go. Open dots: places you've been. <button class="link" data-act="been">${S.hideBeen ? 'Show' : 'Hide'} the places I've been.</button></p>
  </section>
  <aside class="side">
    ${here ? '' : `<button class="cta" data-open="${a.id}">About ${esc(nameOf(a))}</button>`}
    <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:8px;margin-top:26px"><h3 style="font-size:30px">Also nearby</h3><span class="muted" style="font-size:14px">${vis.length} of ${near.length}</span></div>
    ${ring('within 10 minutes', (x) => x.mins <= 10)}${ring('10 to 20 minutes', (x) => x.mins > 10 && x.mins <= 20)}${ring('20 to 30 minutes', (x) => x.mins > 20)}
    <button class="cta" style="margin-top:26px" data-act="day-from-here">Plan a day from here</button>
  </aside></div></main>`;
}

function pickAnchor() {
  const t = (S.busy.anchorq || '').trim().toLowerCase();
  const hits = t ? S.saves.filter(hasLoc).filter((s) => nameOf(s).toLowerCase().includes(t) || (P(s).address || '').toLowerCase().includes(t)).slice(0, 8) : [];
  const recent = (S.recentAnchors || []).map((id) => S.saves.find((s) => s.id === id)).filter(Boolean).slice(0, 5);
  return `<main class="wrap" style="max-width:860px"><div class="art">${ART.oak}</div>
    <div class="sc eyebrow">Wander nearby</div><h1>Where are you <em>headed?</em></h1>
    <p class="lede">Pick a place you saved, or use where you are now. We’ll show everything else you saved within a walk of it.</p>
    <div style="margin-top:26px"><button class="btn" data-act="near-me">Use where I am</button> ${S.busy.geo ? `<span class="status" style="margin-left:10px">${esc(S.busy.geo)}</span>` : ''}</div>
    <div style="margin-top:30px;clear:both"><label class="ask" for="anchorq">Or type a place you saved</label>
      <input class="field big" id="anchorq" autocomplete="off" placeholder="a café, a museum, a neighborhood…" value="${esc(S.busy.anchorq || '')}">
      <div id="anchorhits">${hits.map((s) => `<button class="row" data-anchor="${s.id}">${thumb(s, 40)}<span class="grow">${esc(nameOf(s))}<span class="sub">${esc(P(s).address || '')}</span></span></button>`).join('')}${t && !hits.length ? '<p class="muted">None of your saved places match that.</p>' : ''}</div></div>
    ${recent.length ? `<div style="margin-top:30px"><div class="sc muted">Recently</div>${recent.map((s) => `<button class="row" data-anchor="${s.id}">${thumb(s, 40)}<span class="grow">${esc(nameOf(s))}</span></button>`).join('')}</div>` : ''}
  </main>`;
}
const cityOf = (s) => { const parts = (P(s).address || '').split(',').map((x) => x.trim()); return parts.length > 2 ? parts[parts.length - 2].replace(/\d+/g, '').trim() + ' · ' : ''; };

function emptyState() {
  const pending = S.saves.filter((s) => s.lookup_status === 'pending').length;
  return `<main class="wrap"><div class="art">${ART.postcards}</div><div class="sc eyebrow">Nothing on the map yet</div><h1>Let's bring your <em>places in.</em></h1>
    <p class="lede">${pending ? `${pending} of your places are still being looked up in the background. You can close the app — they’ll be ready when you come back.` : 'The quickest start: type the name of a place you love.'}</p>
    <div style="margin-top:28px;max-width:640px;clear:both">${findBox('fp0')}</div></main>`;
}


/* --- the big map of everything saved --- */
function viewMap() {
  const located = S.saves.filter(hasLoc).length;
  return `<main class="wrap" style="padding-bottom:24px">
    <div class="sc eyebrow">Everything you’ve saved</div>
    <h1 style="font-size:clamp(36px,5vw,52px)">Your <em>map</em></h1>
    <div class="mapbar">
      <div class="moods" role="group" aria-label="Filter by mood"><span class="lead">Show me</span>${MOODS.map(([k, l]) => `<button class="word ${S.mood === k ? 'on' : ''}" data-mood="${k}" aria-pressed="${S.mood === k}">${l}</button>`).join('')}</div>
      <label style="font-size:15px">List <select id="maplist" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink);min-height:40px;max-width:60vw"><option value="">All lists</option>${S.lists.map((l) => `<option value="${l.id}" ${S.mapList === l.id ? 'selected' : ''}>${esc(l.name)} (${(l.list_items || []).length})</option>`).join('')}</select></label>
      <button class="link" data-act="map-near">Zoom to where I am</button>${S.mapOnly ? `<span>Showing your shortlist · <button class="link" data-act="map-all">show everything</button></span>` : ''}
    </div>
    <div id="map-slot" class="map-slot"></div>
    <p class="muted" style="font-size:14px;margin-top:10px">${located.toLocaleString()} of your places are on the map${S.pending ? ` · ${S.pending.toLocaleString()} more still being looked up` : ''}. Tap a dot to open it; tap a number to zoom in.</p>
  </main>`;
}
let LMAP = null, LLAYER = null, LMAPEL = null, LLOADING = null;
function loadLeaflet() {
  if (window.L?.markerClusterGroup) return Promise.resolve();
  if (LLOADING) return LLOADING;
  const css = (h) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.appendChild(l); };
  const js = (src) => new Promise((ok, no) => { const t = document.createElement('script'); t.src = src; t.onload = ok; t.onerror = no; document.head.appendChild(t); });
  css('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css');
  css('https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/MarkerCluster.css');
  LLOADING = js('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js').then(() => js('https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'));
  return LLOADING;
}
async function mountMap() {
  const slot = $('#map-slot'); if (!slot) return;
  try { await loadLeaflet(); } catch { slot.innerHTML = '<p class="err" style="padding:20px">The map couldn’t load. Check your connection and try again.</p>'; return; }
  if (!LMAPEL) {
    LMAPEL = document.createElement('div'); LMAPEL.className = 'leafmap';
    slot.appendChild(LMAPEL);
    LMAP = L.map(LMAPEL, { zoomControl: true, worldCopyJump: true }).setView([30, 0], 2);
    // Free OpenStreetMap tiles (no key, no billing; fine for a small beta). Attribution is required and shown.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(LMAP);
    LMAP._fitted = false;
  } else slot.appendChild(LMAPEL);
  setTimeout(() => LMAP.invalidateSize(), 0);
  drawMapDots();
}
function drawMapDots() {
  if (!LMAP) return;
  if (LLAYER) LMAP.removeLayer(LLAYER);
  LLAYER = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 44,
    iconCreateFunction: (c) => L.divIcon({ html: `<span>${c.getChildCount()}</span>`, className: 'clus', iconSize: [38, 38] }) });
  const ok = (s) => (S.mood === 'all' || moodOf(s) === S.mood || (S.mood === 'noted' && (s.note || s.my_review))) && (!S.mapList || listsOf(s).some((l) => l.id === S.mapList)) && (!S.mapOnly || S.mapOnly.has(s.id));
  const pts = [];
  S.saves.filter(hasLoc).filter(ok).forEach((s) => {
    const c = COL[moodOf(s)], been = s.status === 'been';
    const sel = S.sel === s.id;
    const m = L.marker([P(s).lat, P(s).lng], { title: nameOf(s), zIndexOffset: sel ? 1000 : 0, icon: L.divIcon({ className: 'pin' + (sel ? ' sel' : ''), html: `<i style="background:${been ? '#F7EFE6' : c};border-color:${c}"></i>`, iconSize: [18, 18] }) });
    if (sel) m.bindTooltip(esc(nameOf(s)), { permanent: true, direction: 'top', offset: [0, -12], className: 'pinlabel' });
    m.on('click', () => openPlace(s.id));
    LLAYER.addLayer(m); pts.push([P(s).lat, P(s).lng]);
  });
  LMAP.addLayer(LLAYER);
  if (pts.length && (!LMAP._fitted || S.mapRefit)) { LMAP.fitBounds(pts, { padding: [30, 30], maxZoom: 14 }); LMAP._fitted = true; S.mapRefit = false; }
}

/* --- place sheet --- */
function sheet() {
  const s = S.saves.find((x) => x.id === S.sel); if (!s) return '';
  const p = P(s), a = anchorObj();
  const mins = a && hasLoc(s) && a.id !== s.id ? Math.max(1, Math.round(km(P(a), p) / WALK_KM_PER_MIN)) : null;
  const inLists = listsOf(s).map((l) => l.id);
  const ph = p.photos?.[0];
  const loadingDetails = s.place_id && !p.enriched_at;
  return `<div class="sheet-bg" data-act="close"></div><section class="sheet" role="dialog" aria-label="${esc(nameOf(s))}">
    <button class="close" data-act="close" aria-label="Close">×</button>
    ${ph ? `<figure class="hero"><img src="${photoUrl(ph.name, 900)}" alt="${esc(nameOf(s))}"><figcaption>${ph.credit ? `Photo: ${esc(ph.credit)} · ` : ''}Google</figcaption></figure>` : ''}
    <div class="sc" style="color:${COL[moodOf(s)]}">${MOOD[moodOf(s)]}${p.primary_type ? ' · ' + esc(p.primary_type.replace(/_/g, ' ')) : ''}${mins ? ` · ${mins} min walk` : ''}</div>
    <h2 style="margin-top:10px">${esc(nameOf(s))}</h2>
    ${p.address ? `<div class="muted" style="font-size:14px;margin-top:4px">${esc(p.address)}</div>` : ''}
    <div class="actions">
      ${hasLoc(s) ? `<a class="btn" href="${dirUrl(s)}" target="_blank" rel="noopener">Directions</a>` : ''}
      ${hasLoc(s) ? `<button class="btn ghost" data-anchor="${s.id}">See what’s near this</button>` : ''}
    </div>
    <div class="chipline" style="margin-top:14px;align-items:baseline"><span class="muted" style="font-size:14px">I…</span>
      <button class="word ${s.status === 'want' ? 'on' : ''}" data-status="want" aria-pressed="${s.status === 'want'}">want to go</button>
      <button class="word ${s.status === 'been' ? 'on' : ''}" data-status="been" aria-pressed="${s.status === 'been'}">have been${s.visit_count ? ` · ${s.visit_count} visit${s.visit_count > 1 ? 's' : ''}` : ''}</button>
    </div>
    <blockquote class="note"><label class="sc" for="note" style="color:var(--clay)">Your note</label>
      <textarea class="field" id="note" rows="3" placeholder="Add a note for future you…" style="margin-top:6px">${esc(s.note || '')}</textarea>
      <button class="link" data-act="save-note" style="margin-top:6px">Save note</button></blockquote>
    ${s.my_review ? `<p class="quote">Your review${s.my_rating ? ` (${s.my_rating}★)` : ''}: “${esc(s.my_review)}”</p>` : ''}
    ${p.crowd_summary || p.editorial_summary ? `<div style="margin-top:24px"><div class="sc muted">What other people say${p.rating ? ` · ${p.rating}★ from ${p.rating_count?.toLocaleString?.() ?? p.rating_count} reviews` : ''}</div><p style="margin:6px 0 0">${esc(p.crowd_summary || p.editorial_summary)}</p></div>` : loadingDetails ? '<p class="muted ital" style="margin-top:22px;font-size:19px">Reading what people say…</p>' : s.lookup_status === 'pending' ? '<p class="muted" style="margin-top:22px">Still being looked up — check back in a few minutes.</p>' : ''}
    ${p.know ? `<p style="margin:14px 0 0"><em class="serif" style="font-size:20px">Good to know —</em> ${esc(p.know)}</p>` : ''}
    ${p.vibes?.length ? `<p class="muted" style="margin:14px 0 0;font-size:15px">Feels like: <span class="ital" style="font-size:18px;color:var(--ink)">${p.vibes.map(esc).join(', ')}</span></p>` : ''}
    ${p.hours?.length ? `<details style="margin-top:16px"><summary class="muted" style="cursor:pointer">Opening hours</summary><div style="font-size:14px;margin-top:6px">${p.hours.map(esc).join('<br>')}</div></details>` : ''}
    <div style="margin-top:26px"><div class="sc muted">On your lists — tap to add or remove</div><div class="chipline" style="margin-top:4px">${S.lists.map((l) => `<button class="word ${inLists.includes(l.id) ? 'on' : ''}" data-togglelist="${l.id}" aria-pressed="${inLists.includes(l.id)}" style="font-size:16px">${inLists.includes(l.id) ? '✓ ' : '+ '}${esc(l.name)}</button>`).join('') || '<span class="muted">No lists yet.</span>'}</div></div>
    ${p.maps_url ? `<p style="margin-top:22px"><a href="${esc(p.maps_url)}" target="_blank" rel="noopener">Open in Google Maps</a></p>` : ''}
    ${s.lookup_status === 'unsure' ? '<p class="hint" style="margin-top:10px">We matched this by name. If it looks like the wrong place, remove it and add it again by name.</p>' : ''}
    <div style="margin-top:30px;padding-top:14px;border-top:1px dotted var(--line)"><button class="link danger" data-act="remove-place">${S.busy.confirmRemove === s.id ? 'Tap again to remove it for good' : 'Remove this place'}</button></div>
  </section>`;
}

/* --- write a day --- */
const DAY_EXAMPLES = ['A slow morning: one great coffee, a walk somewhere green, lunch I’ve been meaning to try.', 'Art and culture all day, with a long lunch in the middle.', 'An easy evening: sunset somewhere pretty, then dinner and a drink nearby.'];
function planTabs() {
  const m = S.planMode || 'day';
  return `<div class="modes" role="tablist" aria-label="What to make"><button role="tab" class="mode ${m === 'day' ? 'on' : ''}" aria-selected="${m === 'day'}" data-mode="day">Plan a day</button><button role="tab" class="mode ${m === 'short' ? 'on' : ''}" aria-selected="${m === 'short'}" data-mode="short">Make a shortlist</button></div>`;
}
const SRC_LABEL = { saved: 'my saved places', mix: 'a mix', new: 'new ideas' };
function drawFrom() {
  const v = S.src || 'saved';
  return `<div style="margin-top:18px"><div class="sc muted">Draw from</div><div class="modes" role="radiogroup" aria-label="Draw from" style="margin-top:4px">${['saved', 'mix', 'new'].map((k) => `<button type="button" role="radio" class="mode ${v === k ? 'on' : ''}" aria-checked="${v === k}" data-src="${k}">${SRC_LABEL[k]}</button>`).join('')}</div>
    <p class="hint" style="margin-top:4px">${v === 'saved' ? 'Only places you’ve saved.' : v === 'mix' ? 'Your saved places first, plus a few new ones that fit what you love.' : 'Mostly new places that fit what you love, with a saved favorite if it fits.'}</p></div>`;
}
const ideaThumb = (x, size) => x?.photo ? `<img class="thumb" src="${photoUrl(x.photo, 160)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">` : `<span class="thumb ph" style="width:${size}px;height:${size}px"></span>`;
const newTag = '<span class="sc" style="font-size:11px;color:var(--clay);border-bottom:1px solid var(--clay);margin-left:2px">New idea</span>';
function ideaLinks(x, key) {
  if (!x) return '';
  const dir = x.lat != null ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}&destination_place_id=${encodeURIComponent(x.gid)}&travelmode=walking" target="_blank" rel="noopener" style="font-size:14px">Directions</a>` : '';
  const gm = x.maps_url ? `<a href="${esc(x.maps_url)}" target="_blank" rel="noopener" style="font-size:14px">Google Maps</a>` : '';
  const sv = x.saved ? '<span class="muted" style="font-size:14px">Saved ✓</span>' : `<button type="button" class="link" style="font-size:14px" data-saveidea="${key}">Save to my places</button>`;
  return `<div class="chipline" style="margin-top:6px">${sv}${dir}${gm}</div>`;
}
const SHORT_EXAMPLES = ['Top 5 villages I’ve saved in Japan that feel quiet and old, ideally near hot springs.', 'The best 3 places to stay from my Europe lists for a slow week by the sea.', 'Which of my saved LA restaurants are worth a special trip, and which can I skip?'];
function viewShortlist() {
  const r = S.short;
  return `<main class="wrap" style="max-width:980px">
    <div class="art">${ART.citrus}</div><div class="sc eyebrow">${(S.src || 'saved') === 'saved' ? 'From everything you’ve saved' : 'Your places, plus new ideas'}</div>
    <h1>${r?.title ? esc(r.title) : 'Make me <em>a shortlist</em>'}</h1>
    <p class="lede">Ask for the best few places for anything — a region, a kind of place, a feeling. You get a ranked shortlist with reasons, to look into and decide yourself.</p>
    <div style="clear:both;margin-top:22px">${planTabs()}</div>
    ${drawFrom()}
    <form id="shortform" style="margin-top:22px">
      <label class="ask" for="sq">What are you looking for?</label>
      <textarea class="field" id="sq" rows="3" style="margin-top:10px" placeholder="Describe it in your own words…">${esc(S.busy.sq || '')}</textarea>
      <div style="margin-top:10px"><div class="sc muted">Or start from one of these</div>${SHORT_EXAMPLES.map((x, i) => `<button type="button" class="example" data-sexample="${i}">${esc(x)}</button>`).join('')}</div>
      <div class="chipline" style="margin-top:16px;align-items:baseline;gap:8px 22px">
        <label style="font-size:15px">Look in <select id="slist" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink);min-height:40px;max-width:60vw"><option value="">all my places</option>${S.lists.map((l) => `<option value="${l.id}" ${S.busy.slist === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <label style="font-size:15px">How many <select id="scount" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink);min-height:40px">${[3, 5, 8, 10].map((n) => `<option ${+(S.busy.scount || 5) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <button class="btn" style="margin-top:18px" ${S.shortBusy ? 'disabled' : ''}>${S.shortBusy ? 'Reading your places…' : 'Make my shortlist'}</button>
      <p class="hint">${S.shortBusy ? 'This takes about 30 seconds.' : `Takes about 30 seconds. Drawing from ${SRC_LABEL[S.src || 'saved']}.`}</p>
    </form>
    ${r?.error ? `<p class="err">${esc(r.error)}</p>` : ''}
    ${r?.picks ? `<p class="muted" style="font-size:14px;margin-top:28px">Looked through ${(r.considered ?? r.looked_at ?? 0).toLocaleString()} of your places${r.considered > r.looked_at ? ` (the ${r.looked_at} with the most to go on)` : ''}${r.ideas ? ` and ${r.ideas} new ones` : ''}.${r.note ? ' ' + esc(r.note) : ''}</p>
      <ol class="shortlist">${r.picks.map((p, i) => { const s = p.id && S.saves.find((x) => x.id === p.id); return `<li><div class="rank">${i + 1}</div>${s ? thumb(s, 84) : p.new ? ideaThumb(p.idea, 84) : ''}<div style="flex:1;min-width:0">
        ${s ? `<button class="n" data-open="${p.id}">${esc(p.name)}</button>` : `<span class="n">${esc(p.name)}</span>`}${p.new ? ' ' + newTag : ''}<div class="muted" style="font-size:14px">${esc(p.where || '')}</div>
        <ul class="why">${(p.why || []).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
        ${p.to_check ? `<p class="check"><em class="serif">Worth checking —</em> ${esc(p.to_check)}</p>` : ''}
        ${p.new && !s ? ideaLinks(p.idea, 'short:' + i) : `<div class="chipline">${s && hasLoc(s) ? `<a href="${dirUrl(s)}" target="_blank" rel="noopener" style="font-size:14px">Directions</a>` : ''}${s && P(s).maps_url ? `<a href="${esc(P(s).maps_url)}" target="_blank" rel="noopener" style="font-size:14px">Google Maps</a>` : ''}</div>`}
      </div></li>`; }).join('')}</ol>
      ${r.picks.length ? `${r.picks.some((p) => !p.id) ? '<p class="hint">New ideas join the list once you save them to your places.</p>' : ''}<div class="actions"><button class="btn" data-act="short-save">Save these as a list</button><button class="btn ghost" data-act="short-map">See them on the map</button></div>` : ''}` : ''}
    ${S.plans.filter((p) => p.body?.kind === 'shortlist').length ? `<div style="margin-top:48px"><div class="sc muted">Shortlists you've made</div>${S.plans.filter((p) => p.body?.kind === 'shortlist').map((p) => `<button class="row" data-plan="${p.id}"><span class="grow serif" style="font-size:20px">${esc(p.title || p.prompt)}</span><span class="muted" style="font-size:13px">${new Date(p.created_at).toLocaleDateString()}</span></button>`).join('')}</div>` : ''}
  </main>`;
}
function viewDay() {
  if (S.planMode === 'short') return viewShortlist();
  const a = anchorObj();
  const plan = S.plan;
  return `<main class="wrap" style="max-width:980px">
    <div class="art">${ART.arc}</div><div class="sc eyebrow">${(S.src || 'saved') === 'saved' ? 'Written from your saved places' : 'Your places, plus new ideas'}</div>
    <h1>${plan?.title ? esc(plan.title) : 'Plan me <em>a day</em>'}</h1>
    <div style="clear:both;margin-top:22px">${planTabs()}</div>
    ${drawFrom()}
    <form id="dayform" style="margin-top:22px;clear:both">
      <label class="ask" for="ask">What kind of day do you want?</label>
      <textarea class="field" id="ask" rows="3" style="margin-top:10px" placeholder="Describe it in your own words…">${esc(S.busy.ask || '')}</textarea>
      <div style="margin-top:10px"><div class="sc muted">Or start from one of these</div>${DAY_EXAMPLES.map((x, i) => `<button type="button" class="example" data-example="${i}">${esc(x)}</button>`).join('')}</div>
      <p class="muted" style="font-size:15px;margin:14px 0 0">${a ? `Starting near <em class="serif" style="font-size:18px;color:var(--ink)">${esc(nameOf(a))}</em> · <button type="button" class="link" data-act="change-anchor">change</button>` : 'Tip: pick a starting point in Wander nearby first, or name a neighborhood above.'}</p>
      <button class="btn" style="margin-top:16px" ${S.planBusy ? 'disabled' : ''}>${S.planBusy ? 'Writing your day…' : 'Plan my day'}</button>
      ${S.planBusy ? `<p class="status ital" style="font-size:19px">${esc(S.busy.planMsg || 'Reading your saved places…')}</p><p class="hint">This takes about 30 seconds.</p>` : `<p class="hint">Takes about 30 seconds. Drawing from ${SRC_LABEL[S.src || 'saved']}.</p>`}
    </form>
    ${plan?.error ? `<p class="err">${esc(plan.error)}</p>` : ''}
    ${plan?.stops ? `<ol class="plan" style="margin-top:34px">${plan.stops.map((st, i) => { const s = st.id && S.saves.find((x) => x.id === st.id); return `<li><div class="t">${esc(st.time)}</div><div class="b"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${s ? thumb(s, 52) : st.new ? ideaThumb(st.idea, 52) : ''}${s ? `<button class="n" style="background:none;border:0;padding:0;text-align:left" data-open="${st.id}">${esc(st.name)}</button>` : `<span class="n">${esc(st.name)}</span>`}${st.new ? newTag : ''}<span class="muted" style="font-size:14px">${esc(st.walk || '')}</span></div><p style="margin:6px 0 0;color:var(--ink-2)">${esc(st.why)}</p>${st.new && !s ? ideaLinks(st.idea, 'day:' + i) : s && hasLoc(s) ? `<a href="${dirUrl(s)}" target="_blank" rel="noopener" style="font-size:14px">Directions</a>` : ''}</div></li>`; }).join('')}</ol>
      ${plan.left_out?.length ? `<div style="border-top:1px solid var(--ink);padding-top:22px;margin-top:8px"><div class="ital" style="font-size:24px">Left out, on purpose</div>${plan.left_out.map((l) => `<p style="margin:8px 0 0;color:var(--ink-2)"><strong>${esc(l.name)}</strong> — ${esc(l.why)}</p>`).join('')}</div>` : ''}` : ''}
    ${S.plans.filter((p) => p.body?.kind !== 'shortlist').length ? `<div style="margin-top:48px"><div class="sc muted">Days you've planned</div>${S.plans.filter((p) => p.body?.kind !== 'shortlist').map((p) => `<button class="row" data-plan="${p.id}"><span class="grow serif" style="font-size:20px">${esc(p.title || p.prompt)}</span><span class="muted" style="font-size:13px">${new Date(p.created_at).toLocaleDateString()}</span></button>`).join('')}</div>` : ''}
  </main>`;
}

/* --- search & lists --- */
function viewSearch() {
  const res = S.results;
  const bl = S.lists.find((l) => l.id === S.browse);
  let rows;
  if (S.q.trim()) rows = res || [];
  else rows = (S.browse ? S.saves.filter((s) => listsOf(s).some((l) => l.id === S.browse)) : S.saves).slice(0, 200).map((s) => ({ save_id: s.id, name: nameOf(s), note: s.note, matched_in: [] }));
  if (S.q.trim() && S.browse) rows = rows.filter((r) => S.saves.find((s) => s.id === r.save_id && listsOf(s).some((l) => l.id === S.browse)));
  const total = S.q.trim() ? rows.length : (S.browse ? (bl?.list_items || []).length : S.saves.length);
  return `<main class="wrap"><div class="split">
    <section class="side" style="max-width:380px;order:2">
      <div class="sc eyebrow">Your lists</div>
      <button class="row" data-browse=""><span class="grow serif" style="font-size:21px;${!S.browse ? 'font-style:italic;color:var(--clay)' : ''}">Everything</span><span class="muted" style="font-size:14px">${S.saves.length}</span></button>
      ${S.lists.map((l) => `<button class="row" data-browse="${l.id}"><span class="grow serif" style="font-size:21px;${S.browse === l.id ? 'font-style:italic;color:var(--clay)' : ''}">${esc(l.name)}</span><span class="muted" style="font-size:14px">${(l.list_items || []).length}</span></button>`).join('')}
      <form id="newlist" style="margin-top:26px"><label class="ask" for="nl" style="font-size:20px">Start a new list</label>
        <div style="display:flex;gap:12px;align-items:flex-end"><input class="field" id="nl" placeholder="Rainy day ideas" style="flex:1"><button class="btn" style="min-height:44px;padding:8px 16px">Create</button></div></form>
      <p class="hint">To put a place on a list, open the place and tap the list name.</p>
    </section>
    <section class="main" style="order:1">
      <div class="art">${ART.citrus}</div>
      <label class="ask" for="q" style="font-size:26px">Search your places</label>
      <p class="muted" style="margin:2px 0 0;font-size:15px">By name, your notes, what reviewers say, a feeling, or a kind of place.</p>
      <input class="field big" id="q" type="search" value="${esc(S.q)}" placeholder="quiet coffee, rainy day, temples…" autocomplete="off" style="clear:both">
      ${bl ? `<div class="listbar">
        ${S.busy.renaming === bl.id ? `<form id="renamelist" style="display:flex;gap:12px;align-items:flex-end;flex:1"><input class="field" id="rn" value="${esc(bl.name)}" style="flex:1"><button class="btn" style="min-height:44px;padding:8px 16px">Save</button><button type="button" class="link" data-act="cancel-rename">Cancel</button></form>`
          : `<span class="serif" style="font-size:24px;flex:1">${esc(bl.name)}</span><button class="link" data-act="rename-list">Rename</button><button class="link danger" data-act="delete-list">${S.busy.confirmDeleteList === bl.id ? 'Tap again to delete this list' : 'Delete list'}</button>`}
      </div>${S.busy.confirmDeleteList === bl.id ? '<p class="hint">Deleting a list keeps the places themselves — they just won’t be grouped anymore.</p>' : ''}` : ''}
      <p class="muted" style="font-size:14px;margin:12px 0 4px">${total} ${total === 1 ? 'place' : 'places'}${bl ? ` in ${esc(bl.name)}` : ''}${S.q.trim() ? ` matching “${esc(S.q.trim())}”` : ''}${!S.q.trim() && total > 200 ? ' · showing the 200 most recent — search to find the rest' : ''}</p>
      <div id="results">${rows.map((r) => { const s = S.saves.find((x) => x.id === r.save_id) || {}; return `<div class="result">${thumb(s, 56)}<div style="flex:1;min-width:0"><button class="name" data-open="${r.save_id}">${esc(r.name)}</button>
        <div class="muted" style="font-size:14px">${[P(s).primary_type?.replace(/_/g, ' '), listsOf(s).map((l) => l.name).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
        ${r.matched_in?.length ? `<div class="found">found in ${r.matched_in.map(esc).join(', ')}</div>` : ''}
        ${r.note ? `<p class="quote">“${esc(r.note)}”</p>` : ''}</div></div>`; }).join('')}</div>
      ${S.browse ? `<button class="cta" style="margin-top:18px" data-act="day-from-list">Plan a day from this list</button>` : ''}
      <div style="margin-top:40px;padding-top:20px;border-top:1px dotted var(--line)">${findBox('fp1')}</div>
    </section></div></main>`;
}

/* --- add places --- */
function viewAdd() {
  const st = S.busy;
  const pending = S.pending ?? S.saves.filter((s) => s.lookup_status === 'pending').length;
  return `<main class="wrap">
    <div class="art">${ART.postcards}</div>
    <div class="sc eyebrow">${S.viewAs ? `Adding to ${esc(S.viewAsName)}'s atlas` : 'Your own atlas, nobody else’s'}</div>
    <h1>${S.saves.length ? 'Add places' : `Welcome${S.me?.display_name && !S.viewAs ? ', <em>' + esc(S.me.display_name) + '.</em>' : '.'}`}</h1>
    <p class="lede">Only you see what you add here, unless you choose to share a list.</p>
    ${pending ? `<div class="panel" style="margin:24px 0 0;clear:both"><span class="ital" style="font-size:20px">${pending.toLocaleString()} places are being looked up in the background.</span><br><span class="muted" style="font-size:15px">You can close the app — they’ll keep filling in on their own. Each one shows up on your map as soon as it’s found.</span></div>` : ''}
    <div style="margin-top:40px;max-width:720px;clear:both">
      <div class="sc eyebrow">The quickest way</div>
      ${findBox('fp2')}
    </div>
    <div class="grid2" style="margin-top:56px">
      <div><h2 style="font-size:30px">From a screenshot</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">Saw a place on Instagram, TikTok, a menu or a sign? Add the screenshot and we’ll find the places in it. Nothing is saved until you say so.</p>
        ${S.shot ? shotReview() : `<label class="drop" data-drop="shot"><span class="ital">Choose screenshots</span><span style="font-size:14px">from your photos, or drag them here</span><input type="file" id="f-shot" accept="image/*" multiple></label>`}
        ${st.shotmsg ? `<p class="status">${esc(st.shotmsg)}</p>` : ''}</div>
      <div><h2 style="font-size:30px">Everything from Google Maps</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">Bring in all your saved lists and notes at once. Easiest on a computer:</p>
        <ol class="steps"><li>Go to <a href="https://takeout.google.com" target="_blank" rel="noopener">takeout.google.com</a> and click <strong>Deselect all</strong>.</li><li>Tick <strong>Saved</strong> and <strong>Maps (your places)</strong>, then <strong>Next step</strong> › <strong>Create export</strong>.</li><li>Google emails you a download (minutes to a few hours). Download it, then add it below — no need to open it.</li></ol>
        <label class="drop" data-drop="takeout"><span class="ital">Add the file from Google</span><span style="font-size:14px">usually named takeout-….zip</span><input type="file" id="f-takeout" accept=".zip,.csv,.json,application/zip,text/csv,application/json" multiple></label>
        ${st.takeout ? `<p class="status">${esc(st.takeout)}</p>` : ''}</div>
      <div><h2 style="font-size:30px">Places you’ve already been</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">If Google has been keeping your Timeline, every place you’ve visited can show up as “been”, with how often you went.</p>
        <ol class="steps"><li><strong>iPhone:</strong> open Google Maps › tap your picture › Settings › Personal content › <strong>Export Timeline data</strong>.</li><li><strong>Android:</strong> phone Settings › Location › Location services › Timeline › <strong>Export Timeline data</strong>.</li><li>Save the file, then add it below.</li></ol>
        <label class="drop" data-drop="timeline"><span class="ital">Add your Timeline file</span><span style="font-size:14px">usually named Timeline.json or location-history.json</span><input type="file" id="f-timeline" accept=".json,application/json"></label>
        ${st.timeline ? `<p class="status">${esc(st.timeline)}</p>` : ''}</div>
      <div><h2 style="font-size:30px">Tell us what you love</h2>
        <p style="margin:8px 0 14px;color:var(--ink-2)">A few words in your own voice. We use them, alongside your notes, when we plan your days.</p>
        <label for="taste" class="sc muted">I go out of my way for</label>
        <textarea class="field" id="taste" rows="3" style="margin-top:8px" placeholder="ceramics studios, natural wine, a hike that ends at a view…">${esc(S.viewAs ? (S.busy.otherTaste || '') : (S.me?.taste || ''))}</textarea>
        <button class="btn" data-act="save-taste" style="margin-top:12px;min-height:44px;padding:8px 18px">Save</button></div>
    </div></main>`;
}
function shotReview() {
  const sh = S.shot;
  if (sh.reading) return `<div class="panel" style="margin:18px 0 0"><span class="ital" style="font-size:20px">Reading your screenshot…</span><br><span class="muted" style="font-size:14px">About 10 seconds.</span></div>`;
  if (!sh.places.length) return `<div class="panel" style="margin:18px 0 0">We couldn’t find a place in that one. <button class="link" data-act="shot-clear">Try another</button></div>`;
  return `<div class="panel" style="margin:18px 0 0"><div class="sc muted">Found in your screenshot${sh.poster ? ` · from ${esc(sh.poster)}` : ''} · tap to keep or skip</div>
    ${sh.places.map((p, i) => `<div style="display:flex;gap:14px;align-items:center;padding:12px 0;border-bottom:1px dotted var(--line)"><div style="flex:1;min-width:0"><div class="serif" style="font-size:23px;line-height:1.15">${esc(p.name)}</div><div class="muted" style="font-size:14px">${[p.kind, p.city].filter(Boolean).map(esc).join(' · ')}</div>${p.why ? `<div style="font-size:14px;color:var(--ink-2)">“${esc(p.why)}”</div>` : ''}</div><button class="toggle ${p.keep ? 'on' : ''}" data-keep="${i}" aria-pressed="${p.keep}">${p.keep ? '✓ Keep' : 'Skip'}</button></div>`).join('')}
    <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-top:14px">
      <label style="font-size:14px">Save to <select id="shotlist" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink);min-height:36px"><option value="">From screenshots</option>${S.lists.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
      <span><button class="link" data-act="shot-clear" style="margin-right:16px">Cancel</button><button class="btn" data-act="shot-save" style="min-height:44px;padding:8px 18px">Save ${sh.places.filter((p) => p.keep).length}</button></span></div></div>`;
}

/* --- friends --- */
function viewFriends() {
  const iFollow = S.follows.filter((f) => f.i_am === 'follower');
  const followMe = S.follows.filter((f) => f.i_am === 'followee');
  const theirLists = S.shared;
  return `<main class="wrap"><div class="art">${ART.birds}</div><div class="sc eyebrow">Private by default</div><h1>Friends</h1>
    <p class="lede">Nobody sees your places unless you say so. When someone asks to follow you, you decide — and then they only see the lists you choose to share.</p>
    <div class="split" style="margin-top:40px;clear:both"><section class="main" style="flex-basis:380px">
      ${followMe.some((f) => f.status === 'pending') ? `<div class="panel" style="margin:0 0 20px"><span class="ital" style="font-size:20px">Someone wants to follow you.</span> Say yes or no below.</div>` : ''}
      <h3 style="border-bottom:1px solid var(--line);padding-bottom:8px">Who follows you</h3>
      ${followMe.map((f) => `<div class="row"><span class="grow"><span class="serif" style="font-size:24px">${esc(f.other_name)}</span><span class="sub">${f.status === 'accepted' ? 'Can see the lists you share' : 'Wants to follow you'}</span></span>${f.status === 'pending' ? `<button class="btn" data-accept="${f.follower}" style="min-height:40px;padding:6px 14px;margin-right:12px">Let them follow</button><button class="link" data-decline="${f.follower}">No thanks</button>` : `<button class="link" data-decline="${f.follower}" style="font-size:14px">Remove</button>`}</div>`).join('') || '<p class="muted">Nobody yet.</p>'}
      <h3 style="border-bottom:1px solid var(--line);padding:36px 0 8px">People you follow</h3>
      ${iFollow.map((f) => `<div class="row" style="justify-content:space-between"><span class="grow"><span class="serif" style="font-size:24px">${esc(f.other_name)}</span><span class="sub">${f.status === 'accepted' ? 'Following' : 'Asked — waiting for them to say yes'}</span></span><button class="link" data-unfollow="${f.followee}" style="font-size:14px">${f.status === 'accepted' ? 'Unfollow' : 'Cancel'}</button></div>`).join('') || '<p class="muted">Nobody yet.</p>'}
      <form id="follow" style="margin-top:22px"><label class="ask" for="fe" style="font-size:20px">Follow a friend</label>
        <div style="display:flex;gap:12px;align-items:flex-end"><input class="field" id="fe" type="email" placeholder="the email they use for wander.earth" style="flex:1"><button class="btn" style="min-height:44px;padding:8px 16px">Ask</button></div>
        <p class="hint">They’ll get a request next time they open wander.earth.</p></form>
      ${theirLists.length ? `<h3 style="border-bottom:1px solid var(--line);padding:36px 0 8px">Shared with you</h3>${theirLists.map((l) => `<details style="border-bottom:1px dotted var(--line);padding:10px 0"><summary class="serif" style="font-size:22px;cursor:pointer">${esc(l.name)} <span class="muted" style="font-size:14px;font-family:var(--sans)">· ${esc(l.owner_name)} · ${(l.items || []).length} places</span></summary>${(l.items || []).map((it) => `<div style="padding:8px 0 0 4px"><span class="serif" style="font-size:19px">${esc(it.name)}</span>${it.note ? `<div class="ital muted" style="font-size:16px">“${esc(it.note)}”</div>` : ''}</div>`).join('')}</details>`).join('')}` : ''}
    </section>
    <section class="side">
      <h3 style="border-bottom:1px solid var(--line);padding-bottom:8px">What your followers can see</h3>
      <p class="hint" style="margin-top:8px">Every list starts as just yours. Switch on the ones you want to share.</p>
      ${S.lists.map((l) => { const on = l.visibility === 'followers'; return `<div class="row" style="justify-content:space-between"><span class="grow"><span class="serif" style="font-size:21px">${esc(l.name)}</span><span class="sub">${on ? 'Shared with your followers' : 'Only you'}</span></span><button class="switch ${on ? 'on' : ''}" data-share="${l.id}" role="switch" aria-checked="${on}" aria-label="Share ${esc(l.name)} with followers"><i></i></button></div>`; }).join('') || '<p class="muted">No lists yet.</p>'}
    </section></div></main>`;
}

/* ---------- events ---------- */
function wire() {
  app.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); go(b.dataset.go); }));
  app.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openPlace(b.dataset.open)));
  app.querySelectorAll('[data-anchor]').forEach((b) => b.addEventListener('click', () => { setAnchor(b.dataset.anchor); S.sel = null; S.view = 'nearby'; render(); window.scrollTo(0, 0); }));
  app.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => { S.mood = b.dataset.mood; render(); }));
  app.querySelectorAll('[data-browse]').forEach((b) => b.addEventListener('click', () => { S.browse = b.dataset.browse || null; S.busy.renaming = null; S.busy.confirmDeleteList = null; render(); }));
  app.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); act(b.dataset.act); }));
  app.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => updateSave(S.sel, { status: b.dataset.status })));
  app.querySelectorAll('[data-togglelist]').forEach((b) => b.addEventListener('click', () => toggleList(S.sel, b.dataset.togglelist)));
  app.querySelectorAll('[data-viewas]').forEach((b) => b.addEventListener('click', () => viewAs(b.dataset.viewas, b.dataset.name)));
  app.querySelectorAll('[data-keep]').forEach((b) => b.addEventListener('click', () => { const p = S.shot.places[+b.dataset.keep]; p.keep = !p.keep; render(); }));
  app.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => shareList(b.dataset.share)));
  app.querySelectorAll('[data-accept]').forEach((b) => b.addEventListener('click', () => answerFollow(b.dataset.accept, true)));
  app.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => answerFollow(b.dataset.decline, false)));
  app.querySelectorAll('[data-unfollow]').forEach((b) => b.addEventListener('click', () => unfollow(b.dataset.unfollow)));
  app.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => { const p = S.plans.find((x) => x.id === b.dataset.plan); if (p.body?.kind === 'shortlist') S.short = { ...p.body, title: p.title }; else S.plan = p.body; render(); window.scrollTo(0, 0); }));
  app.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => { const a = $('#ask'), q = $('#sq'); if (a) S.busy.ask = a.value; if (q) S.busy.sq = q.value; S.src = b.dataset.src; try { localStorage.setItem('we_src', S.src); } catch {} render(); }));
  app.querySelectorAll('[data-saveidea]').forEach((b) => b.addEventListener('click', () => saveIdea(b.dataset.saveidea)));
  app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { S.planMode = b.dataset.mode; render(); }));
  app.querySelectorAll('[data-sexample]').forEach((b) => b.addEventListener('click', () => { S.busy.sq = SHORT_EXAMPLES[+b.dataset.sexample]; render(); $('#sq')?.focus(); }));
  $('#shortform')?.addEventListener('submit', (e) => { e.preventDefault(); makeShortlist(); });
  $('#sq')?.addEventListener('input', (e) => { S.busy.sq = e.target.value; });
  $('#slist')?.addEventListener('change', (e) => { S.busy.slist = e.target.value; });
  $('#scount')?.addEventListener('change', (e) => { S.busy.scount = e.target.value; });
  app.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => { S.busy.ask = DAY_EXAMPLES[+b.dataset.example]; render(); $('#ask')?.focus(); }));
  app.querySelectorAll('[data-pickfound]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); Object.assign(S.find, { picked: +b.dataset.pickfound, note: '', status: 'want', list: '' }); render(); $('#fnote')?.focus(); }));
  app.querySelectorAll('[data-fstatus]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); keepFindDraft(); S.find.status = b.dataset.fstatus; render(); }));
  app.querySelectorAll('[data-addfound]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); keepFindDraft(); addFound(+b.dataset.addfound); }));
  app.querySelectorAll('form.findbox').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); findPlaces(f.querySelector('input').value); }));

  const q = $('#q');
  if (q) { q.addEventListener('input', () => { S.q = q.value; clearTimeout(wire.t); wire.t = setTimeout(runSearch, 250); }); if (S.busy.focusQ) { S.busy.focusQ = false; } }
  const aq = $('#anchorq');
  aq?.addEventListener('input', () => { S.busy.anchorq = aq.value; const pos = aq.selectionStart; render(); const n = $('#anchorq'); n?.focus(); try { n.setSelectionRange(pos, pos); } catch {} });
  $('#dayform')?.addEventListener('submit', (e) => { e.preventDefault(); writeDay($('#ask').value); });
  $('#ask')?.addEventListener('input', (e) => { S.busy.ask = e.target.value; });
  $('#maplist')?.addEventListener('change', (e) => { S.mapList = e.target.value || null; S.mapRefit = true; render(); });
  $('#newlist')?.addEventListener('submit', (e) => { e.preventDefault(); newList($('#nl').value); });
  $('#renamelist')?.addEventListener('submit', (e) => { e.preventDefault(); renameList(S.browse, $('#rn').value); });
  $('#follow')?.addEventListener('submit', (e) => { e.preventDefault(); follow($('#fe').value); });
  $('#pwform')?.addEventListener('submit', async (e) => { e.preventDefault(); const p = $('#npw').value; if (p.length < 8) return toast('Use at least 8 characters.'); const { error } = await sb.auth.updateUser({ password: p }); toast(error ? error.message : 'Password saved. You can sign in with it anywhere now.'); });
  $('#nameform')?.addEventListener('submit', (e) => { e.preventDefault(); saveName($('#dn').value); });
  $('#f-takeout')?.addEventListener('change', (e) => importTakeout([...e.target.files]));
  $('#f-timeline')?.addEventListener('change', (e) => importTimeline(e.target.files[0]));
  $('#f-shot')?.addEventListener('change', (e) => readShots([...e.target.files]));
  app.querySelectorAll('.drop').forEach((d) => {
    d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('over'); });
    d.addEventListener('dragleave', () => d.classList.remove('over'));
    d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('over'); const files = [...e.dataTransfer.files]; const k = d.dataset.drop; k === 'takeout' ? importTakeout(files) : k === 'timeline' ? importTimeline(files[0]) : readShots(files); });
  });
}

function go(v) {
  S.view = v; S.sel = null; S.adminMenu = false; S.busy.focusQ = v === 'search';
  if (v === 'friends') loadFriends();
  if (v === 'day') loadPlans();
  if (v === 'add') pollPending();
  render(); window.scrollTo(0, 0);
}

async function act(a) {
  if (a === 'close') { S.sel = null; S.busy.confirmRemove = null; render(); }
  else if (a === 'been') { S.hideBeen = !S.hideBeen; render(); }
  else if (a === 'menu') { S.adminMenu = !S.adminMenu; render(); }
  else if (a === 'signout') { await sb.auth.signOut(); location.reload(); }
  else if (a === 'load-people') { const { data } = await sb.from('profiles').select('id, display_name, email').order('display_name'); S.people = data || []; render(); }
  else if (a === 'back-to-me') { S.viewAs = null; S.viewAsName = ''; S.sel = null; S.anchor = null; await loadSaves(); render(); }
  else if (a === 'save-taste') saveTaste();
  else if (a === 'save-note') { const n = $('#note'); if (n) updateSave(S.sel, { note: n.value.trim() || null }, true); }
  else if (a === 'change-anchor') { S.anchor = null; S.busy.anchorq = ''; S.view = 'nearby'; S.sel = null; render(); window.scrollTo(0, 0); }
  else if (a === 'near-me') nearMe();
  else if (a === 'short-save') saveShortAsList();
  else if (a === 'map-all') { S.mapOnly = null; S.mapRefit = true; render(); }
  else if (a === 'short-map') { S.mapOnly = new Set(S.short.picks.filter((p) => p.id).map((p) => p.id)); S.mapRefit = true; S.view = 'map'; render(); window.scrollTo(0, 0); }
  else if (a === 'map-near') { navigator.geolocation?.getCurrentPosition((p) => LMAP?.setView([p.coords.latitude, p.coords.longitude], 14), () => toast('Location is off for this site.')); }
  else if (a === 'day-from-here') { S.view = 'day'; loadPlans(); render(); window.scrollTo(0, 0); }
  else if (a === 'day-from-list') { const l = S.lists.find((x) => x.id === S.browse); S.busy.ask = `A good day using places from my “${l?.name}” list.`; S.view = 'day'; loadPlans(); render(); window.scrollTo(0, 0); }
  else if (a === 'shot-clear') { S.shot = null; render(); }
  else if (a === 'shot-save') saveShot();
  else if (a === 'remove-place') removePlace();
  else if (a === 'rename-list') { S.busy.renaming = S.browse; render(); $('#rn')?.focus(); }
  else if (a === 'cancel-rename') { S.busy.renaming = null; render(); }
  else if (a === 'cancel-pick') { S.find.picked = null; render(); }
  else if (a === 'delete-list') deleteList();
}

/* ---------- actions ---------- */
async function updateSave(id, patch, quiet) {
  const s = S.saves.find((x) => x.id === id); Object.assign(s, patch);
  const { error } = await sb.from('saves').update(patch).eq('id', id);
  if (error) toast(error.message); else if (!quiet) render(); else toast('Note saved.');
}
async function toggleList(saveId, listId) {
  const l = S.lists.find((x) => x.id === listId); const has = l.list_items.some((li) => li.save_id === saveId);
  if (has) { await sb.from('list_items').delete().eq('list_id', listId).eq('save_id', saveId); l.list_items = l.list_items.filter((li) => li.save_id !== saveId); }
  else { const { error } = await sb.from('list_items').insert({ list_id: listId, save_id: saveId }); if (error) return toast(error.message); l.list_items.push({ save_id: saveId }); }
  render();
}
async function newList(name) {
  name = name.trim(); if (!name) return;
  const { data, error } = await sb.from('lists').insert({ name, owner: owner(), source: 'manual' }).select('id, name, visibility, source, list_items(save_id)').single();
  if (error) return toast(error.code === '23505' ? 'You already have a list with that name.' : error.message);
  S.lists.push(data); S.lists.sort((a, b) => a.name.localeCompare(b.name)); S.browse = data.id; render();
}
async function runSearch() {
  const q = S.q.trim(); if (!q) { S.results = null; return renderKeepFocus(); }
  const { data, error } = await sb.rpc('search_saves', { q, as_user: S.viewAs });
  if (error) return toast(error.message);
  if (S.q.trim() === q) { S.results = data || []; renderKeepFocus(); }
}
function renderKeepFocus() { const q = $('#q'); const pos = q?.selectionStart; render(); const nq = $('#q'); if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} } }

async function writeDay(prompt) {
  prompt = prompt.trim(); if (!prompt) return;
  S.busy.ask = prompt; S.planBusy = true; S.plan = null; S.busy.planMsg = 'Reading your saved places…'; render();
  const msgs = ['Reading your notes…', 'Checking what’s open and how far apart things are…', 'Putting the day in a good order…', 'Almost there…'];
  let k = 0; const tick = setInterval(() => { S.busy.planMsg = msgs[Math.min(k++, msgs.length - 1)]; if (S.view === 'day') render(); }, 7000);
  const a = anchorObj();
  const { data, error } = await sb.functions.invoke('write-day', { body: { prompt, anchor_save_id: S.anchor === 'here' ? null : S.anchor, anchor: a ? { lat: P(a).lat, lng: P(a).lng, name: nameOf(a) } : null, source: S.src || 'saved', as_user: S.viewAs } });
  clearInterval(tick); S.planBusy = false;
  S.plan = error ? { error: await fnError(error) } : data;
  loadPlans(); render();
}
async function fnError(error) { try { const j = await error.context.json(); if (j?.error) return j.error; } catch {} return /Failed to send|fetch|network/i.test(error?.message || '') ? 'Couldn’t reach wander.earth just now. Check your connection and try again.' : 'Something went wrong. Please try again.'; }
async function loadPlans() { const { data } = await sb.from('itineraries').select('id, title, prompt, body, created_at').eq('owner', owner()).order('created_at', { ascending: false }).limit(20); S.plans = data || []; render(); }

async function saveName(name) {
  name = name.trim().slice(0, 40); if (!name) return toast('Pick a name with at least one letter.');
  const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', S.user.id);
  if (error) return toast(error.message);
  S.me.display_name = name; S.adminMenu = false; toast('Name saved.');
}
async function saveTaste() {
  const taste = $('#taste').value.trim();
  const { error } = await sb.from('profiles').update({ taste }).eq('id', owner());
  if (error) return toast(error.message);
  if (!S.viewAs) S.me.taste = taste; toast('Saved. Your days will lean this way.');
}

async function viewAs(id, name) {
  S.viewAs = id; S.viewAsName = name; S.adminMenu = false; S.sel = null; S.anchor = null; S.view = 'nearby';
  await sb.from('view_as_log').insert({ target_id: id });
  const { data } = await sb.from('profiles').select('taste').eq('id', id).maybeSingle(); S.busy.otherTaste = data?.taste || '';
  await loadSaves(); if (!S.saves.length) S.view = 'add'; render();
}

/* friends */
async function loadFriends() {
  const [{ data: f }, { data: lists }] = await Promise.all([
    sb.rpc('my_follows'),
    sb.from('lists').select('id, name, owner, list_items(save_id, saves(note, raw_title, places(name)))').neq('owner', S.user.id).eq('visibility', 'followers'),
  ]);
  S.follows = f || [];
  S.requests = S.follows.filter((x) => x.i_am === 'followee' && x.status === 'pending').length;
  const okOwners = new Set(S.follows.filter((x) => x.i_am === 'follower' && x.status === 'accepted').map((x) => x.followee));
  const names = Object.fromEntries(S.follows.map((x) => [x.followee, x.other_name]));
  S.shared = (lists || []).filter((l) => okOwners.has(l.owner)).map((l) => ({ name: l.name, owner_name: names[l.owner] || 'A friend', items: (l.list_items || []).map((li) => ({ name: li.saves?.places?.name || li.saves?.raw_title, note: li.saves?.note })) }));
  render();
}
async function follow(email) { if (!email.trim()) return; const { error } = await sb.rpc('request_follow', { target_email: email }); if (error) return toast(error.message); toast('If they use wander.earth, they’ll see your request.'); loadFriends(); }
async function answerFollow(follower, yes) {
  const q = sb.from('follows'); const { error } = yes ? await q.update({ status: 'accepted' }).eq('follower', follower).eq('followee', S.user.id) : await q.delete().eq('follower', follower).eq('followee', S.user.id);
  if (error) toast(error.message); loadFriends();
}
async function unfollow(followee) { await sb.from('follows').delete().eq('follower', S.user.id).eq('followee', followee); loadFriends(); }
async function shareList(id) {
  const l = S.lists.find((x) => x.id === id); const v = l.visibility === 'followers' ? 'private' : 'followers';
  const { error } = await sb.from('lists').update({ visibility: v }).eq('id', id); if (error) return toast(error.message);
  l.visibility = v; render();
}

/* ---------- imports ---------- */
function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function rowsFromSavedCsv(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  const h = rows.findIndex((r) => r.map((x) => x.trim().toLowerCase()).includes('title') && r.map((x) => x.trim().toLowerCase()).includes('url'));
  if (h < 0) return [];
  const head = rows[h].map((x) => x.trim().toLowerCase()); const ix = (k) => head.indexOf(k);
  return rows.slice(h + 1).filter((r) => r[ix('title')]?.trim()).map((r) => ({ title: r[ix('title')].trim(), note: (r[ix('note')] || '').trim() || null, url: (r[ix('url')] || '').trim() || null, comment: ix('comment') >= 0 ? (r[ix('comment')] || '').trim() || null : null }));
}

async function importTakeout(files) {
  const say = (m) => { S.busy.takeout = m; render(); };
  say('Opening your files…');
  try {
    const entries = []; // {path, text}
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        const { default: JSZip } = await import('https://esm.sh/jszip@3.10.1');
        const zip = await JSZip.loadAsync(f);
        for (const [path, file] of Object.entries(zip.files)) if (!file.dir && /\.(csv|json)$/i.test(path)) entries.push({ path, text: await file.async('string') });
      } else entries.push({ path: f.name, text: await f.text() });
    }
    const lists = []; let starred = [], reviews = [];
    for (const e of entries) {
      const base = e.path.split('/').pop();
      if (/\.csv$/i.test(base)) { const rows = rowsFromSavedCsv(e.text); if (rows.length) lists.push({ name: base.replace(/\.csv$/i, ''), rows }); }
      else if (/saved places\.json$/i.test(base)) starred = (JSON.parse(e.text).features || []).map((ft) => ({ title: ft.properties?.location?.name || ft.properties?.Title, url: ft.properties?.google_maps_url || ft.properties?.['Google Maps URL'] || null, address: ft.properties?.location?.address }));
      else if (/review/i.test(base) && /\.json$/i.test(base)) reviews = (JSON.parse(e.text).features || []).map((ft) => ({ title: ft.properties?.location?.name, url: ft.properties?.google_maps_url || null, address: ft.properties?.location?.address, rating: ft.properties?.five_star_rating_published ?? null, text: ft.properties?.review_text_published || null }));
    }
    const total = lists.reduce((n, l) => n + l.rows.length, 0) + starred.length + reviews.length;
    if (!total) return say('Didn’t find any saved places in those files. Make sure “Saved” and “Maps (your places)” were ticked.');
    const o = owner(); let done = 0;
    const key = (r) => r.url || `title:${r.title}${r.address ? ', ' + r.address : ''}`;
    const upsertSaves = async (rows, extra) => {
      const out = [];
      for (let i = 0; i < rows.length; i += 400) {
        const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
        const chunk = rows.slice(i, i + 400).filter((r) => r.title).map((r) => clean({ owner: o, raw_title: r.address && !r.url ? `${r.title}, ${r.address}` : r.title, raw_url: key(r), note: r.note, comment: r.comment, ...extra(r) }));
        // defaultToNull:false keeps notes you wrote in wander.earth when a re-import has none
        const { data, error } = await sb.from('saves').upsert(chunk, { onConflict: 'owner,raw_url', defaultToNull: false }).select('id, raw_url');
        if (error) throw error; out.push(...data); done += chunk.length; say(`Bringing in your places… ${done} of ${total}`);
      }
      return out;
    };
    for (const l of lists) {
      // keep any note already written in wander.earth: only fill note when the import has one
      const rows = l.rows;
      const { data: list, error } = await sb.from('lists').upsert({ owner: o, name: l.name, source: 'takeout' }, { onConflict: 'owner,name' }).select('id').single();
      if (error) throw error;
      const saved = await upsertSaves(rows, () => ({ source: 'list' }));
      const items = saved.map((s) => ({ list_id: list.id, save_id: s.id }));
      for (let i = 0; i < items.length; i += 500) { const { error: le } = await sb.from('list_items').upsert(items.slice(i, i + 500), { onConflict: 'list_id,save_id', ignoreDuplicates: true }); if (le) throw le; }
    }
    if (starred.length) {
      const { data: list } = await sb.from('lists').upsert({ owner: o, name: 'Starred', source: 'takeout' }, { onConflict: 'owner,name' }).select('id').single();
      const saved = await upsertSaves(starred, () => ({ source: 'starred' }));
      { const { error: le } = await sb.from('list_items').upsert(saved.map((s) => ({ list_id: list.id, save_id: s.id })), { onConflict: 'list_id,save_id', ignoreDuplicates: true }); if (le) throw le; }
    }
    if (reviews.length) {
      const { data: list } = await sb.from('lists').upsert({ owner: o, name: 'Places I reviewed', source: 'takeout' }, { onConflict: 'owner,name' }).select('id').single();
      const saved = await upsertSaves(reviews, (r) => ({ source: 'review', my_rating: r.rating, my_review: r.text, status: 'been' }));
      { const { error: le } = await sb.from('list_items').upsert(saved.map((s) => ({ list_id: list.id, save_id: s.id })), { onConflict: 'list_id,save_id', ignoreDuplicates: true }); if (le) throw le; }
    }
    say(`Brought in ${total} places from ${lists.length + (starred.length ? 1 : 0) + (reviews.length ? 1 : 0)} lists. Now looking each one up…`);
    await loadSaves(); render(); enrichLoop();
  } catch (e) { say('Something went wrong: ' + (e.message || e)); }
}

async function importTimeline(file) {
  const say = (m) => { S.busy.timeline = m; render(); };
  if (!file) return; say('Reading your Timeline…');
  try {
    const j = JSON.parse(await file.text());
    const segs = Array.isArray(j) ? j : (j.semanticSegments || j.timelineObjects || []);
    const by = new Map();
    for (const s of segs) {
      const v = s.visit || s.placeVisit; if (!v) continue;
      const c = v.topCandidate || v.location || {};
      const pid = c.placeId || c.placeID; if (!pid) continue;
      const t = s.startTime || v.duration?.startTimestamp || s.duration?.startTimestamp; const day = t ? t.slice(0, 10) : null;
      const cur = by.get(pid) || { pid, n: 0, first: day, last: day, name: c.name || null };
      cur.n++; if (day && (!cur.first || day < cur.first)) cur.first = day; if (day && (!cur.last || day > cur.last)) cur.last = day;
      by.set(pid, cur);
    }
    const places = [...by.values()].filter((p) => p.pid && !/^0x/.test(p.pid));
    if (!places.length) return say('No visited places found in that file.');
    const o = owner(); let done = 0;
    for (let i = 0; i < places.length; i += 400) {
      const chunk = places.slice(i, i + 400).map((p) => ({ owner: o, raw_url: `place:${p.pid}`, raw_title: p.name, timeline_place_id: p.pid, source: 'timeline', status: 'been', visit_count: p.n, first_visited: p.first, last_visited: p.last }));
      const { error } = await sb.from('saves').upsert(chunk, { onConflict: 'owner,raw_url' }); if (error) throw error;
      done += chunk.length; say(`Bringing in places you've been… ${done} of ${places.length}`);
    }
    say(`Found ${places.length} places you've been. Looking them up…`);
    await loadSaves(); render(); enrichLoop();
  } catch (e) { say('Couldn’t read that file: ' + (e.message || e)); }
}

async function enrichLoop() {
  // Lookups now run on the server every 30 seconds; this just gives them a nudge and starts the progress note.
  const { data, error } = await sb.functions.invoke('enrich-places', { body: { limit: 10, as_user: S.viewAs } });
  if (error) toast(await fnError(error));
  if (data?.paused) toast('Place lookups are paused for a moment. Your places are saved and will fill in later.');
  await loadSaves(); pollPending();
}

async function readShots(files) {
  files = files.filter((f) => f.type.startsWith('image/')); if (!files.length) return;
  S.shot = { reading: true, places: [] }; S.busy.shotmsg = files.length > 1 ? `Reading ${files.length} screenshots…` : ''; render();
  const all = []; let poster = null;
  for (const f of files) {
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${owner()}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from('screenshots').upload(path, f, { contentType: f.type });
    if (up.error) { S.shot = null; S.busy.shotmsg = up.error.message; return render(); }
    const { data: imp, error } = await sb.from('imports').insert({ owner: owner(), kind: 'screenshot', image_path: path }).select('id').single();
    if (error) { S.shot = null; S.busy.shotmsg = error.message; return render(); }
    const r = await sb.functions.invoke('read-screenshot', { body: { import_id: imp.id } });
    if (r.error) { S.shot = null; S.busy.shotmsg = await fnError(r.error); return render(); }
    poster = poster || r.data.poster; (r.data.places || []).forEach((p) => all.push({ ...p, keep: true, import_id: imp.id }));
  }
  S.shot = { reading: false, poster, places: all }; S.busy.shotmsg = ''; render();
}
async function saveShot() {
  const keep = S.shot.places.filter((p) => p.keep); if (!keep.length) { S.shot = null; return render(); }
  let listId = $('#shotlist')?.value;
  if (!listId) { const { data } = await sb.from('lists').upsert({ owner: owner(), name: 'From screenshots', source: 'social' }, { onConflict: 'owner,name' }).select('id').single(); listId = data.id; }
  const rows = keep.map((p) => ({ owner: owner(), raw_title: [p.name, p.city].filter(Boolean).join(', '), raw_url: `shot:${p.name}|${p.city || ''}`.toLowerCase(), note: p.why || null, source: 'screenshot', source_import: p.import_id }));
  const { data, error } = await sb.from('saves').upsert(rows, { onConflict: 'owner,raw_url' }).select('id');
  if (error) return toast(error.message);
  await sb.from('list_items').upsert(data.map((s) => ({ list_id: listId, save_id: s.id })), { onConflict: 'list_id,save_id', ignoreDuplicates: true });
  await sb.from('imports').update({ status: 'saved' }).in('id', [...new Set(keep.map((p) => p.import_id))]);
  S.shot = null; S.busy.shotmsg = `Saved ${keep.length}. Looking them up — if you already had one, they’ll merge.`;
  await loadSaves(); render(); enrichLoop();
}

/* ---------- new actions ---------- */
function setAnchor(id) {
  S.anchor = id;
  if (id && id !== 'here') { S.recentAnchors = [id, ...(S.recentAnchors || []).filter((x) => x !== id)].slice(0, 6); }
  try { localStorage.setItem('we.anchor.' + owner(), JSON.stringify({ anchor: id, here: S.here, recent: S.recentAnchors })); } catch {}
}
function restoreAnchor() {
  try { const j = JSON.parse(localStorage.getItem('we.anchor.' + owner()) || 'null'); if (j) { S.anchor = j.anchor; S.here = j.here; S.recentAnchors = j.recent || []; } } catch {}
}
function nearMe() {
  if (!navigator.geolocation) { S.busy.geo = 'Your browser can’t share your location.'; return render(); }
  S.busy.geo = 'Finding you… (allow location if your phone asks)'; render();
  navigator.geolocation.getCurrentPosition((pos) => {
    S.here = { lat: pos.coords.latitude, lng: pos.coords.longitude }; S.busy.geo = '';
    setAnchor('here'); S.view = 'nearby'; render(); window.scrollTo(0, 0);
  }, (err) => { S.busy.geo = err.code === 1 ? 'Location is turned off for this site. You can type a place instead.' : 'Couldn’t find your location. Try typing a place instead.'; render(); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 120000 });
}
function openPlace(id) {
  S.sel = id; S.busy.confirmRemove = null; render();
  const sv = S.saves.find((x) => x.id === id);
  if (S.view === 'map' && LMAP && sv && hasLoc(sv)) {
    const wide = innerWidth >= 900, ll = [P(sv).lat, P(sv).lng];
    const pt = LMAP.latLngToContainerPoint(ll), size = LMAP.getSize();
    const target = wide ? L.point((size.x - 520) / 2, size.y / 2) : L.point(size.x / 2, size.y * 0.25);
    LMAP.panBy(pt.subtract(target), { animate: true });
  }
  const s = S.saves.find((x) => x.id === id);
  if (s?.place_id && !P(s).enriched_at && !openPlace.loading?.has(s.place_id)) loadDetails(s);
}
async function loadDetails(s) {
  openPlace.loading = openPlace.loading || new Set(); openPlace.loading.add(s.place_id);
  const { data, error } = await sb.functions.invoke('place-details', { body: { place_id: s.place_id } });
  openPlace.loading.delete(s.place_id);
  if (error || !data) { if (s.places) s.places.enriched_at = 'failed'; return render(); }
  if (data.capped) data.enriched_at = 'capped'; // monthly cap reached: just show what we have
  S.saves.filter((x) => x.place_id === s.place_id).forEach((x) => Object.assign(x.places, data));
  if (S.sel === s.id) render();
}
async function findPlaces(q) {
  q = (q || '').trim(); S.find.q = q; S.find.picked = null; if (q.length < 2) return;
  S.find.busy = true; S.find.err = ''; render();
  const loc = S.here || (anchorObj() ? { lat: P(anchorObj()).lat, lng: P(anchorObj()).lng } : null);
  const { data, error } = await sb.functions.invoke('find-place', { body: { q, ...(loc || {}) } });
  S.find.busy = false;
  if (error) { S.find.err = await fnError(error); S.find.results = []; } else S.find.results = data.places || [];
  render();
}
function keepFindDraft() { const n = $('#fnote'); if (n) S.find.note = n.value; const l = $('#flist'); if (l) S.find.list = l.value; }
async function addFound(i) {
  const r = S.find.results[i]; if (!r || r.saved) return;
  const o = owner();
  const f = S.find;
  const list = f.list ? { id: f.list } : (await sb.from('lists').upsert({ owner: o, name: 'Added by me', source: 'manual' }, { onConflict: 'owner,name' }).select('id').single()).data;
  const row = { owner: o, raw_title: [r.name, r.address].filter(Boolean).join(', '), raw_url: `place:${r.id}`, timeline_place_id: r.id, source: 'manual', status: f.status === 'been' ? 'been' : 'want' };
  if (f.note?.trim()) row.note = f.note.trim();
  const { data: save, error } = await sb.from('saves').upsert(row, { onConflict: 'owner,raw_url', defaultToNull: false }).select('id').single();
  if (error) return toast(error.message);
  if (list) await sb.from('list_items').upsert({ list_id: list.id, save_id: save.id }, { onConflict: 'list_id,save_id', ignoreDuplicates: true });
  r.saved = true; Object.assign(S.find, { picked: null, note: '', list: '', status: 'want' }); toast(`Saved ${r.name}.`); render();
  await sb.functions.invoke('enrich-places', { body: { limit: 5, as_user: S.viewAs } });
  await loadSaves(); render();
}
async function saveIdea(key) {
  const [kind, i] = key.split(':'); const item = kind === 'day' ? S.plan?.stops?.[+i] : S.short?.picks?.[+i]; const x = item?.idea;
  if (!x || x.saved) return;
  const o = owner();
  const list = (await sb.from('lists').upsert({ owner: o, name: 'Added by me', source: 'manual' }, { onConflict: 'owner,name' }).select('id').single()).data;
  const why = Array.isArray(item.why) ? item.why.join(' ') : item.why;
  const row = { owner: o, raw_title: [x.name, x.address].filter(Boolean).join(', '), raw_url: `place:${x.gid}`, timeline_place_id: x.gid, source: 'manual', status: 'want', note: why ? why.slice(0, 400) : null };
  const { data: save, error } = await sb.from('saves').upsert(row, { onConflict: 'owner,raw_url', defaultToNull: false }).select('id').single();
  if (error) return toast(error.message);
  if (list) await sb.from('list_items').upsert({ list_id: list.id, save_id: save.id }, { onConflict: 'list_id,save_id', ignoreDuplicates: true });
  x.saved = true; item.id = save.id; toast(`Saved ${x.name} to your places.`); render();
  await sb.functions.invoke('enrich-places', { body: { limit: 5, as_user: S.viewAs } });
  await loadSaves(); render();
}
async function removePlace() {
  const id = S.sel; if (!id) return;
  if (S.busy.confirmRemove !== id) { S.busy.confirmRemove = id; return render(); }
  const { error } = await sb.from('saves').delete().eq('id', id);
  if (error) return toast(error.message);
  S.saves = S.saves.filter((s) => s.id !== id); S.lists.forEach((l) => { l.list_items = (l.list_items || []).filter((li) => li.save_id !== id); });
  if (S.anchor === id) setAnchor(null);
  S.sel = null; S.busy.confirmRemove = null; toast('Removed.'); render();
}
async function renameList(id, name) {
  name = (name || '').trim(); if (!name) return;
  const { error } = await sb.from('lists').update({ name }).eq('id', id);
  if (error) return toast(error.code === '23505' ? 'You already have a list with that name.' : error.message);
  const l = S.lists.find((x) => x.id === id); l.name = name; S.busy.renaming = null; S.lists.sort((a, b) => a.name.localeCompare(b.name)); render();
}
async function deleteList() {
  const id = S.browse; if (!id) return;
  if (S.busy.confirmDeleteList !== id) { S.busy.confirmDeleteList = id; return render(); }
  const { error } = await sb.from('lists').delete().eq('id', id);
  if (error) return toast(error.message);
  S.lists = S.lists.filter((l) => l.id !== id); S.browse = null; S.busy.confirmDeleteList = null; toast('List deleted. Your places are still here.'); render();
}
async function pollPending() {
  clearTimeout(pollPending.t);
  const { count } = await sb.from('saves').select('id', { count: 'exact', head: true }).eq('owner', owner()).eq('lookup_status', 'pending');
  const before = S.pending; S.pending = count || 0;
  if (before && S.pending < before) await loadSaves();
  render();
  if (S.pending && (S.view === 'add' || S.view === 'nearby')) pollPending.t = setTimeout(pollPending, 20000);
}
async function loadRequests() {
  const { data } = await sb.rpc('my_follows');
  S.requests = (data || []).filter((f) => f.i_am === 'followee' && f.status === 'pending').length;
}

async function makeShortlist() {
  const prompt = ($('#sq')?.value || '').trim(); if (prompt.length < 4) return toast('Tell me what you’re looking for first.');
  S.busy.sq = prompt; S.busy.slist = $('#slist')?.value || ''; S.busy.scount = $('#scount')?.value || 5;
  S.shortBusy = true; S.short = null; render();
  const { data, error } = await sb.functions.invoke('shortlist', { body: { prompt, list_id: S.busy.slist || null, count: +S.busy.scount, source: S.src || 'saved', as_user: S.viewAs } });
  S.shortBusy = false; S.short = error ? { error: await fnError(error) } : data;
  loadPlans(); render();
}
async function saveShortAsList() {
  const r = S.short; if (!r?.picks?.length) return;
  let name = (r.title || 'My shortlist').slice(0, 60), n = 2;
  while (S.lists.some((l) => l.name === name)) name = `${(r.title || 'My shortlist').slice(0, 55)} (${n++})`;
  const { data: list, error } = await sb.from('lists').insert({ owner: owner(), name, source: 'manual' }).select('id, name, visibility, source, list_items(save_id)').single();
  if (error) return toast(error.message);
  const ids = r.picks.filter((p) => p.id).map((p) => p.id);
  const { error: e2 } = ids.length ? await sb.from('list_items').insert(ids.map((id) => ({ list_id: list.id, save_id: id }))) : {};
  if (e2) return toast(e2.message);
  list.list_items = ids.map((id) => ({ save_id: id })); S.lists.push(list); S.lists.sort((a, b) => a.name.localeCompare(b.name));
  toast(`Saved as the list “${name}”.`); render();
}

boot();
