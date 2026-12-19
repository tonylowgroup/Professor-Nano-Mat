/* Band Label Explorer: search -> material card + Brillouin zone -> character table.
   Routes: #/  ·  #/<id>  ·  #/<id>/<point>      (all data is static, from data/materials.js) */
(function () {
  "use strict";
  const DATA = window.PNM_DATA;
  const app = document.getElementById("app");
  const crumbs = document.getElementById("crumbs");
  const byId = Object.fromEntries(DATA.materials.map((m) => [m.id, m]));

  // ------------------------------------------------------------ formatting
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PRIME = (s) => s.replace(/''/g, "″").replace(/'/g, "′");

  // "GM5+" -> Γ₅⁺ ; "X1" -> X₁ ; "K6" -> K₆
  function bilbaoLabel(lab) {
    const m = lab.match(/^(GM|[A-Z])(\d+)([+-]?)$/);
    if (!m) return esc(lab);
    const p = m[1] === "GM" ? "Γ" : m[1];
    return `${p}<sub>${m[2]}</sub>${m[3] ? `<sup>${m[3] === "-" ? "−" : "+"}</sup>` : ""}`;
  }
  // "Γ25'" -> Γ₂₅′
  function bswLabel(lab) {
    const m = lab.match(/^(Γ|[A-Z])(\d+)('*)$/);
    if (!m) return esc(lab);
    return `${m[1]}<sub>${m[2]}</sub>${PRIME(m[3])}`;
  }
  // "A1g" -> A₁g ; "E''" -> E″ ; "A2''" -> A₂″ ; "B3u" -> B₃u
  function mullikenLabel(lab) {
    const m = lab.match(/^([ABET])(\d?)([gu]?)('*)$/);
    if (!m) return esc(lab);
    const sub = m[2] + m[3];
    return `${m[1]}${sub ? `<sub>${sub}</sub>` : ""}${PRIME(m[4])}`;
  }
  const pointName = (n) => (n === "GM" ? "Γ" : n);
  function fracTxt(t) {
    const map = { "0": "0", "1/4": "¼", "1/2": "½", "3/4": "¾", "1/3": "⅓", "2/3": "⅔", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞" };
    return map[t] || t;
  }
  // Seitz symbol {R|v} from the op description built by tools/build_data.py
  function seitz(op) {
    let r;
    if (op.sym === "1") r = "1";
    else if (op.sym === "-1") r = '<span class="ovl">1</span>';
    else {
      const base = op.sym.startsWith("-") ? `<span class="ovl">${op.sym.slice(1)}</span>` : op.sym;
      const axis = op.axis.map((c) => (c < 0 ? `<span class="ovl">${-c}</span>` : String(c))).join("");
      r = `${base}${op.sense ? `<sup>${op.sense === "-" ? "−" : "+"}</sup>` : ""}<sub>${axis}</sub>`;
    }
    const t = op.t.every((v) => v === "0") ? "0" : op.t.map(fracTxt).join(" ");
    return `{${r}|${t}}`;
  }
  function schLabel(cls) {
    const s = cls.sch;
    const base = { E: "E", i: "i", "σ": "σ" }[s] || `${s[0]}<sub>${s.slice(1)}</sub>`;
    return `${cls.size > 1 ? cls.size : ""}${base}`;
  }
  const num = (v) => (v < 0 ? "−" + Math.abs(v) : String(v)).replace(/\.0+$/, "");
  const mpUrl = (id) => `https://next-gen.materialsproject.org/materials/${id}`;
  const bilbaoGenpos = (sg) => `https://www.cryst.ehu.es/cgi-bin/cryst/programs/nph-getgen?gnum=${sg}&what=gp`;
  const BILBAO_REPRES = "https://www.cryst.ehu.es/cgi-bin/cryst/programs/representations.pl";

  // ------------------------------------------------------------ routing
  function route() {
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/").filter(Boolean);
    const [id, pt] = parts;
    if (!id) return viewHome();
    if (id === "labels") return viewSearch("");
    if (id === "bands") return viewBands(pt);
    if (id === "responses") return viewResponses(pt);
    if (id.startsWith("search=")) return viewSearch(id.slice(7));
    const m = byId[id];
    if (!m) return viewSearch(id);
    if (pt && m.kpoints[pt]) return viewPoint(m, pt);
    return viewMaterial(m);
  }
  window.addEventListener("hashchange", () => { route(); app.focus({ preventScroll: true }); window.scrollTo(0, 0); });

  const HOME = { html: "Tools", href: "#/" };
  function setCrumbs(items) {
    crumbs.innerHTML = items.map((it, i) => (i === items.length - 1 ? `<span class="here">${it.html}</span>` : `<a href="${it.href}">${it.html}</a>`)).join('<span class="sep">›</span>');
  }

  // ------------------------------------------------------------ home: the tools
  const ICON_LABELS = `<svg viewBox="0 0 120 80" aria-hidden="true"><polygon points="60,6 104,30 104,62 60,76 16,62 16,30" class="ic-line"/><circle cx="60" cy="42" r="5" class="ic-dot"/><circle cx="104" cy="30" r="5" class="ic-dot"/><text x="66" y="40" class="ic-t">Γ</text><text x="92" y="22" class="ic-t">X</text></svg>`;
  const ICON_RESP = `<svg viewBox="0 0 120 80" aria-hidden="true"><g class="ic-grid">${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${30 + c * 22}" y="${8 + r * 22}" width="18" height="18" rx="3" class="${r === c ? "on" : (r + c) % 2 ? "off" : "tw"}"/>`).join("")).join("")}</g></svg>`;
  const ICON_BANDS = `<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M10 70 V8 M10 70 H112" class="ic-axis"/><path d="M12 22 Q40 52 60 40 T110 18" class="ic-band a"/><path d="M12 60 Q40 30 60 46 T110 62" class="ic-band b"/><path d="M12 50 Q50 58 110 48" class="ic-band c"/></svg>`;
  function viewHome() {
    setCrumbs([HOME]);
    document.title = "Professor Nano · Tools for Symmetry Made Visible";
    app.innerHTML = `
      <section class="hero">
        <h1>From symmetry to electronic bands, to <span class="term">responses</span></h1>
        <p class="mute">Pick a crystal and follow one thread all the way through: the symmetry of its atoms, the labels that symmetry stamps on every band, and the responses it allows or forbids. Interactive companions to the YouTube course <i>Symmetry Made Visible</i>.</p>
      </section>
      <section class="tools">
        <a class="tool" href="#/labels">
          <div class="tool-pic">${ICON_LABELS}</div>
          <div class="tool-body">
            <span class="tag ok">ready</span>
            <h2>Band Label Explorer</h2>
            <p>Find a material by formula or Materials Project ID, click a point in its Brillouin zone, and read the band labels there: BSW, Mulliken and Bilbao side by side, with characters, basis functions and the orbitals each label comes from.</p>
            <span class="go">Open →</span>
          </div>
        </a>
        <a class="tool" href="#/bands">
          <div class="tool-pic">${ICON_BANDS}</div>
          <div class="tool-body">
            <span class="tag warn">in construction</span>
            <h2>Band structure and orbital projections</h2>
            <p>Pick a material and see its DFT band structure, with each band coloured by the atomic orbitals it is made of, and the symmetry labels at the high-symmetry points.</p>
            <span class="go">Preview →</span>
          </div>
        </a>
        <a class="tool" href="#/responses">
          <div class="tool-pic">${ICON_RESP}</div>
          <div class="tool-body">
            <span class="tag warn">in construction</span>
            <h2>Shape of responses</h2>
            <p>Pick a material and see which entries of its response tensors symmetry allows: conductivity, the Hall effect, piezoelectricity, second-harmonic generation. Zeros and equal entries come straight from the point group.</p>
            <span class="go">Preview →</span>
          </div>
        </a>
      </section>`;
  }

  // ------------------------------------------------------------ tool 2: band structure (in construction)
  const CONSTRUCTION = `
    <svg class="cartoon" viewBox="0 0 640 360" role="img" aria-label="Cartoon: a band structure plot half drawn, with a traffic cone and a striped barrier reading In construction">
      <defs><pattern id="stripes" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="28" fill="#ffb07a"/><rect x="14" width="14" height="28" fill="#17191d"/></pattern></defs>
      <path d="M70 300 V40 M70 300 H590" class="cx-axis"/>
      ${[0, 1, 2, 3].map((i) => `<line x1="${170 + i * 130}" y1="40" x2="${170 + i * 130}" y2="300" class="cx-grid"/>`).join("")}
      <text x="62" y="322" class="cx-k">Γ</text><text x="162" y="322" class="cx-k">X</text><text x="292" y="322" class="cx-k">W</text><text x="422" y="322" class="cx-k">L</text><text x="552" y="322" class="cx-k">Γ</text>
      <text x="40" y="44" class="cx-k" transform="rotate(-90 40 44)" text-anchor="end">E</text>
      <path d="M70 80 C110 82 140 120 170 140 S230 150 250 152" class="cx-band b1"/>
      <path d="M70 80 C110 90 140 170 170 190 S230 196 250 200" class="cx-band b2"/>
      <path d="M70 250 C110 248 140 220 170 214 S230 206 250 204" class="cx-band b3"/>
      <path d="M250 152 C300 150 360 120 430 110 S540 90 590 80" class="cx-band b1 todo"/>
      <path d="M250 200 C300 205 360 230 430 236 S540 248 590 250" class="cx-band b3 todo"/>
      <g transform="translate(250 152)"><circle r="7" class="cx-pen"/></g>
      <g transform="translate(330 214)">
        <rect x="0" y="0" width="230" height="40" rx="6" fill="url(#stripes)" stroke="#17191d" stroke-width="3"/>
        <rect x="-6" y="40" width="10" height="46" fill="#a3abb8"/><rect x="216" y="40" width="10" height="46" fill="#a3abb8"/>
        <rect x="22" y="8" width="186" height="24" rx="4" fill="#17191d"/>
        <text x="115" y="26" class="cx-sign" text-anchor="middle">IN CONSTRUCTION</text>
      </g>
      <g transform="translate(250 230)">
        <polygon points="0,70 22,0 34,0 56,70" fill="#ff7f6b"/>
        <polygon points="9,42 47,42 43,30 13,30" fill="#eef1f5"/>
        <rect x="-8" y="68" width="72" height="9" rx="3" fill="#ff7f6b"/>
      </g>
    </svg>`;
  function viewResponses(id) {
    const m = id && byId[id];
    setCrumbs([HOME, { html: "Shape of responses", href: "#/responses" }, ...(m ? [{ html: m.id === "graphene" ? "Graphene" : esc(m.formula), href: `#/responses/${m.id}` }] : [])]);
    document.title = "Shape of responses · Professor Nano";
    const cells = [0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${70 + c * 70}" y="${50 + r * 70}" width="58" height="58" rx="8" class="${r === c ? "cx-on" : "cx-q"}"/><text x="${99 + c * 70}" y="${88 + r * 70}" text-anchor="middle" class="cx-cell">${r === c ? "σ" : "?"}</text>`).join("")).join("");
    app.innerHTML = `
      <section class="hero">
        <h1>Shape of responses</h1>
        <p class="mute">Neumann's principle: a crystal's response tensors must be unchanged by every symmetry of its point group. Pick a material to see which entries survive, which vanish and which are forced equal, for conductivity, the Hall effect, piezoelectricity and second-harmonic generation.</p>
        <div class="chips" style="margin-top:14px"><span class="mute small">Material</span>
          ${DATA.materials.map((x) => `<a class="chip${m && x.id === m.id ? " on" : ""}" href="#/responses/${x.id}">${x.id.startsWith("mp-") ? `${esc(x.formula)} · ${x.id}` : x.id === "graphene" ? "Graphene" : esc(x.formula)}</a>`).join("")}
        </div>
      </section>
      <section class="panel build">
        <svg class="cartoon" viewBox="0 0 640 360" role="img" aria-label="Cartoon: a 3 by 3 tensor with only the diagonal filled in, and an In construction barrier">
          <defs><pattern id="stripes2" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="28" fill="#ffb07a"/><rect x="14" width="14" height="28" fill="#17191d"/></pattern></defs>
          <path d="M58 44 h-10 v214 h10 M292 44 h10 v214 h-10" class="cx-axis"/>
          ${cells}
          <g transform="translate(350 120)">
            <rect x="0" y="0" width="240" height="40" rx="6" fill="url(#stripes2)" stroke="#17191d" stroke-width="3"/>
            <rect x="-6" y="40" width="10" height="70" fill="#a3abb8"/><rect x="226" y="40" width="10" height="70" fill="#a3abb8"/>
            <rect x="24" y="8" width="192" height="24" rx="4" fill="#17191d"/>
            <text x="120" y="26" class="cx-sign" text-anchor="middle">IN CONSTRUCTION</text>
          </g>
          <g transform="translate(450 250)"><polygon points="0,70 22,0 34,0 56,70" fill="#ff7f6b"/><polygon points="9,42 47,42 43,30 13,30" fill="#eef1f5"/><rect x="-8" y="68" width="72" height="9" rx="3" fill="#ff7f6b"/></g>
        </svg>
        <div>
          <h2>${m ? `${esc(m.formula)} (${m.pointgroup}): coming soon` : "In construction"}</h2>
          <p class="mute">${m ? `The point group is known, so its tensor shapes can be worked out; this page is not built yet. Meanwhile, ${esc(m.formula)}'s symmetry is in the Band Label Explorer.` : "Pick a material above to see what is planned for it."}</p>
          ${m ? `<p><a class="btn ghost" href="#/${m.id}">Open ${esc(m.formula)} in the Band Label Explorer →</a></p>` : ""}
          <h3 style="margin-top:16px">Planned</h3>
          <ul class="mute plan">
            <li>Rank-2: conductivity and dielectric tensor, with the Hall part</li>
            <li>Rank-3: piezoelectric and second-harmonic tensors (zero when there is inversion)</li>
            <li>Each entry shown as allowed, zero, or tied to another, with the symmetry that forces it</li>
          </ul>
        </div>
      </section>`;
  }

  function viewBands(id) {
    const m = id && byId[id];
    setCrumbs([HOME, { html: "Band structure and orbital projections", href: "#/bands" }, ...(m ? [{ html: m.id === "graphene" ? "Graphene" : esc(m.formula), href: `#/bands/${m.id}` }] : [])]);
    document.title = "Band structure and orbital projections · Professor Nano";
    app.innerHTML = `
      <section class="hero">
        <h1>Band structure and orbital projections</h1>
        <p class="mute">Pick a material. Its band structure, computed with density functional theory, will be drawn along the high-symmetry path, each band coloured by the s, p and d orbitals it is made of, with the symmetry labels from the Band Label Explorer at Γ, X, L and the other points.</p>
        <div class="chips" style="margin-top:14px"><span class="mute small">Material</span>
          ${DATA.materials.map((x) => `<a class="chip${m && x.id === m.id ? " on" : ""}" href="#/bands/${x.id}">${x.id.startsWith("mp-") ? `${esc(x.formula)} · ${x.id}` : x.id === "graphene" ? "Graphene" : esc(x.formula)}</a>`).join("")}
        </div>
      </section>
      <section class="panel build">
        ${CONSTRUCTION}
        <div>
          <h2>${m ? `${esc(m.formula)}: not computed yet` : "In construction"}</h2>
          <p class="mute">The DFT calculations for this tool are being run. ${m ? `Until they are, you can read ${esc(m.formula)}'s labels point by point.` : "Pick a material above to see what is planned for it."}</p>
          ${m ? `<p><a class="btn ghost" href="#/${m.id}">Open ${esc(m.formula)} in the Band Label Explorer →</a></p>` : ""}
          <h3 style="margin-top:16px">Planned</h3>
          <ul class="mute plan">
            <li>Bands along the standard path through the Brillouin zone</li>
            <li>Orbital projections ("fat bands"): s, p, d weight on each atom</li>
            <li>Each band at a high-symmetry point tagged with its BSW, Mulliken and Bilbao label</li>
            <li>Spin–orbit coupling on and off</li>
          </ul>
        </div>
      </section>`;
  }

  // ------------------------------------------------------------ step 1: search
  function lookup(qRaw) {
    const q = qRaw.trim();
    if (!q) return null;
    const ql = q.toLowerCase().replace(/\s+/g, "");
    // 1. a Materials Project ID
    if (/^mp-?\d+$/.test(ql)) {
      const id = ql.replace(/^mp-?/, "mp-");
      if (byId[id]) return { go: id };
      for (const [formula, list] of Object.entries(DATA.polymorphs)) {
        const hit = list.find((p) => p.id === id);
        if (hit) return { results: [{ ...hit, formula, curated: false }], note: `${id} is a real Materials Project entry, but it is not curated in this prototype yet.` };
      }
      return { results: [], note: `${id} is not in this prototype. Open it on the Materials Project to see what it is.`, mp: id };
    }
    // 2. a curated material by name (e.g. "graphene", "silicon")
    const named = DATA.materials.filter((m) => m.name.toLowerCase().replace(/\s+/g, "").includes(ql) || m.id === ql
      || (m.aliases || []).some((a) => a.replace(/\s+/g, "") === ql));
    // 3. a formula: show every polymorph we know, curated first
    const formula = Object.keys(DATA.polymorphs).find((f) => f.toLowerCase() === ql);
    if (formula) {
      const cur = DATA.materials.filter((m) => m.formula === formula).map((m) => ({ id: m.id, name: m.name, formula, curated: true, m }));
      const other = DATA.polymorphs[formula].filter((p) => !byId[p.id]).map((p) => ({ ...p, formula, curated: false }));
      return { results: [...cur, ...other], formula };
    }
    if (named.length) return { results: named.map((m) => ({ id: m.id, name: m.name, formula: m.formula, curated: true, m })) };
    return { results: [], note: `Nothing called “${q}” in this prototype yet. It knows Si, GaAs, graphene (C) and the square-lattice model.` };
  }

  function viewSearch(q) {
    setCrumbs([HOME, { html: "Band Label Explorer", href: "#/labels" }]);
    document.title = "Band Label Explorer · Professor Nano";
    app.innerHTML = `
      <section class="hero">
        <h1>Which labels sit on <span class="term">your</span> bands?</h1>
        <p class="mute">Type a formula or a Materials Project ID. Pick the crystal, click a point in its Brillouin zone, and read the labels there in three notations side by side.</p>
        <form class="search" id="sform" role="search">
          <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="mp-149, GaAs, C …" aria-label="Formula or Materials Project ID" value="${esc(q)}">
          <button class="btn" type="submit">Find</button>
        </form>
        <div class="chips"><span class="mute small">Try</span>
          <button class="chip" data-q="mp-149">mp-149</button>
          <button class="chip" data-q="GaAs">GaAs</button>
          <button class="chip" data-q="C">C</button>
          <button class="chip" data-q="graphene">graphene</button>
          <button class="chip" data-q="square">square lattice</button>
        </div>
      </section>
      <section class="results" id="results" aria-live="polite"></section>`;
    const input = document.getElementById("q");
    const show = (val) => {
      const res = lookup(val);
      const box = document.getElementById("results");
      if (!res) { box.innerHTML = ""; return; }
      if (res.go) { location.hash = `#/${res.go}`; return; }
      let html = "";
      if (res.formula) html += `<p class="mute small">${res.results.length} crystal${res.results.length > 1 ? "s" : ""} with formula <b>${esc(res.formula)}</b>. Pick one.</p>`;
      html += res.results.map((r) => r.curated
        ? `<a class="result" href="#/${r.id}"><span><b>${esc(r.name)}</b><br><span class="id">${r.id.startsWith("mp-") ? r.id : r.m.parent ? "no mp-ID · parent " + esc(r.m.parent) : "model · no mp-ID"}</span> · <span class="mute small">${r.m.sg_html} (No. ${r.m.sg})</span></span><span class="tag ok">open</span></a>`
        : `<a class="result off" href="${mpUrl(r.id)}" target="_blank" rel="noopener"><span><b>${esc(r.name)}</b><br><span class="id">${r.id}</span></span><span class="tag warn">not curated yet · view on MP ↗</span></a>`).join("");
      if (res.note) html += `<p class="msg">${esc(res.note)}${res.mp ? ` <a href="${mpUrl(res.mp)}" target="_blank" rel="noopener">Open ${esc(res.mp)} on the Materials Project ↗</a>` : ""}</p>`;
      box.innerHTML = html;
    };
    document.getElementById("sform").addEventListener("submit", (e) => { e.preventDefault(); show(input.value); });
    app.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.q; show(b.dataset.q); }));
    if (q) show(q);
    else input.focus();
  }

  // ------------------------------------------------------------ step 2: material + zone
  function materialCard(m) {
    const ns = m.symmorphic ? `<span class="badge s">symmorphic</span>` : `<span class="badge ns">nonsymmorphic</span>`;
    const sites = m.sites.map((s) => `${s.el} at ${s.wyckoff}, site symmetry ${s.site_sym}`).join("<br>");
    const idLine = m.id.startsWith("mp-")
      ? `<a href="${mpUrl(m.id)}" target="_blank" rel="noopener">${m.id} ↗</a>`
      : m.parent ? `no mp-ID (2D) · parent crystal <a href="${mpUrl(m.parent)}" target="_blank" rel="noopener">${m.parent} ↗</a>`
      : `model (no mp-ID)`;
    return `
      <div class="panel card">
        <h3>2 · The crystal</h3>
        <h1>${esc(m.formula)}</h1>
        <div class="name">${esc(m.name)}</div>
        <dl class="facts">
          <dt>Handle</dt><dd>${idLine}</dd>
          <dt>Space group</dt><dd>${m.sg_html} (No. ${m.sg})${ns}</dd>
          <dt>Point group</dt><dd>${m.pointgroup}</dd>
          <dt>Lattice</dt><dd>${esc(m.lattice)}</dd>
          <dt>Atoms</dt><dd>${sites}</dd>
        </dl>
        <p class="note key">${m.summary}</p>
        <p class="note">${m.origin}</p>
        ${m.mp_note ? `<p class="note">${m.mp_note}</p>` : ""}
        <div class="links">
          ${m.id.startsWith("mp-") ? `<a class="btn ghost" href="${mpUrl(m.id)}" target="_blank" rel="noopener">Materials Project ↗</a>` : m.parent ? `<a class="btn ghost" href="${mpUrl(m.parent)}" target="_blank" rel="noopener">Graphite on MP ↗</a>` : ""}
          <a class="btn ghost" href="${bilbaoGenpos(m.sg)}" target="_blank" rel="noopener">Bilbao: symmetry operations ↗</a>
          <a class="btn ghost" href="${BILBAO_REPRES}" target="_blank" rel="noopener">Bilbao: REPRES ↗</a>
        </div>
      </div>`;
  }

  function viewMaterial(m) {
    setCrumbs([HOME, { html: "Band Label Explorer", href: "#/labels" }, { html: `2 · ${esc(m.formula)} · ${esc(m.id)}`, href: `#/${m.id}` }]);
    document.title = `${m.formula} · Band Label Explorer`;
    const pts = Object.entries(m.kpoints);
    app.innerHTML = `
      <div class="mat">
        ${materialCard(m)}
        <div class="panel zone">
          <div class="zone-head">
            <h3>3 · Its Brillouin zone</h3>
            <span class="mute small">${m.bz === "fcc" ? "Drag to rotate. " : ""}Click a high-symmetry point.</span>
          </div>
          <div id="bz"></div>
          <div class="pointbar">
            ${pts.map(([k, p]) => `<a class="pointbtn" href="#/${m.id}/${k}">${pointName(k)}</a>`).join("")}
            ${m.inactive.map((p) => `<span class="pointbtn off" title="${p.name}: table coming later">${p.name}</span>`).join("")}
          </div>
          <p class="mute small" style="margin-top:10px">Points with the same letter are related by a symmetry of the crystal, so they carry the same labels.${m.inactive.length ? " Grey points are coming later." : ""}</p>
        </div>
      </div>`;
    drawZone(document.getElementById("bz"), m);
  }

  // ------------------------------------------------------------ Brillouin zone drawing
  const SVGNS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent) {
    const e = document.createElementNS(SVGNS, name);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => Math.sqrt(dot(a, a));

  // fcc zone in units of 2π/a (conventional reciprocal axes = Cartesian)
  function fccGeometry() {
    const verts = [];
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      const v = [0, 0, 0]; v[p[0]] = 0; v[p[1]] = 0.5 * s1; v[p[2]] = 1 * s2;
      if (!verts.some((w) => norm(sub(w, v)) < 1e-9)) verts.push(v);
    }
    const faces = [];
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const n = [0, 0, 0]; n[a] = s; faces.push({ n, d: 1 }); }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) faces.push({ n: [sx, sy, sz], d: 1.5 });
    const edges = [];
    for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) {
      if (Math.abs(norm(sub(verts[i], verts[j])) - Math.SQRT1_2) < 1e-6) {
        const fs = faces.map((f, k) => (Math.abs(dot(f.n, verts[i]) - f.d) < 1e-9 && Math.abs(dot(f.n, verts[j]) - f.d) < 1e-9 ? k : -1)).filter((k) => k >= 0);
        edges.push({ a: verts[i], b: verts[j], faces: fs });
      }
    }
    return { verts, faces, edges };
  }
  // all points of the star of each labelled point (cubic O_h acting on the representative)
  function cubicStar(v) {
    const out = [];
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const w = [v[p[0]] * sx, v[p[1]] * sy, v[p[2]] * sz];
      if (!out.some((u) => norm(sub(u, w)) < 1e-9)) out.push(w);
    }
    return out;
  }

  function drawZone(host, m) {
    if (m.bz === "hex") return drawHex(host, m);
    if (m.bz === "square") return drawSquare(host, m);
    const G = fccGeometry();
    const W = 620, H = 540, S = 150, cx = W / 2, cy = H / 2 + 6;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `Brillouin zone of ${m.formula}` }, host);
    let yaw = -1.12, pitch = 0.42;
    const rot = (v) => {
      // world: ky is "up" on screen? Use kz up, view from a raised angle.
      const [x, y, z] = v;
      const x1 = x * Math.cos(yaw) - y * Math.sin(yaw), y1 = x * Math.sin(yaw) + y * Math.cos(yaw);
      const y2 = y1 * Math.cos(pitch) - z * Math.sin(pitch), z2 = y1 * Math.sin(pitch) + z * Math.cos(pitch);
      return [x1, y2, z2]; // screen x = x1, screen up = z2, depth (towards viewer) = -y2
    };
    const proj = (v) => { const r = rot(v); return [cx + S * r[0], cy - S * r[2], -r[1]]; };
    const gEdges = el("g", {}, svg), gPaths = el("g", {}, svg), gAxes = el("g", {}, svg), gPts = el("g", {}, svg);
    const active = Object.entries(m.kpoints).map(([k, p]) => ({ key: k, name: p.name, v: p.draw, on: true }));
    const inactive = m.inactive.map((p) => ({ key: p.name, name: p.name, v: p.draw, on: false }));
    const paths = [["GM", "X"], ["GM", "L"], ["GM", "K"]];
    function render() {
      gEdges.innerHTML = ""; gPaths.innerHTML = ""; gAxes.innerHTML = ""; gPts.innerHTML = "";
      const viewDepth = (n) => -rot(n)[1]; // >0 means the face normal points at the viewer
      for (const e of G.edges) {
        const front = e.faces.some((k) => viewDepth(G.faces[k].n) > 1e-9);
        const a = proj(e.a), b = proj(e.b);
        el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: front ? "edge" : "edge back" }, gEdges);
      }
      // axes
      const O = proj([0, 0, 0]);
      [["k_x", [1.45, 0, 0]], ["k_y", [0, 1.45, 0]], ["k_z", [0, 0, 1.45]]].forEach(([lab, v]) => {
        const p = proj(v), q = proj(v.map((c) => c * 0.72));
        el("line", { x1: q[0], y1: q[1], x2: p[0], y2: p[1], class: "axis" }, gAxes);
        const t = el("text", { x: p[0] + 4, y: p[1] - 4, class: "axis-label" }, gAxes);
        t.innerHTML = `${lab[0]}<tspan baseline-shift="sub" font-size="10">${lab[2]}</tspan>`;
      });
      // paths from Γ
      const where = Object.fromEntries([...active, ...inactive].map((p) => [p.key, p.v]));
      for (const [a, b] of paths) if (where[a] && where[b]) {
        const p = proj(where[a]), q = proj(where[b]);
        el("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: "path" }, gPaths);
      }
      // points: twins of the star first, then the labelled representative
      const items = [];
      for (const p of active) {
        const reps = p.key === "GM" ? [p.v] : cubicStar(p.v);
        for (const w of reps) items.push({ p, w, twin: norm(sub(w, p.v)) > 1e-9 });
      }
      for (const p of inactive) items.push({ p, w: p.v, twin: false });
      items.sort((A, B) => proj(A.w)[2] - proj(B.w)[2]);
      for (const it of items) {
        const [x, y, d] = proj(it.w);
        const g = el("g", { class: `kpt${it.p.on ? "" : " off"}${it.twin ? " twin" : ""}`, transform: `translate(${x},${y})` }, gPts);
        const r = it.twin ? 5 : 7.5;
        el("circle", { class: "hit", r: 15 }, g);
        el("circle", { class: "dot", r: d < 0 && it.twin ? r * 0.8 : r }, g);
        if (!it.twin) {
          let ox = x - cx, oy = y - cy; const L = Math.hypot(ox, oy) || 1;
          ox = ox / L; oy = oy / L;
          const off = it.p.on ? 22 : 18;
          const t = el("text", { x: ox * off - 6, y: oy * off + 7 }, g); t.textContent = it.p.name;
          const title = el("title", {}, g); title.textContent = it.p.on ? `${it.p.name}: open its character table` : `${it.p.name}: coming later`;
        }
        if (it.p.on) {
          if (!it.twin) { g.setAttribute("tabindex", "0"); g.setAttribute("role", "link"); g.setAttribute("aria-label", `${it.p.name} point`); }
          g.addEventListener("click", () => { if (!moved) location.hash = `#/${m.id}/${it.p.key}`; });
          g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); location.hash = `#/${m.id}/${it.p.key}`; } });
        }
      }
    }
    // drag to rotate
    let drag = null, moved = false;
    svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch }; moved = false; });
    window.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      yaw = drag.yaw - dx * 0.008; pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + dy * 0.008));
      if (moved) render();
    });
    window.addEventListener("pointerup", () => { drag = null; setTimeout(() => { moved = false; }, 0); });
    render();
  }

  function drawHex(host, m) {
    // reciprocal basis for a1 = (1,0), a2 = (-1/2, √3/2), in units of 2π/a
    const b1 = [1, 1 / Math.sqrt(3)], b2 = [0, 2 / Math.sqrt(3)];
    const toC = (f) => [f[0] * b1[0] + f[1] * b2[0], f[0] * b1[1] + f[1] * b2[1]];
    const W = 620, H = 520, S = 300, cx = W / 2, cy = H / 2;
    const P = (c) => [cx + S * c[0], cy - S * c[1]];
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "flat", role: "group", "aria-label": `Brillouin zone of ${m.formula}` }, host);
    const K = toC(m.kpoints.K.draw), M = toC(m.kpoints.M.draw);
    const rotz = (c, a) => [c[0] * Math.cos(a) - c[1] * Math.sin(a), c[0] * Math.sin(a) + c[1] * Math.cos(a)];
    const corners = [0, 1, 2, 3, 4, 5].map((i) => rotz(K, (i * Math.PI) / 3));
    el("polygon", { points: corners.map((c) => P(c).join(",")).join(" "), class: "edge" }, svg);
    // axes
    [["k_x", [0.85, 0]], ["k_y", [0, 0.78]]].forEach(([lab, v]) => {
      const p = P(v), q = P(v.map((c) => c * 0.88));
      el("line", { x1: q[0], y1: q[1], x2: p[0], y2: p[1], class: "axis" }, svg);
      const t = el("text", { x: p[0] + 4, y: p[1] - 4, class: "axis-label" }, svg);
      t.innerHTML = `${lab[0]}<tspan baseline-shift="sub" font-size="10">${lab[2]}</tspan>`;
    });
    // Γ-K-M-Γ path
    const path = [[0, 0], K, M, [0, 0]].map((c) => P(c).join(",")).join(" ");
    el("polyline", { points: path, class: "path", fill: "none" }, svg);
    const pts = [];
    pts.push({ key: "GM", name: "Γ", c: [0, 0], twin: false });
    corners.forEach((c, i) => pts.push({ key: "K", name: i % 2 ? "K′" : "K", c, twin: i !== 0 }));
    [0, 1, 2, 3, 4, 5].forEach((i) => pts.push({ key: "M", name: "M", c: rotz(M, (i * Math.PI) / 3), twin: i !== 0 }));
    for (const p of pts) {
      const [x, y] = P(p.c);
      const g = el("g", { class: `kpt${p.twin ? " twin" : ""}`, transform: `translate(${x},${y})` }, svg);
      el("circle", { class: "hit", r: 15 }, g);
      el("circle", { class: "dot", r: p.twin ? 5.5 : 7.5 }, g);
      if (!p.twin || p.name === "K′") {
        const t = el("text", { x: 11, y: -10 }, g); t.textContent = p.name;
        if (p.twin) t.setAttribute("style", "font-size:15px;opacity:.75");
      }
      const title = el("title", {}, g);
      title.textContent = p.name === "K′" ? "K′ = −K: related to K by the twofold rotation, so it has the same labels" : `${p.name}: open its character table`;
      if (!p.twin) { g.setAttribute("tabindex", "0"); g.setAttribute("role", "link"); g.setAttribute("aria-label", `${p.name} point`); }
      g.addEventListener("click", () => { location.hash = `#/${m.id}/${p.key}`; });
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); location.hash = `#/${m.id}/${p.key}`; } });
    }
  }

  function drawSquare(host, m) {
    const W = 620, H = 520, S = 400, cx = W / 2, cy = H / 2;
    const P = (c) => [cx + S * c[0], cy - S * c[1]];
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "flat", role: "group", "aria-label": "Brillouin zone of the square lattice" }, host);
    const h = 0.5;
    el("polygon", { points: [[h, h], [-h, h], [-h, -h], [h, -h]].map((c) => P(c).join(",")).join(" "), class: "edge" }, svg);
    [["k_x", [0.6, 0]], ["k_y", [0, 0.6]]].forEach(([lab, v]) => {
      const p = P(v), q = P(v.map((c) => c * 0.88));
      el("line", { x1: q[0], y1: q[1], x2: p[0], y2: p[1], class: "axis" }, svg);
      const t = el("text", { x: p[0] + 4, y: p[1] - 4, class: "axis-label" }, svg);
      t.innerHTML = `${lab[0]}<tspan baseline-shift="sub" font-size="10">${lab[2]}</tspan>`;
    });
    el("polyline", { points: [[0, 0], [0, h], [h, h], [0, 0]].map((c) => P(c).join(",")).join(" "), class: "path", fill: "none" }, svg);
    const pts = [{ key: "GM", name: "Γ", c: [0, 0], twin: false }];
    [[0, h], [h, 0], [0, -h], [-h, 0]].forEach((c, i) => pts.push({ key: "X", name: "X", c, twin: i !== 0 }));
    [[h, h], [-h, h], [-h, -h], [h, -h]].forEach((c, i) => pts.push({ key: "M", name: "M", c, twin: i !== 0 }));
    for (const p of pts) {
      const [x, y] = P(p.c);
      const g = el("g", { class: `kpt${p.twin ? " twin" : ""}`, transform: `translate(${x},${y})` }, svg);
      el("circle", { class: "hit", r: 15 }, g);
      el("circle", { class: "dot", r: p.twin ? 5.5 : 7.5 }, g);
      if (!p.twin) { const t = el("text", { x: 11, y: -10 }, g); t.textContent = p.name; }
      const title = el("title", {}, g); title.textContent = `${p.name}: open its character table`;
      if (!p.twin) { g.setAttribute("tabindex", "0"); g.setAttribute("role", "link"); g.setAttribute("aria-label", `${p.name} point`); }
      g.addEventListener("click", () => { location.hash = `#/${m.id}/${p.key}`; });
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); location.hash = `#/${m.id}/${p.key}`; } });
    }
  }

  // ------------------------------------------------------------ step 3: character table
  function viewPoint(m, key) {
    const kp = m.kpoints[key];
    setCrumbs([HOME, { html: "Band Label Explorer", href: "#/labels" }, { html: `2 · ${esc(m.formula)} · ${esc(m.id)}`, href: `#/${m.id}` }, { html: `3 · ${kp.name}`, href: `#/${m.id}/${key}` }]);
    document.title = `${m.formula} at ${kp.name} · Band Label Explorer`;
    const hasBsw = kp.irreps.some((r) => r.bsw);
    const hasMul = kp.irreps.some((r) => r.mulliken);
    const kTxt = kp.k.map((v) => fracTxt(v)).join(", ");
    const nCls = kp.classes.length;
    const head = `
      <tr class="grp-row">
        <th colspan="3" class="stick s0" style="text-align:left">Labels</th><th class="sepL" colspan="2"></th>
        <th class="sepL" colspan="${nCls}">Characters χ of each class (representative {R|v} below)</th>
        <th class="sepL"></th>
      </tr>
      <tr>
        <th class="stick s0" title="Bouckaert, Smoluchowski & Wigner (1936)">BSW</th>
        <th class="stick s1" title="Mulliken (chemistry) name of the point-group irrep">Mulliken</th>
        <th class="stick s2" title="Bilbao Crystallographic Server; numbers follow Koster's tables">Bilbao / Koster</th>
        <th class="sepL" title="Dimension: how many bands are forced together">dim</th>
        <th style="text-align:left" title="From Bilbao's elementary band representations">Built from atomic orbitals</th>
        ${kp.classes.map((c, i) => `<th class="cls${i === 0 ? " sepL" : ""}" title="${c.size} operation${c.size > 1 ? "s" : ""}; representative ${seitz(c.rep).replace(/<[^>]+>/g, "")}"><span class="n">${schLabel(c)}</span><span class="seitz">${seitz(c.rep)}</span></th>`).join("")}
        <th class="sepL" style="text-align:left">Point-group basis functions</th>
      </tr>`;
    const body = kp.irreps.map((r) => `
      <tr>
        ${r.bsw ? `<td class="stick s0 lab bsw">${bswLabel(r.bsw)}</td>` : `<td class="stick s0 na">—</td>`}
        ${r.mulliken ? `<td class="stick s1 lab mul">${mullikenLabel(r.mulliken)}</td>` : `<td class="stick s1 na">—</td>`}
        <td class="stick s2 lab bil">${bilbaoLabel(r.bilbao)}</td>
        <td class="dimc sepL">${r.dim}</td>
        <td class="orb">${r.orbitals.length ? r.orbitals.join("<br>") : "—"}</td>
        ${r.chars.map((v, i) => `<td class="ch${v === 0 ? " zero" : ""}${i === 0 ? " sepL" : ""}">${num(v)}</td>`).join("")}
        <td class="basis sepL">${r.basis.length ? r.basis.map((b, i) => (i ? `<span class="alt">${PRIME(b)}</span>` : PRIME(b))).join("; ") : `<span class="mute">${m.kpoints[key] && !hasMul ? "none: these irreps have no point-group analogue" : "higher order"}</span>`}</td>
      </tr>`).join("");
    const others = Object.entries(m.kpoints).filter(([k]) => k !== key);
    app.innerHTML = `
      <div class="kp-head">
        <div>
          <h3>4 · Labels at one point</h3>
          <h1>${esc(m.formula)} at <span class="grp">${kp.name}</span></h1>
          <div class="kp-meta">k = (${kTxt}) in units of the conventional reciprocal axes · ${kp.order} operations in the little co-group · ${m.sg_html} (No. ${m.sg})</div>
        </div>
        <div class="pointbar">
          <a class="btn ghost" href="#/${m.id}">← Back to the zone</a>
          ${others.map(([k, p]) => `<a class="pointbtn" href="#/${m.id}/${k}">${p.name}</a>`).join("")}
        </div>
      </div>
      <div class="notes">${kp.notes.map((n, i) => `<p class="note${i === 0 ? " key" : ""}">${n}</p>`).join("")}</div>
      <div class="legend">
        <span><b class="bsw">BSW</b> 1936 names${hasBsw ? "" : " (none here)"}</span>
        <span><b class="mul">Mulliken</b> point-group names${hasMul ? "" : " (none here)"}</span>
        <span><b class="bil">Bilbao / Koster</b> names, the ones in modern codes</span>
        <span>Click a row to mark it.</span>
      </div>
      <div class="tablewrap" id="tw"><table class="ct"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      <details>
        <summary>How to read this table</summary>
        <div class="body">
          <p>Each row is one irreducible representation (irrep) of the little group at ${kp.name}: one way a Bloch state there can transform. Every band at ${kp.name} carries exactly one of these labels, and the <b>dim</b> column says how many bands that label forces to share one energy.</p>
          <p>The three label columns are three names for the same row. BSW (1936) is the classic solid-state notation; Mulliken is the chemistry notation for the matching point-group irrep; Bilbao (numbered as in Koster's tables) is what Bilbao, IrRep and most modern codes print.</p>
          <p>Each character column is a class of symmetry operations. The header gives its size and type, and one representative in Seitz notation {R|v}: rotation R, then translation v as a fraction of the cell. A character is the trace of the matrix that the operation applies to the states of that row.</p>
          <p>The basis-function column is computed, not copied: the page tested candidate functions and kept the lowest-order ones whose characters match the row. The “built from” column comes from Bilbao's elementary band representations: which of the atoms' s and p orbitals produce a state with this label at this point. A label with “—” can still appear, from d orbitals or from orbitals on other sites.</p>
        </div>
      </details>
      <div class="later">
        <h3>Coming later</h3>
        <p class="msg">Compatibility relations: follow each label along the lines out of ${kp.name} (Δ, Λ, Σ …) and see which bands may cross. Spin–orbit (double-group) labels.</p>
      </div>`;
    const tw = document.getElementById("tw");
    if (tw.scrollWidth > tw.clientWidth + 2) tw.insertAdjacentHTML("afterend", '<p class="scrollhint">Scroll the table sideways for the rest of the characters and the basis functions →</p>');
    app.querySelectorAll(".ct tbody tr").forEach((tr) => tr.addEventListener("click", () => tr.classList.toggle("pick")));
  }

  route();
})();
