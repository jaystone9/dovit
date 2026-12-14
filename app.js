// wander.earth — your saved places, made personal.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { ART, WOBBLE, FOOTER } from './art.js?v=7';

const SUPABASE_URL = 'https://mlmupewmjcfrjckkurwu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Ed860HAepDUk5YUSam0M0Q_c3Tm1_2X';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });

const COL = { nature: '#6E7F5C', art: '#A4533F', food: '#B8862F', night: '#5E4E73', other: '#8C7F70' };
const MOOD = { nature: 'Outdoors', art: 'Art & culture', food: 'Something to eat', night: 'After dark', other: 'Other' };
const MOODS = [['all', 'everything'], ['nature', 'the outdoors'], ['art', 'art & culture'], ['food', 'something to eat'], ['night', 'after dark'], ['noted', 'only my notes']];
const WALK_KM_PER_MIN = 0.08;

const S = {
  user: null, me: null, isAdmin: false, viewAs: null, viewAsName: '', view: 'nearby',
  saves: [], lists: [], loading: true, anchor: null, sel: null, mood: 'all', hideBeen: false,
  q: '', results: null, browse: null, plan: null, planBusy: false, plans: [],
  follows: [], shared: [], people: [], adminMenu: false, toast: '', busy: {}, shot: null,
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
  await loadSaves();
  S.loading = false;
  if (!S.saves.length && S.view === 'nearby') S.view = 'add';
  render();
}

async function loadSaves() {
  const o = owner();
  const [saves, lists] = await Promise.all([
    sb.from('saves').select('id, note, comment, status, raw_title, raw_url, source, my_rating, my_review, visit_count, last_visited, lookup_status, created_at, place_id, places(id, name, address, lat, lng, mood, primary_type, types, rating, rating_count, hours, vibes, crowd_summary, know, editorial_summary, maps_url)').eq('owner', o).order('created_at', { ascending: false }).limit(5000),
    sb.from('lists').select('id, name, visibility, source, recommended_by, list_items(save_id)').eq('owner', o).order('name'),
  ]);
  S.saves = saves.data || []; S.lists = lists.data || [];
  const located = S.saves.filter(hasLoc);
  if (!S.anchor || !S.saves.find((s) => s.id === S.anchor)) S.anchor = located[0]?.id ?? null;
}

/* ---------- views ---------- */
function render() {
  if (!S.user) return renderSignIn();
  const v = S.view;
  const nav = [['nearby', 'Wander nearby'], ['day', 'Write me a day'], ['search', 'Search & lists'], ['add', 'Add places'], ['friends', 'Friends']];
  const body = S.loading ? `<div class="wrap"><p class="ital" style="font-size:24px">Gathering your places…</p></div>`
    : v === 'nearby' ? viewNearby() : v === 'day' ? viewDay() : v === 'search' ? viewSearch() : v === 'add' ? viewAdd() : viewFriends();
  app.innerHTML = `
  <header class="top">
    <a class="mark" href="#" data-go="nearby" aria-label="wander.earth">wander<span style="color:var(--clay)">.earth</span></a>
    <nav class="nav" aria-label="Views">${nav.map(([k, l]) => `<button class="word ${v === k ? 'on' : ''}" data-go="${k}">${l}</button>`).join('')}</nav>
    <button class="word" data-act="menu" aria-expanded="${S.adminMenu}" style="color:var(--ink);font-family:var(--serif);font-size:22px">${esc(S.me?.display_name || 'You')}</button>
  </header>
  ${S.adminMenu ? accountMenu() : ''}
  ${S.viewAs ? `<div class="banner"><span>You're viewing <strong>${esc(S.viewAsName)}</strong>'s account as beta admin. Anything you change is changed for them.</span><button class="link" data-act="back-to-me">Back to my atlas</button></div>` : ''}
  <div class="rule-art">${WOBBLE}</div>
  ${body}
  <nav class="tabs" aria-label="Views">${tabBtn('nearby', 'Nearby', '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" fill="none"/>')}${tabBtn('day', 'A day', '<path d="M4 6h16M4 12h10M4 18h13" fill="none"/>')}${tabBtn('search', 'Search', '<circle cx="11" cy="11" r="6" fill="none"/><path d="M20 20l-4.5-4.5" fill="none"/>')}${tabBtn('add', 'Add', '<path d="M12 5v14M5 12h14" fill="none"/>')}${tabBtn('friends', 'Friends', '<circle cx="9" cy="9" r="3.2" fill="none"/><circle cx="16.5" cy="10" r="2.6" fill="none"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M14.5 15.2c2.6-.4 4.6.9 5.5 3.8" fill="none"/>')}</nav>
  ${S.sel ? sheet() : ''}
  ${FOOTER}
  ${S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : ''}`;
  wire();
}
const tabBtn = (k, label, path) => `<button class="${S.view === k ? 'on' : ''}" data-go="${k}" aria-label="${label}"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" fill="currentColor" aria-hidden="true">${path}</svg><span>${label}</span></button>`;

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
    <div class="chipline" style="align-items:baseline;margin-top:12px"><span class="muted" style="font-size:14px">${esc(S.user.email)}</span><button class="link" data-act="signout">Sign out</button></div>
    ${S.isAdmin ? `<div style="margin-top:12px"><div class="sc muted">Beta admin · only you see this</div>
      <div class="chipline" style="align-items:baseline;margin-top:4px"><span class="ital" style="font-size:20px">View as</span>
      ${S.people.length ? S.people.filter((p) => p.id !== S.user.id).map((p) => `<button class="word" data-viewas="${p.id}" data-name="${esc(p.display_name || p.email)}" style="color:var(--ink);text-decoration:underline;text-underline-offset:4px">${esc(p.display_name || p.email)}</button>`).join('') || '<span class="muted">nobody else has signed up yet</span>' : '<button class="link" data-act="load-people">show people</button>'}</div></div>` : ''}
  </div>`;
}

function renderSignIn() {
  const mode = S.busy.mode || 'in'; // in | new | link
  const sent = S.busy.sent;
  app.innerHTML = `<div class="wrap center signin-wrap"><div class="signin-art">${ART.sunrise}<div class="sticker" aria-hidden="true"><svg viewBox="0 0 120 120"><defs><path id="cir" d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1-88 0"/></defs><circle cx="60" cy="60" r="58" fill="#F7EFE6" stroke="#2A251F" stroke-width="1.4"/><text font-family="Hanken Grotesk" font-size="10.5" letter-spacing="2.6" fill="#2A251F"><textPath href="#cir">SLOW DAYS · SAVED PLACES · GOOD NOTES ·</textPath></text><circle cx="60" cy="60" r="9" fill="#E3A98F"/></svg></div></div><div class="signin">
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

