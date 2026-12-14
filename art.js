// Hand-drawn page art for wander.earth: sun, ridgelines, oaks, citrus, postcards, birds.
// Ink #2A251F, pink-moment #D9A48E, clay #A4533F, sage #8E9B78, ochre #C9963F.
const ln = (c = '#2A251F', w = 1.6) => `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
const ink = ln();

export const ART = {
  // big sunrise over layered ridges, for sign-in
  sunrise: `<svg viewBox="0 0 360 260" role="img" aria-label="A sun rising over layered mountain ridges">
    <circle cx="214" cy="118" r="70" fill="#EBC3AE"/>
    <circle cx="214" cy="118" r="46" fill="#E3A98F"/>
    <g ${ln("#A4533F", 1.3)}>
      <path d="M214 22v16M214 198v0M138 118h-16M306 118h-16M160 64l-11-11M268 64l11-11M151 158l-12 8M277 158l12 8M181 36l-5-14M247 36l5-14"/>
    </g>
    <path d="M0 176c28-18 52-30 82-28 26 2 40-22 66-30 22-7 38 10 58 6 24-5 40-26 66-20 26 6 44 30 88 40v116H0Z" fill="#D9A48E"/>
    <path d="M0 176c28-18 52-30 82-28 26 2 40-22 66-30 22-7 38 10 58 6 24-5 40-26 66-20 26 6 44 30 88 40" ${ink}/>
    <path d="M0 206c40-14 70-8 104-18 30-9 52 6 86 2 40-5 70-22 108-12 26 7 44 16 62 22v60H0Z" fill="#8E9B78"/>
    <path d="M0 206c40-14 70-8 104-18 30-9 52 6 86 2 40-5 70-22 108-12 26 7 44 16 62 22" ${ink}/>
    <path d="M0 236c50-10 90 2 140-4s90-14 140-6c30 5 56 10 80 8v30H0Z" fill="#C9963F" opacity=".75"/>
    <g ${ink}><path d="M58 232v-26M58 214c-10-4-16-12-14-20 8-2 14 4 14 12M58 210c8-6 18-8 24-2-4 8-14 10-24 6"/>
    <path d="M300 230v-20M300 216c-8-2-12-8-10-14 6 0 10 4 10 10M300 214c6-4 12-4 16 0-4 6-10 6-16 4"/></g>
    <g ${ln("#2A251F", 1.2)}><path d="M96 70c6-4 10-4 14 0 4-4 8-4 14 0"/><path d="M128 52c4-3 7-3 10 0 3-3 6-3 10 0"/></g>
  </svg>`,
  // an oak on a hill with a small sun: "wander nearby"
  oak: `<svg viewBox="0 0 240 200" role="img" aria-label="An oak tree on a hill under a small sun">
    <circle cx="186" cy="48" r="22" fill="#EBC3AE"/><circle cx="186" cy="48" r="22" ${ln("#A4533F", 1.2)}/>
    <path d="M0 170c40-22 90-30 140-24 40 5 70 18 100 26v28H0Z" fill="#8E9B78"/>
    <path d="M0 170c40-22 90-30 140-24 40 5 70 18 100 26" ${ink}/>
    <path d="M88 152c2-18 0-34-6-48M96 150c0-20 4-36 12-48M88 118c-12-6-20-4-28 2M100 112c10-8 22-10 32-6" ${ink}/>
    <path d="M44 100c-14-4-18-22-4-30-6-16 12-28 26-20 6-16 30-18 38-4 12-10 32-4 32 12 16 2 22 20 10 30 8 14-6 28-22 22-8 12-28 12-36 2-14 8-34 2-36-12z" fill="#A9B394" opacity=".9"/>
    <path d="M44 100c-14-4-18-22-4-30-6-16 12-28 26-20 6-16 30-18 38-4 12-10 32-4 32 12 16 2 22 20 10 30 8 14-6 28-22 22-8 12-28 12-36 2-14 8-34 2-36-12z" ${ink}/>
    <g fill="#2A251F"><circle cx="64" cy="78" r="1.6"/><circle cx="96" cy="64" r="1.6"/><circle cx="118" cy="86" r="1.6"/><circle cx="80" cy="98" r="1.6"/><circle cx="132" cy="70" r="1.6"/></g>
  </svg>`,
  // the sun's arc across a day, with little times: "write me a day"
  arc: `<svg viewBox="0 0 260 180" role="img" aria-label="The sun's path across the sky from morning to evening">
    <path d="M20 150c30-110 190-110 220 0" ${ink} stroke-dasharray="2 7"/>
    <circle cx="40" cy="104" r="9" fill="#EBC3AE"/><circle cx="130" cy="44" r="16" fill="#E3A98F"/><circle cx="222" cy="104" r="11" fill="#C9963F" opacity=".85"/>
    <g ${ln("#A4533F", 1.2)}><path d="M130 18v-8M130 78v8M104 44h-8M156 44h8M112 26l-6-6M148 26l6-6M112 62l-6 6M148 62l6 6"/></g>
    <path d="M0 150c60-8 90 4 130 0s80-10 130-2v32H0Z" fill="#D9A48E" opacity=".8"/><path d="M0 150c60-8 90 4 130 0s80-10 130-2" ${ink}/>
    <g font-family="Instrument Serif" font-style="italic" font-size="13" fill="#6B6157"><text x="26" y="132">7:30</text><text x="118" y="104">noon</text><text x="204" y="134">dusk</text></g>
  </svg>`,
  // a citrus branch: "search & lists"
  citrus: `<svg viewBox="0 0 240 190" role="img" aria-label="A citrus branch with two oranges and leaves">
    <path d="M8 40c50 6 96 30 128 70 20 24 50 40 92 44" ${ink}/>
    <g fill="#8E9B78"><path d="M60 50c10-20 32-24 40-18-8 18-26 24-40 18z"/><path d="M98 70c18-12 40-6 44 4-14 12-34 10-44-4z"/><path d="M150 118c6-22 26-30 36-26-4 20-22 30-36 26z"/><path d="M40 44c-6-18 4-34 14-36 6 16-2 32-14 36z"/></g>
    <g ${ink}><path d="M60 50c10-20 32-24 40-18-8 18-26 24-40 18zM98 70c18-12 40-6 44 4-14 12-34 10-44-4zM150 118c6-22 26-30 36-26-4 20-22 30-36 26zM40 44c-6-18 4-34 14-36 6 16-2 32-14 36z"/></g>
    <circle cx="112" cy="112" r="24" fill="#D98B4A"/><circle cx="112" cy="112" r="24" ${ink}/>
    <circle cx="196" cy="160" r="19" fill="#C9963F"/><circle cx="196" cy="160" r="19" ${ink}/>
    <g fill="#2A251F" opacity=".5"><circle cx="104" cy="104" r="1"/><circle cx="118" cy="120" r="1"/><circle cx="122" cy="104" r="1"/><circle cx="190" cy="154" r="1"/><circle cx="200" cy="166" r="1"/></g>
  </svg>`,
  // a little stack of postcards: "add places"
  postcards: `<svg viewBox="0 0 250 190" role="img" aria-label="A stack of postcards, one showing a sun over hills">
    <g transform="rotate(-8 120 100)"><rect x="40" y="40" width="160" height="110" fill="#F7EFE6"/><rect x="40" y="40" width="160" height="110" ${ink}/></g>
    <g transform="rotate(5 130 100)"><rect x="54" y="34" width="160" height="110" fill="#FBF6EF"/><rect x="54" y="34" width="160" height="110" ${ink}/>
      <circle cx="104" cy="84" r="18" fill="#E3A98F"/><path d="M66 124c22-18 40-16 58-8 18-14 40-18 82-4v20H66Z" fill="#8E9B78"/><path d="M66 124c22-18 40-16 58-8 18-14 40-18 82-4" ${ink}/>
      <rect x="172" y="44" width="30" height="36" fill="none" stroke="#A4533F" stroke-width="1.3" stroke-dasharray="3 3"/><path d="M178 58c6-6 12-6 18 0M178 66c6 6 12 6 18 0" stroke="#A4533F" stroke-width="1.2" fill="none"/>
      <path d="M150 100h50M150 110h40M150 120h46" ${ln("#2A251F", 1.1)}/></g>
  </svg>`,
  // two birds on a wire: "friends"
  birds: `<svg viewBox="0 0 250 170" role="img" aria-label="Two small birds sitting together on a wire">
    <path d="M0 110c80 22 170 22 250 0" ${ink}/>
    <circle cx="200" cy="40" r="18" fill="#EBC3AE"/>
    <g><path d="M82 112c-18 0-28-12-26-26 2-12 14-20 26-16 6-10 20-10 26 0 4 8 0 18-6 24-4 10-10 18-20 18z" fill="#D9A48E"/>
    <path d="M82 112c-18 0-28-12-26-26 2-12 14-20 26-16 6-10 20-10 26 0 4 8 0 18-6 24-4 10-10 18-20 18z" ${ink}/>
    <path d="M110 72l10 2-8 4M98 72h.1M70 112v10M86 112v10M56 90c-8 2-14 8-16 16" ${ink}/></g>
    <g><path d="M156 116c18 0 28-12 26-26-2-12-14-20-26-16-6-10-20-10-26 0-4 8 0 18 6 24 4 10 10 18 20 18z" fill="#8E9B78"/>
    <path d="M156 116c18 0 28-12 26-26-2-12-14-20-26-16-6-10-20-10-26 0-4 8 0 18 6 24 4 10 10 18 20 18z" ${ink}/>
    <path d="M128 76l-10 2 8 4M140 76h.1M152 116v8M168 116v8M182 94c8 2 14 8 16 16" ${ink}/></g>
    <path d="M119 52c-4-6 2-12 6-8 4-4 10 2 6 8l-6 6z" fill="#A4533F"/>
  </svg>`,
};

// A wobbly, hand-drawn line to use instead of a ruled border.
export const WOBBLE = `<svg class="wobble" viewBox="0 0 1200 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6c60-4 120 3 180 1s110-5 170-2 120 5 180 2 110-6 170-3 120 5 180 2 110-4 170-1 90 3 150 1" stroke="#B9A994" stroke-width="1.4" fill="none" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;

// Footer, on every page.
export const FOOTER = `<footer class="foot">
  <div class="wobble-wrap">${WOBBLE}</div>
  <div class="foot-row">
    <span class="foot-mark">wander<span style="color:var(--clay)">.earth</span></span>
    <span class="foot-note">for slow days and the places you meant to go</span>
    <span class="foot-credit">a <strong>DC/St0ne</strong> creation</span>
  </div>
</footer>`;