/* --- nearby / orbit --- */
function viewNearby() {
  const located = S.saves.filter(hasLoc);
  if (!located.length) return emptyState();
  const a = S.saves.find((s) => s.id === S.anchor) || located[0];
  const near = located.filter((s) => s.id !== a.id).map((s) => ({ s, d: km(P(a), P(s)) })).map((x) => ({ ...x, mins: Math.max(1, Math.round(x.d / WALK_KM_PER_MIN)) })).filter((x) => x.mins <= 30).sort((x, y) => x.mins - y.mins);
  const ok = (s) => (!S.hideBeen || s.status !== 'been') && (S.mood === 'all' || moodOf(s) === S.mood || (S.mood === 'noted' && (s.note || s.my_review)));
  const dots = near.map(({ s, mins }) => {
    const r = Math.min(mins * 9.6, 296), t = bearing(P(a), P(s));
    const x = (320 + r * Math.sin(t)) / 6.4, y = (320 - r * Math.cos(t)) / 6.4, on = ok(s), sel = S.sel === s.id;
    return `<button class="dot ${sel ? 'sel' : ''}" style="left:${x}%;top:${y}%;z-index:${sel ? 3 : 1}" data-open="${s.id}" aria-label="${esc(nameOf(s))}, ${mins} minutes">${mark(s, sel ? 18 : 13, on)}${on ? `<b style="${x > 66 ? 'right:34px' : 'left:34px'}">${esc(nameOf(s))}</b>` : ''}</button>`;
  }).join('');
  const vis = near.filter(({ s }) => ok(s));
  const ring = (label, f) => { const items = vis.filter(f); return `<div style="margin-top:18px"><div class="ital muted" style="font-size:18px">${label}</div>${items.length ? items.map(({ s, mins }) => `<button class="row" data-open="${s.id}">${mark(s, 10)}<span class="grow">${esc(nameOf(s))}</span><span class="muted" style="font-size:14px">${mins} min</span></button>`).join('') : '<div class="muted" style="padding:8px 0;font-size:15px">Nothing here for that mood.</div>'}</div>`; };
  return `<main class="wrap"><div class="split"><section class="main">
    <div class="art">${ART.oak}</div><div class="sc eyebrow">${esc(cityOf(a))}You came for one thing</div>
    <h1>${esc(nameOf(a))}</h1>
    <p class="lede">Everything you've saved within an easy walk of it, in rings of ten minutes.</p>
    <div style="margin:16px 0 6px;max-width:520px;position:relative"><label class="sc muted" for="anchorq">Going somewhere else?</label>
      <input class="field" id="anchorq" placeholder="Type a place you saved" autocomplete="off"><div id="anchorhits"></div></div>
    <div class="moods" role="group" aria-label="Mood"><span class="lead">Show me</span>${MOODS.map(([k, l]) => `<button class="word ${S.mood === k ? 'on' : ''}" data-mood="${k}">${l}</button>`).join('')}</div>
    <div class="orbit">
      <svg class="bg" viewBox="0 0 640 640" aria-hidden="true">
        <circle cx="320" cy="320" r="150" fill="#EBD6C8" opacity=".7"/>
        <circle cx="320" cy="320" r="296" fill="none" stroke="#C9BBA8" stroke-width="1.2"/>
        <circle cx="320" cy="320" r="192" fill="none" stroke="#C9BBA8" stroke-width="1.2" stroke-dasharray="1 7" stroke-linecap="round"/>
        <circle cx="320" cy="320" r="96" fill="#F7EFE6" stroke="#B9A994" stroke-width="1.2"/>
        <text x="330" y="218" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">ten minutes</text>
        <text x="330" y="122" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">twenty</text>
        <text x="330" y="22" font-family="Instrument Serif" font-style="italic" font-size="15" fill="#6B6157">thirty</text>
        <circle cx="320" cy="320" r="11" fill="none" stroke="#2A251F" stroke-width="1.5"/><circle cx="320" cy="320" r="4" fill="#2A251F"/>
      </svg>${dots}
    </div>
    <p class="muted" style="text-align:center;font-size:14px;margin-top:14px">Filled marks are places you want to go; open ones you've been. <button class="link" data-act="been">${S.hideBeen ? 'Show' : 'Hide'} the places I've been.</button></p>
  </section>
  <aside class="side">
    <button class="cta" data-open="${a.id}">About ${esc(nameOf(a))}</button>
    <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:8px;margin-top:26px"><h3 style="font-size:30px">Also in orbit</h3><span class="muted" style="font-size:14px">${vis.length} of ${near.length}</span></div>
    ${ring('within ten minutes', (x) => x.mins <= 10)}${ring('ten to twenty', (x) => x.mins > 10 && x.mins <= 20)}${ring('a longer walk', (x) => x.mins > 20)}
    <button class="cta" style="margin-top:26px" data-act="day-from-here">Write me a day from here</button>
  </aside></div></main>`;
}
const cityOf = (s) => { const parts = (P(s).address || '').split(',').map((x) => x.trim()); return parts.length > 2 ? parts[parts.length - 2].replace(/\d+/g, '').trim() + ' · ' : ''; };

function emptyState() {
  const pending = S.saves.filter((s) => s.lookup_status === 'pending').length;
  return `<main class="wrap"><div class="art">${ART.postcards}</div><div class="sc eyebrow">Nothing on the map yet</div><h1>Let's bring your <em>places in.</em></h1>
    <p class="lede">${pending ? `${pending} places are waiting to be looked up.` : 'Start with your Google lists, a screenshot, or your Timeline.'}</p>
    <button class="cta" style="margin-top:20px" data-go="add">Add places</button>${pending ? ` <button class="cta" style="margin-left:18px" data-act="enrich">Look them up now</button>` : ''}</main>`;
}

/* --- place sheet --- */
function sheet() {
  const s = S.saves.find((x) => x.id === S.sel); if (!s) return '';
  const p = P(s), a = S.saves.find((x) => x.id === S.anchor);
  const mins = a && hasLoc(a) && hasLoc(s) && a.id !== s.id ? Math.max(1, Math.round(km(P(a), p) / WALK_KM_PER_MIN)) : null;
  const inLists = listsOf(s).map((l) => l.id);
  return `<div class="sheet-bg" data-act="close"></div><section class="sheet" role="dialog" aria-label="${esc(nameOf(s))}">
    <button class="close" data-act="close" aria-label="Close">×</button>
    <div class="sc" style="color:${COL[moodOf(s)]}">${MOOD[moodOf(s)]}${p.primary_type ? ' · ' + esc(p.primary_type.replace(/_/g, ' ')) : ''}${mins ? ` · ${mins} min on foot` : ''}</div>
    <h2 style="margin-top:10px">${esc(nameOf(s))}</h2>
    ${p.address ? `<div class="muted" style="font-size:14px;margin-top:4px">${esc(p.address)}</div>` : ''}
    <div class="chipline" style="margin-top:12px;align-items:baseline">
      <button class="word ${s.status === 'want' ? 'on' : ''}" data-status="want">want to go</button>
      <button class="word ${s.status === 'been' ? 'on' : ''}" data-status="been">been${s.visit_count ? ` · ${s.visit_count} visit${s.visit_count > 1 ? 's' : ''}` : ''}</button>
      ${p.maps_url ? `<a href="${esc(p.maps_url)}" target="_blank" rel="noopener" style="font-size:15px">Open in Google Maps</a>` : ''}
    </div>
    <blockquote class="note"><label class="sc" for="note" style="color:var(--clay)">You wrote</label>
      <textarea class="field" id="note" rows="3" placeholder="Add a note for future you…" style="margin-top:6px">${esc(s.note || '')}</textarea></blockquote>
    ${s.my_review ? `<p class="quote">Your review${s.my_rating ? ` (${s.my_rating}★)` : ''}: “${esc(s.my_review)}”</p>` : ''}
    ${p.crowd_summary || p.editorial_summary ? `<div style="margin-top:24px"><div class="sc muted">What other people say</div><p style="margin:6px 0 0">${esc(p.crowd_summary || p.editorial_summary)}</p></div>` : s.lookup_status === 'pending' ? '<p class="muted" style="margin-top:22px">Not looked up yet.</p>' : ''}
    ${p.know ? `<p style="margin:14px 0 0"><em class="serif" style="font-size:20px">Good to know —</em> ${esc(p.know)}</p>` : ''}
    ${p.vibes?.length ? `<p class="muted" style="margin:14px 0 0;font-size:15px">Feels like: <span class="ital" style="font-size:18px;color:var(--ink)">${p.vibes.map(esc).join(', ')}</span></p>` : ''}
    ${p.hours?.length ? `<details style="margin-top:16px"><summary class="muted" style="cursor:pointer">Hours</summary><div style="font-size:14px;margin-top:6px">${p.hours.map(esc).join('<br>')}</div></details>` : ''}
    <div style="margin-top:26px"><div class="sc muted">On your lists</div><div class="chipline" style="margin-top:4px">${S.lists.map((l) => `<button class="word ${inLists.includes(l.id) ? 'on' : ''}" data-togglelist="${l.id}" style="font-size:16px">${inLists.includes(l.id) ? '✓ ' : '+ '}${esc(l.name)}</button>`).join('') || '<span class="muted">No lists yet.</span>'}</div></div>
    <div class="chipline" style="margin-top:26px"><button class="cta" data-anchor="${s.id}">Wander from here</button></div>
    ${s.lookup_status === 'unsure' ? '<p class="hint" style="margin-top:16px">Matched by name — if this looks like the wrong place, tell Jay.</p>' : ''}
  </section>`;
}

/* --- write a day --- */
function viewDay() {
  const a = S.saves.find((s) => s.id === S.anchor);
  const plan = S.plan;
  return `<main class="wrap" style="max-width:980px">
    <div class="art">${ART.arc}</div><div class="sc eyebrow">Written from your saved places</div>
    <h1>${plan ? esc(plan.title) : 'Write me <em>a day</em>'}</h1>
    <form id="dayform" style="margin-top:26px">
      <label class="ask" for="ask">What kind of day?</label>
      <textarea class="field" id="ask" rows="3" style="margin-top:10px" placeholder="Temples before the crowds, one beautiful coffee, the river at dusk. Only places I saved.">${esc(S.busy.ask || '')}</textarea>
      <p class="muted" style="font-size:15px;margin:10px 0 0">${a ? `Starting around <em class="serif" style="font-size:18px;color:var(--ink)">${esc(nameOf(a))}</em> · <button type="button" class="link" data-go="nearby">change</button>` : 'Pick a starting place in Wander nearby, or just describe where.'}</p>
      <button class="cta" style="margin-top:14px" ${S.planBusy ? 'disabled' : ''}>${S.planBusy ? 'Writing your day…' : 'Write it'}</button>
    </form>
    ${plan?.error ? `<p class="err">${esc(plan.error)}</p>` : ''}
    ${plan?.stops ? `<ol class="plan" style="margin-top:34px">${plan.stops.map((st) => `<li><div class="t">${esc(st.time)}</div><div class="b"><div style="display:flex;gap:12px;align-items:baseline;flex-wrap:wrap">${st.id ? `<button class="n" style="background:none;border:0;padding:0;text-align:left" data-open="${st.id}">${esc(st.name)}</button>` : `<span class="n">${esc(st.name)}</span>`}<span class="muted" style="font-size:14px">${esc(st.walk || '')}${st.new ? ' · new suggestion' : ''}</span></div><p style="margin:6px 0 0;color:var(--ink-2)">${esc(st.why)}</p></div></li>`).join('')}</ol>
      ${plan.left_out?.length ? `<div style="border-top:1px solid var(--ink);padding-top:22px;margin-top:8px"><div class="ital" style="font-size:24px">Left out, on purpose</div>${plan.left_out.map((l) => `<p style="margin:8px 0 0;color:var(--ink-2)"><strong>${esc(l.name)}</strong> — ${esc(l.why)}</p>`).join('')}</div>` : ''}` : ''}
    ${S.plans.length ? `<div style="margin-top:48px"><div class="sc muted">Days you've written</div>${S.plans.map((p) => `<button class="row" data-plan="${p.id}"><span class="grow serif" style="font-size:20px">${esc(p.title || p.prompt)}</span><span class="muted" style="font-size:13px">${new Date(p.created_at).toLocaleDateString()}</span></button>`).join('')}</div>` : ''}
  </main>`;
}

/* --- search & lists --- */
function viewSearch() {
  const res = S.results;
  const browseName = S.lists.find((l) => l.id === S.browse)?.name;
  let rows;
  if (S.q.trim()) rows = res || [];
  else rows = (S.browse ? S.saves.filter((s) => listsOf(s).some((l) => l.id === S.browse)) : S.saves).slice(0, 300).map((s) => ({ save_id: s.id, name: nameOf(s), note: s.note, matched_in: [] }));
  if (S.q.trim() && S.browse) rows = rows.filter((r) => S.saves.find((s) => s.id === r.save_id && listsOf(s).some((l) => l.id === S.browse)));
  return `<main class="wrap"><div class="split">
    <section class="side" style="max-width:380px;order:2">
      <div class="sc eyebrow">Your lists</div>
      <button class="row" data-browse=""><span class="grow serif" style="font-size:21px;${!S.browse ? 'font-style:italic;color:var(--clay)' : ''}">Everything</span><span class="muted" style="font-size:14px">${S.saves.length}</span></button>
      ${S.lists.map((l) => `<button class="row" data-browse="${l.id}"><span class="grow serif" style="font-size:21px;${S.browse === l.id ? 'font-style:italic;color:var(--clay)' : ''}">${esc(l.name)}</span><span class="muted" style="font-size:14px">${(l.list_items || []).length}</span></button>`).join('')}
      <form id="newlist" style="margin-top:26px"><label class="ask" for="nl" style="font-size:20px">Start a new list</label>
        <div style="display:flex;gap:12px;align-items:flex-end"><input class="field" id="nl" placeholder="Rainy day Kyoto" style="flex:1"><button class="link">Make it</button></div></form>
      <p class="hint">Add places to any list from a place's card.</p>
    </section>
    <section class="main" style="order:1">
      <div class="art">${ART.citrus}</div>
      <label class="ask" for="q" style="font-size:26px">Find it by name, note, review, vibe or kind of place</label>
      <input class="field big" id="q" type="search" value="${esc(S.q)}" placeholder="quiet coffee, rainy day, temples, “go early”…" autocomplete="off">
      <p class="muted" style="font-size:14px;margin:12px 0 4px">${rows.length} ${rows.length === 1 ? 'place' : 'places'}${browseName ? ` in ${esc(browseName)}` : ''}${S.q.trim() ? ` for “${esc(S.q.trim())}”` : ''}</p>
      <div id="results">${rows.map((r) => { const s = S.saves.find((x) => x.id === r.save_id) || {}; return `<div class="result">${mark(s, 12)}<div style="flex:1;min-width:0"><button class="name" data-open="${r.save_id}">${esc(r.name)}</button>
        <div class="muted" style="font-size:14px">${[P(s).primary_type?.replace(/_/g, ' '), listsOf(s).map((l) => l.name).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
        ${r.matched_in?.length ? `<div class="found">found in ${r.matched_in.map(esc).join(', ')}</div>` : ''}
        ${r.note ? `<p class="quote">“${esc(r.note)}”</p>` : ''}</div>${hasLoc(s) ? `<button class="link" data-anchor="${r.save_id}" style="font-size:14px;white-space:nowrap">Wander from here</button>` : ''}</div>`; }).join('')}</div>
      ${S.browse ? `<button class="cta" style="margin-top:18px" data-act="day-from-list">Write a day from this list</button>` : ''}
    </section></div></main>`;
}

/* --- add places --- */
function viewAdd() {
  const st = S.busy;
  const pending = S.saves.filter((s) => s.lookup_status === 'pending').length;
  return `<main class="wrap">
    <div class="art">${ART.postcards}</div><div class="sc eyebrow">${S.viewAs ? `Adding to ${esc(S.viewAsName)}'s atlas` : 'Your own atlas, nobody else’s'}</div>
    <h1>${S.saves.length ? 'Add places' : `Welcome${S.me?.display_name && !S.viewAs ? ', <em>' + esc(S.me.display_name) + '.</em>' : '.'}`}</h1>
    <p class="lede">Everything here is built from your saves and your notes alone. Nothing is shared unless you choose to.</p>
    ${st.progress ? `<div class="panel" style="margin:24px 0 0"><div>${esc(st.progress.label)}</div><div class="progress"><i style="width:${st.progress.pct}%"></i></div></div>` : pending ? `<div class="panel" style="margin:24px 0 0">${pending} places are waiting to be looked up. <button class="link" data-act="enrich">Look them up now</button></div>` : ''}
    <div class="grid2" style="margin-top:48px">
      <div><div class="num">i.</div><h2 style="font-size:30px;margin-top:10px">Bring your Google lists</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">At <a href="https://takeout.google.com" target="_blank" rel="noopener">takeout.google.com</a>, click Deselect all, tick <strong>Saved</strong> and <strong>Maps (your places)</strong>, and export. Drop the zip here, or the files inside it.</p>
        <label class="drop" data-drop="takeout"><span class="ital">drop the Takeout zip</span><span style="font-size:14px">or tap to choose · .zip, .csv or .json</span><input type="file" id="f-takeout" accept=".zip,.csv,.json,application/zip,text/csv,application/json" multiple></label>
        ${st.takeout ? `<p class="status">${esc(st.takeout)}</p>` : ''}</div>
      <div><div class="num">ii.</div><h2 style="font-size:30px;margin-top:10px">Drop in a screenshot</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">An Instagram post, a TikTok, a menu, a map, a sign on a door. wander.earth reads the places in it and asks before saving anything.</p>
        ${S.shot ? shotReview() : `<label class="drop" data-drop="shot"><span class="ital">drop screenshots here</span><span style="font-size:14px">or tap to pick from your photos</span><input type="file" id="f-shot" accept="image/*" multiple></label>`}
        ${st.shotmsg ? `<p class="status">${esc(st.shotmsg)}</p>` : ''}</div>
      <div><div class="num">iii.</div><h2 style="font-size:30px;margin-top:10px">Places you've been</h2>
        <p style="margin:8px 0 0;color:var(--ink-2)">Export your Timeline from your phone and drop the file here. Every place you've visited becomes “been”, with how often you went.</p>
        <p class="hint">iPhone: Google Maps › your picture › Settings › Personal content › Export Timeline data. Android: phone Settings › Location › Location services › Timeline › Export Timeline data.</p>
        <label class="drop" data-drop="timeline"><span class="ital">drop Timeline.json</span><span style="font-size:14px">or tap to choose</span><input type="file" id="f-timeline" accept=".json,application/json"></label>
        ${st.timeline ? `<p class="status">${esc(st.timeline)}</p>` : ''}</div>
      <div><div class="num">iv.</div><h2 style="font-size:30px;margin-top:10px">Tell it what you love</h2>
        <p style="margin:8px 0 14px;color:var(--ink-2)">A few words in your own voice. wander.earth reads them next to your notes when it writes your days.</p>
        <label for="taste" class="sc muted">I go out of my way for</label>
        <textarea class="field" id="taste" rows="3" style="margin-top:8px" placeholder="ceramics studios, natural wine, a hike that ends at a view…">${esc(S.viewAs ? (S.busy.otherTaste || '') : (S.me?.taste || ''))}</textarea>
        <button class="link" data-act="save-taste" style="margin-top:10px">Save</button></div>
    </div></main>`;
}
function shotReview() {
  const sh = S.shot;
  if (sh.reading) return `<div class="panel" style="margin:18px 0 0"><span class="ital" style="font-size:20px">Reading your screenshot…</span></div>`;
  if (!sh.places.length) return `<div class="panel" style="margin:18px 0 0">No places found in that one. <button class="link" data-act="shot-clear">Try another</button></div>`;
  return `<div class="panel" style="margin:18px 0 0"><div class="sc muted">Read from your screenshot${sh.poster ? ` · ${esc(sh.poster)}` : ''} · ${sh.places.length} place${sh.places.length > 1 ? 's' : ''}</div>
    ${sh.places.map((p, i) => `<div style="display:flex;gap:14px;align-items:baseline;padding:12px 0;border-bottom:1px dotted var(--line)"><div style="flex:1;min-width:0"><div class="serif" style="font-size:23px;line-height:1.15">${esc(p.name)}</div><div class="muted" style="font-size:14px">${[p.kind, p.city].filter(Boolean).map(esc).join(' · ')}</div>${p.why ? `<div style="font-size:14px;color:var(--ink-2)">“${esc(p.why)}”</div>` : ''}</div><button class="word ${p.keep ? 'on' : ''}" data-keep="${i}" style="font-size:16px">${p.keep ? 'Keep' : 'Skipped'}</button></div>`).join('')}
    <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:baseline;margin-top:14px">
      <label style="font-size:14px">Save to <select id="shotlist" style="font:inherit;background:transparent;border:0;border-bottom:1px solid var(--ink)"><option value="">From screenshots</option>${S.lists.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
      <span><button class="link" data-act="shot-clear" style="margin-right:16px">Cancel</button><button class="cta" data-act="shot-save">Save ${sh.places.filter((p) => p.keep).length}</button></span></div></div>`;
}

/* --- friends --- */
function viewFriends() {
  const iFollow = S.follows.filter((f) => f.i_am === 'follower');
  const followMe = S.follows.filter((f) => f.i_am === 'followee');
  const theirLists = S.shared;
  return `<main class="wrap"><div class="art">${ART.birds}</div><div class="sc eyebrow">Private by default</div><h1>Friends</h1>
    <p class="lede">Nobody sees your places unless you say so. When you follow someone, they decide whether to let you in — and then only the lists they choose to share.</p>
    <div class="split" style="margin-top:40px"><section class="main" style="flex-basis:380px">
      <h3 style="border-bottom:1px solid var(--line);padding-bottom:8px">People you follow</h3>
      ${iFollow.map((f) => `<div class="row" style="justify-content:space-between"><span class="grow"><span class="serif" style="font-size:24px">${esc(f.other_name)}</span><span class="sub">${f.status === 'accepted' ? 'Following' : 'Request sent — they decide'}</span></span><button class="link" data-unfollow="${f.followee}" style="font-size:14px">${f.status === 'accepted' ? 'Unfollow' : 'Cancel'}</button></div>`).join('') || '<p class="muted">Nobody yet.</p>'}
      <form id="follow" style="margin-top:22px"><label class="ask" for="fe" style="font-size:20px">Follow someone by email</label>
        <div style="display:flex;gap:12px;align-items:flex-end"><input class="field" id="fe" type="email" placeholder="name@example.com" style="flex:1"><button class="link">Ask</button></div>
        <p class="hint">They'll see your request next time they open wander.earth.</p></form>
      <h3 style="border-bottom:1px solid var(--line);padding:36px 0 8px">Who follows you</h3>
      ${followMe.map((f) => `<div class="row"><span class="grow"><span class="serif" style="font-size:24px">${esc(f.other_name)}</span><span class="sub">${f.status === 'accepted' ? 'Can see your shared lists' : 'Wants to follow you'}</span></span>${f.status === 'pending' ? `<button class="link" data-accept="${f.follower}" style="margin-right:14px">Let them in</button><button class="link" data-decline="${f.follower}">Decline</button>` : `<button class="link" data-decline="${f.follower}" style="font-size:14px">Remove</button>`}</div>`).join('') || '<p class="muted">Nobody yet.</p>'}
      ${theirLists.length ? `<h3 style="border-bottom:1px solid var(--line);padding:36px 0 8px">Shared with you</h3>${theirLists.map((l) => `<details style="border-bottom:1px dotted var(--line);padding:10px 0"><summary class="serif" style="font-size:22px;cursor:pointer">${esc(l.name)} <span class="muted" style="font-size:14px;font-family:var(--sans)">· ${esc(l.owner_name)} · ${(l.items || []).length}</span></summary>${(l.items || []).map((it) => `<div style="padding:8px 0 0 4px"><span class="serif" style="font-size:19px">${esc(it.name)}</span>${it.note ? `<div class="ital muted" style="font-size:16px">“${esc(it.note)}”</div>` : ''}</div>`).join('')}</details>`).join('')}` : ''}
    </section>
    <section class="side">
      <h3 style="border-bottom:1px solid var(--line);padding-bottom:8px">What your followers can see</h3>
      ${S.lists.map((l) => `<div class="row" style="justify-content:space-between"><span class="grow serif" style="font-size:21px">${esc(l.name)}</span><button class="word ${l.visibility === 'followers' ? 'on' : ''}" data-share="${l.id}" style="font-size:${l.visibility === 'followers' ? 19 : 15}px">${l.visibility === 'followers' ? 'Followers can see' : 'Private'}</button></div>`).join('') || '<p class="muted">No lists yet.</p>'}
      <p class="hint">Every list starts private. Shared lists show their places and your notes, read-only.</p>
    </section></div></main>`;
}

/* ---------- events ---------- */
function wire() {
  app.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); go(b.dataset.go); }));
  app.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { S.sel = b.dataset.open; render(); }));
  app.querySelectorAll('[data-anchor]').forEach((b) => b.addEventListener('click', () => { S.anchor = b.dataset.anchor; S.sel = null; S.view = 'nearby'; render(); window.scrollTo(0, 0); }));
  app.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => { S.mood = b.dataset.mood; render(); }));
  app.querySelectorAll('[data-browse]').forEach((b) => b.addEventListener('click', () => { S.browse = b.dataset.browse || null; render(); }));
  app.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act)));
  app.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => updateSave(S.sel, { status: b.dataset.status })));
  app.querySelectorAll('[data-togglelist]').forEach((b) => b.addEventListener('click', () => toggleList(S.sel, b.dataset.togglelist)));
  app.querySelectorAll('[data-viewas]').forEach((b) => b.addEventListener('click', () => viewAs(b.dataset.viewas, b.dataset.name)));
  app.querySelectorAll('[data-keep]').forEach((b) => b.addEventListener('click', () => { const p = S.shot.places[+b.dataset.keep]; p.keep = !p.keep; render(); }));
  app.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => shareList(b.dataset.share)));
  app.querySelectorAll('[data-accept]').forEach((b) => b.addEventListener('click', () => answerFollow(b.dataset.accept, true)));
  app.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => answerFollow(b.dataset.decline, false)));
  app.querySelectorAll('[data-unfollow]').forEach((b) => b.addEventListener('click', () => unfollow(b.dataset.unfollow)));
  app.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => { const p = S.plans.find((x) => x.id === b.dataset.plan); S.plan = p.body; render(); window.scrollTo(0, 0); }));

  const note = $('#note');
  note?.addEventListener('change', () => updateSave(S.sel, { note: note.value.trim() || null }, true));
  const q = $('#q');
  if (q) { q.addEventListener('input', () => { S.q = q.value; clearTimeout(wire.t); wire.t = setTimeout(runSearch, 220); }); if (S.view === 'search' && document.activeElement?.id !== 'q' && S.busy.focusQ) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  const aq = $('#anchorq');
  aq?.addEventListener('input', () => {
    const t = aq.value.trim().toLowerCase();
    const hits = t ? S.saves.filter(hasLoc).filter((s) => nameOf(s).toLowerCase().includes(t)).slice(0, 6) : [];
    $('#anchorhits').innerHTML = hits.map((s) => `<button class="row" data-anchor="${s.id}">${mark(s, 10)}<span class="grow">${esc(nameOf(s))}</span></button>`).join('');
    $('#anchorhits').querySelectorAll('[data-anchor]').forEach((b) => b.addEventListener('click', () => { S.anchor = b.dataset.anchor; render(); }));
  });
  $('#dayform')?.addEventListener('submit', (e) => { e.preventDefault(); writeDay($('#ask').value); });
  $('#pwform')?.addEventListener('submit', async (e) => { e.preventDefault(); const p = $('#npw').value; if (p.length < 8) return toast('Use at least 8 characters.'); const { error } = await sb.auth.updateUser({ password: p }); toast(error ? error.message : 'Password saved. You can sign in with it anywhere now.'); });
  $('#nameform')?.addEventListener('submit', (e) => { e.preventDefault(); saveName($('#dn').value); });
  $('#newlist')?.addEventListener('submit', (e) => { e.preventDefault(); newList($('#nl').value); });
  $('#follow')?.addEventListener('submit', (e) => { e.preventDefault(); follow($('#fe').value); });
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
  render(); window.scrollTo(0, 0);
}

async function act(a) {
  if (a === 'close') { S.sel = null; render(); }
  else if (a === 'been') { S.hideBeen = !S.hideBeen; render(); }
  else if (a === 'menu') { S.adminMenu = !S.adminMenu; render(); }
  else if (a === 'signout') { await sb.auth.signOut(); location.reload(); }
  else if (a === 'load-people') { const { data } = await sb.from('profiles').select('id, display_name, email').order('display_name'); S.people = data || []; render(); }
  else if (a === 'back-to-me') { S.viewAs = null; S.viewAsName = ''; S.sel = null; S.anchor = null; await loadSaves(); render(); }
  else if (a === 'enrich') enrichLoop();
  else if (a === 'save-taste') saveTaste();
  else if (a === 'day-from-here') { S.view = 'day'; loadPlans(); render(); }
  else if (a === 'day-from-list') { const l = S.lists.find((x) => x.id === S.browse); S.busy.ask = `A good day using my “${l?.name}” list.`; S.view = 'day'; loadPlans(); render(); }
  else if (a === 'shot-clear') { S.shot = null; render(); }
  else if (a === 'shot-save') saveShot();
}

/* ---------- actions ---------- */
async function updateSave(id, patch, quiet) {
  const s = S.saves.find((x) => x.id === id); Object.assign(s, patch);
  const { error } = await sb.from('saves').update(patch).eq('id', id);
  if (error) toast(error.message); else if (!quiet) render(); else toast('Saved');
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
  S.busy.ask = prompt; S.planBusy = true; S.plan = null; render();
  const { data, error } = await sb.functions.invoke('write-day', { body: { prompt, anchor_save_id: S.anchor, as_user: S.viewAs } });
  S.planBusy = false;
  S.plan = error ? { error: await fnError(error) } : data;
  loadPlans(); render();
}
async function fnError(error) { try { const j = await error.context.json(); return j.error || error.message; } catch { return error.message; } }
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
      for (let i = 0; i < items.length; i += 500) await sb.from('list_items').upsert(items.slice(i, i + 500), { onConflict: 'list_id,save_id', ignoreDuplicates: true });
    }
    if (starred.length) {
      const { data: list } = await sb.from('lists').upsert({ owner: o, name: 'Starred', source: 'takeout' }, { onConflict: 'owner,name' }).select('id').single();
      const saved = await upsertSaves(starred, () => ({ source: 'starred' }));
      await sb.from('list_items').upsert(saved.map((s) => ({ list_id: list.id, save_id: s.id })), { onConflict: 'list_id,save_id', ignoreDuplicates: true });
    }
    if (reviews.length) {
      const { data: list } = await sb.from('lists').upsert({ owner: o, name: 'Places I reviewed', source: 'takeout' }, { onConflict: 'owner,name' }).select('id').single();
      const saved = await upsertSaves(reviews, (r) => ({ source: 'review', my_rating: r.rating, my_review: r.text, status: 'been' }));
      await sb.from('list_items').upsert(saved.map((s) => ({ list_id: list.id, save_id: s.id })), { onConflict: 'list_id,save_id', ignoreDuplicates: true });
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

let enriching = false;
async function enrichLoop() {
  if (enriching) return; enriching = true;
  let total = S.saves.filter((s) => s.lookup_status === 'pending').length || 1, failures = 0;
  try {
    while (true) {
      const { data, error } = await sb.functions.invoke('enrich-places', { body: { limit: 15, as_user: S.viewAs } });
      if (error) { const m = await fnError(error); S.busy.progress = { label: m, pct: 0 }; render(); if (/not set/.test(m) || ++failures > 3) break; await new Promise((r) => setTimeout(r, 2500)); continue; }
      total = Math.max(total, data.remaining + 15);
      S.busy.progress = { label: data.remaining ? `Looking up your places… ${data.remaining} to go` : 'All looked up.', pct: Math.round(100 * (1 - data.remaining / total)) }; render();
      if (!data.remaining) break;
    }
  } finally {
    enriching = false; await loadSaves();
    setTimeout(() => { if (S.busy.progress?.label === 'All looked up.') { S.busy.progress = null; } render(); }, 2500);
    render();
  }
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

boot();
