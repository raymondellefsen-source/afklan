// Bordoppsett og turneringer (admin), og visning av publiserte turneringer.
(() => {
const { celle, api, S, $, esc, toast, ask, copy, parseAgenda, phase, at, lastScript, kort, oslo } = window.AFK;
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = o => JSON.parse(JSON.stringify(o));
const r1 = n => Math.round(n * 10) / 10;

/* =================== HENTING OG LAGRING =================== */
/** Fanen kan ikke brukes før dataene er hentet. Feiler det, kommer «Prøv igjen», så ingen lagrer en tom liste over det som ligger i arket. */
async function hentFane(id, hent) {
  const fane = $(id), nr = fane.dataset.nr = String(+(fane.dataset.nr || 0) + 1), las = pa => { for (const c of fane.children) if (!c.matches(".hent-feil")) c.inert = pa; };
  fane.querySelector(".hent-feil")?.remove(); las(true);
  try { await hent(); if (fane.dataset.nr === nr) las(false); }
  catch (e) {
    if (fane.dataset.nr !== nr) return;
    fane.insertAdjacentHTML("afterbegin", '<div class="note warn hent-feil" role="alert"><p>' + esc(e.message) + ' Du kan ikke endre noe her før det er hentet.</p><button type="button" class="sm">Prøv igjen</button></div>');
    fane.querySelector(".hent-feil button").addEventListener("click", () => hentFane(id, hent));
  }
}
/* ---------- Når to admins endrer det samme ----------
   Serveren sier fra når noen andre har lagret etter at vi hentet (rev). Da slås endringene sammen: det bare den ene har rørt, tas fra den.
   Har begge endret det samme, vinner vår. for_ er det begge gikk ut fra. */
const lik = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const erObj = x => !!x && typeof x === "object" && !Array.isArray(x), medId = l => Array.isArray(l) && l.every(x => erObj(x) && x.id);
function slaSammen(for_, vi, de) {
  if (lik(vi, for_) || lik(vi, de)) return de;
  if (lik(de, for_)) return vi;
  if (medId(vi) && medId(de)) {
    const f = medId(for_) ? for_ : [], finn = (l, id) => l.find(x => x.id === id), ut = [];
    for (const d of de) {
      const v = finn(vi, d.id), g = finn(f, d.id);
      if (v) ut.push(slaSammen(g, v, d)); else if (!g) ut.push(d); // finnes den i for_, har vi slettet den
    }
    for (const v of vi) if (!finn(de, v.id)) { const g = finn(f, v.id); if (!g || !lik(v, g)) ut.push(v); }
    return ut;
  }
  if (erObj(vi) && erObj(de) && vi.id === de.id) {
    const ut = {}, f = erObj(for_) && for_.id === vi.id ? for_ : {};
    for (const k of new Set([...Object.keys(de), ...Object.keys(vi)])) { const x = slaSammen(f[k], vi[k], de[k]); if (x !== undefined) ut[k] = x; }
    return ut;
  }
  return vi;
}
/** Sender en hel nøkkel. Har noen andre lagret imens, får flett() det de lagret, og sendingen gjøres på nytt med det flett() satte sammen. */
async function sendData(key, lager, verdi, flett) {
  for (let i = 0; i < 5; i++) {
    const v = clone(verdi()), j = await api("dataSet", { kode: S.kode, key, verdi: v, ...(lager.rev ? { rev: lager.rev } : {}) });
    lager.rev = j.rev;
    if (!j.konflikt) { if (v?.trekning) delete v.trekning.ny; lager.for_ = v; return; }
    flett(lager.for_, j.verdi); lager.for_ = clone(j.verdi);
  }
  throw new Error("Noen andre lagrer samtidig. Prøv igjen.");
}

/** Lagrer én nøkkel, én gang om gangen. ferdig() venter til alt er lagret, så en fane aldri henter en eldre utgave enn den som vises.
    Går det ikke, står det i fanen til det er lagret, og det prøves på nytt av seg selv. */
function lagrer(key, fane, verdi, flett, etter) {
  let t = null, nr = 0, lagret = 0, feil = 0, ko = Promise.resolve();
  const lager = { rev: "", for_: null }, boks = document.createElement("div");
  boks.className = "unsaved hide"; boks.setAttribute("role", "status");
  boks.innerHTML = '<span>Ikke lagret ennå. Prøver igjen av seg selv.</span><button type="button" class="sm red">Prøv nå</button>';
  boks.querySelector("button").addEventListener("click", () => send(true));
  $(fane).append(boks);
  const send = quiet => {
    clearTimeout(t);
    return ko = ko.then(async () => {
      if (lagret === nr) return;
      let n = nr;
      try {
        await sendData(key, lager, () => { n = nr; return verdi(); }, flett);
        if (n > lagret) lagret = n; feil = 0; boks.classList.add("hide"); etter(quiet);
      } catch (e) {
        if (!S.kode || lagret === nr) return;
        boks.classList.remove("hide"); if (!feil++ && !boks.offsetParent) toast(e.message); // er en annen fane åpen, synes ikke boksen
        boks.firstChild.textContent = "Ikke lagret ennå: " + e.message;
        clearTimeout(t); if (!/kode|for mye data|forsøk/i.test(e.message)) t = setTimeout(() => send(quiet), Math.min(60, 5 * feil) * 1000);
      }
    });
  };
  return {
    save(now, quiet) { nr++; clearTimeout(t); if (now) return send(quiet); t = setTimeout(() => send(quiet), 700); },
    async ferdig() { await (nr === lagret ? ko : send(true)); if (nr !== lagret) throw new Error("Det du endret sist, er ikke lagret ennå."); },
    hentet(j) { lager.rev = j.rev; lager.for_ = clone(j.verdi ?? null); },
    glem() { clearTimeout(t); lagret = nr; feil = 0; boks.classList.add("hide"); },
    ulagret: () => nr !== lagret,
    nr: () => nr
  };
}

/* =================== BORDOPPSETT =================== */
const TYPES = {
  bord:  { navn: "Bord", w: 1.8, h: 0.9 },
  stol:  { navn: "Stol", w: 0.6, h: 0.6 },
  sopp:  { navn: "Søppelkasse", w: 1, h: 1 },
  pant:  { navn: "Pant", w: 0.8, h: 0.8 },
  tv:    { navn: "TV", w: 2, h: 0.35 },
  sofa:  { navn: "Sofa", w: 1.9, h: 0.6 },
  strom: { navn: "Strøm", w: 0.6, h: 0.6 },
  tekst: { navn: "Tekst", w: 3, h: 0.8 },
  boks:  { navn: "Egen boks", w: 1.4, h: 1.4 }
};
// Ikoner i en rute på 24 × 24: søppelbøtte, panteflaske og lyn
const IKON = {
  sopp: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M5.5 6l1 14a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1l1-14M10 11v5.5M14 11v5.5"/>',
  pant: '<path d="M10 2h4v4.5c0 1.8 3 2.7 3 5.5V20a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8c0-2.8 3-3.7 3-5.5zM7 13h10M7 18h10"/>',
  strom: '<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>'
};
// Standardoppsett for opprigg (fra den gamle planleggingssiden). 52 enheter = 1,8 m.
const K = 1.8 / 52, m = v => Math.round(v * K * 100) / 100;
const STD = {
  salen: { navn: "Salen", w: 885, h: 576,
    fixed: [["Scene", 267, 0, 350, 40], ["Miksebord", 435, 520, 290, 56]],
    items: () => [
      ...[110,162,214,266,318,370].map(y => ["bord", 175, y, 26, 52]),
      ...[201,253,305].flatMap(x => [["bord", x, 110], ["bord", x, 251], ["bord", x, 396]]),
      ...[110,162,214,266,318,370].map(y => ["bord", 717, y, 26, 52]),
      ...[561,613,665].flatMap(x => [["bord", x, 110], ["bord", x, 251], ["bord", x, 396]]),
      ...[[444,164],[444,194],[444,307],[444,337]].map(([x, y]) => ["sopp", x, y, 30, 30])
    ] },
  foajeen: { navn: "Foajéen", w: 900, h: 300,
    fixed: [["Kafé", 0, 64, 72, 136], ["Salen", 623, 0, 185, 18], ["Inngang", 663, 282, 144, 18]],
    items: () => [
      ...[67,132].flatMap(y => [141,193,245,297,349,401].map(x => ["bord", x, y])),
      ...[56,108,160].map(y => ["bord", 541, y, 26, 52]),
      ["tekst", 573, 122, 82, 24, "Buffébord"]
    ] },
  gymsalen: { navn: "Gymsalen", w: 472, h: 310,
    fixed: [["Garderober", 115, 0, 90, 20], ["Inngang/utgang", 347, 0, 110, 20], ["Dør", 423, 290, 44, 20]],
    items: () => {
      const h = (x, y) => ["bord", x, y], v = (x, y) => ["bord", x, y, 26, 52];
      return [h(80,55),h(158,55),h(210,55),h(288,55),h(340,55),v(54,81),v(132,81),v(262,81),v(392,81),h(275,133),h(355,133),
        v(55,190),v(133,190),v(263,190),v(392,190),h(81,242),h(159,242),h(211,242),h(289,242),h(341,242),["tekst", 292, 94, 96, 24, "Mentor-Hub"]];
    } }
};
const stdFixed = k => STD[k].fixed.map(([label, x, y, w, h]) => ({ label, x: m(x), y: m(y), w: m(w), h: m(h) }));
// Faste ID-er, så to admins som begge starter fra standardoppsettet, flytter på de samme bordene
const stdItems = k => STD[k].items().map(([t, x, y, w = 52, h = 26, label = ""], i) => ({ id: k + "-" + i, t, x: m(x), y: m(y), w: m(w), h: m(h), r: 0, label }));
const stdRoom = k => ({ id: "std-" + k, std: k, navn: STD[k].navn, w: m(STD[k].w), h: m(STD[k].h), fixed: stdFixed(k), items: stdItems(k) });
const DEFAULT = () => ({ rooms: Object.keys(STD).map(stdRoom) });
const B = { data: null, room: 0, sel: null, undo: [], redo: [], dirty: false, lagrer: false, zoom: 1, loaded: false };
const room = () => B.data.rooms[B.room];
const bordLager = { rev: "", for_: null };
// Tall og ID-er settes rett inn i tegningen, så det som kommer fra arket, må være akkurat det
function rensBord(d) {
  const tall = (v, std) => Number.isFinite(+v) ? +v : std, id = v => /^[\w-]{1,40}$/.test(v) ? v : uid();
  const flate = f => ({ ...f, x: tall(f.x, 0), y: tall(f.y, 0), w: tall(f.w, 1), h: tall(f.h, 1) });
  return { ...d, rooms: d.rooms.map(r => ({ ...r, id: id(r.id), w: tall(r.w, 10), h: tall(r.h, 8), ...(r.std && STD[r.std] ? { fixed: stdFixed(r.std) } : r.fixed ? { fixed: r.fixed.map(flate) } : {}),
    items: (r.items || []).map(i => ({ ...flate(i), id: id(i.id), t: Object.hasOwn(TYPES, i.t) ? i.t : "boks", r: tall(i.r, 0) })) })) };
}

/* Angre og gjør om. Hvert steg husker alle rommene og hvilket rom som var åpent.
   slag: like endringer rett etter hverandre (skriving, piltaster) blir ett steg. */
let sisteSlag = "", sistTid = 0;
const bordSteg = () => ({ data: clone(B.data), rom: room().id });
function snapshot(slag = "") {
  const samme = slag && slag === sisteSlag && Date.now() - sistTid < 800;
  sisteSlag = slag; sistTid = Date.now();
  if (samme) return;
  B.undo.push(bordSteg()); if (B.undo.length > 100) B.undo.shift();
  B.redo = [];
}
function hopp(fra, til) {
  if (document.activeElement?.closest?.("#b-sel,#b-rommet")) document.activeElement.blur(); // et åpent felt kan ha en endring som ikke er tatt med ennå
  if (!B[fra].length) return;
  const s = B[fra].pop(); B[til].push(bordSteg());
  B.data = s.data; B.room = Math.max(0, s.data.rooms.findIndex(r => r.id === s.rom)); sisteSlag = ""; drag = null;
  if (!selItem()) B.sel = null;
  dirty(); renderBord();
}
const glemSteg = () => { B.undo = []; B.redo = []; sisteSlag = ""; };
/** Viser om noe er ulagret. Angrer du deg tilbake til det som er lagret, er det ingenting å lagre. */
function dirty() { B.dirty = B.lagrer || !lik(B.data, bordLager.for_); $("b-unsaved").classList.toggle("hide", !B.dirty); if (!B.lagrer) $("bo-msg").textContent = "Ikke lagret ennå"; }

async function loadBord() {
  const nr = B.hent = (B.hent || 0) + 1, j = await api("dataGet", { kode: S.kode, key: "bordoppsett" });
  if (nr !== B.hent) return; // fanen ble åpnet en gang til imens
  const ny = rensBord(j.verdi && j.verdi.rooms?.length ? j.verdi : DEFAULT()); bordLager.rev = j.rev;
  if (B.loaded && lik(ny, B.data)) { bordLager.for_ = clone(ny); return renderBord(); } // ingen andre har endret noe: behold «Angre»
  const id = B.data && room()?.id;
  B.data = ny; bordLager.for_ = clone(ny);
  B.loaded = true; B.room = Math.max(0, ny.rooms.findIndex(r => r.id === id)); B.sel = null; glemSteg(); dirty();
  $("b-palette").innerHTML = Object.entries(TYPES).map(([k, t]) => '<button class="sm" data-add="' + k + '">' + (IKON[k] ? '<svg class="strek" viewBox="0 0 24 24" aria-hidden="true">' + IKON[k] + "</svg>" : "+ ") + t.navn + "</button>").join("");
  renderBord();
}

function renderBord() {
  if (!B.data) return;
  const R = room();
  $("b-rooms").innerHTML = B.data.rooms.map((r, i) => '<button class="sm' + (i === B.room ? " on" : "") + '" data-room="' + i + '">' + esc(r.navn) + "</button>").join("") + '<button class="sm" data-room="ny">+ Nytt rom</button>';
  $("b-undo").disabled = !B.undo.length; $("b-redo").disabled = !B.redo.length;
  $("b-reset").classList.toggle("hide", !R.std); $("b-rdel").classList.toggle("hide", B.data.rooms.length < 2);
  $("b-rname").value = R.navn; $("b-rw").value = R.w; $("b-rh").value = R.h;
  const svg = $("b-svg");
  svg.setAttribute("viewBox", "0 0 " + R.w + " " + R.h); sizeSvg();
  let g = '<rect class="b-floor" x="0" y="0" width="' + R.w + '" height="' + R.h + '"/>';
  for (let x = 1; x < R.w; x++) g += '<line class="b-grid" x1="' + x + '" y1="0" x2="' + x + '" y2="' + R.h + '"/>';
  for (let y = 1; y < R.h; y++) g += '<line class="b-grid" x1="0" y1="' + y + '" x2="' + R.w + '" y2="' + y + '"/>';
  for (const f of R.fixed || []) g += '<g class="b-fast" transform="translate(' + f.x + " " + f.y + ')"><rect width="' + f.w + '" height="' + f.h + '"/><text x="' + f.w / 2 + '" y="' + f.h / 2 + '" font-size="' + Math.min(0.5, Math.max(0.2, Math.min(f.w, f.h) * 0.45)) + '"' + (f.h > f.w * 1.6 ? ' transform="rotate(-90 ' + f.w / 2 + " " + f.h / 2 + ')"' : "") + ">" + esc(f.label) + "</text></g>";
  const nr = {};
  for (const it of R.items) {
    const t = TYPES[it.t] || TYPES.boks; nr[it.t] = (nr[it.t] || 0) + 1;
    const [w, h] = mal(it), ikon = IKON[it.t], s = Math.min(w, h) * 0.72;
    const txt = it.label || (it.t === "bord" ? t.navn + " " + nr[it.t] : ["boks", "stol"].includes(it.t) ? "" : t.navn);
    const fs = Math.min(0.32, Math.max(0.14, Math.min(w, h) * 0.38));
    g += '<g class="b-it b-' + it.t + (B.sel === it.id ? " sel" : "") + '" data-id="' + it.id + '" transform="translate(' + it.x + " " + it.y + ')">' +
      '<rect width="' + w + '" height="' + h + '" rx="0.06"/>' +
      (ikon ? '<g class="b-ikon" transform="translate(' + (w - s) / 2 + " " + (h - s) / 2 + ") scale(" + s / 24 + ')">' + ikon + "</g>" + (it.label ? '<text x="' + w / 2 + '" y="' + (h + 0.22) + '" font-size=".3">' + esc(it.label) + "</text>" : "") :
      txt ? '<text x="' + w / 2 + '" y="' + h / 2 + '" font-size="' + fs + '"' + (h > w * 1.6 ? ' transform="rotate(-90 ' + w / 2 + " " + h / 2 + ')"' : "") + ">" + esc(txt) + "</text>" : "") + "</g>";
  }
  svg.innerHTML = g + (selItem() ? '<g class="b-hank"><circle r="16"/><circle r="10"/><path d="M-4-1v-3h3M4 1v3H1M-4-4l8 8"/></g>' : ""); visHank();
  const c = {}; R.items.forEach(i => c[i.t] = (c[i.t] || 0) + 1);
  $("b-sum").textContent = R.w + " × " + R.h + " m · " + (Object.keys(TYPES).filter(k => c[k]).map(k => c[k] + " " + TYPES[k].navn.toLowerCase()).join(" · ") || "Tomt rom");
  const s = R.items.find(i => i.id === B.sel);
  $("b-sel").classList.toggle("hide", !s);
  if (s && document.activeElement?.closest?.("#b-sel") == null) { $("b-label").value = s.label || ""; [$("b-w").value, $("b-h").value] = mal(s); }
  $("b-names").innerHTML = (S.adm?.deltakere || []).map(p => '<option value="' + esc(p.navn) + '">').join("");
}

/** Bredde og dybde slik objektet ligger på tegningen, også når det er rotert */
const mal = it => it.r % 180 ? [it.h, it.w] : [it.w, it.h];
function settMal(it, w, h) {
  const grense = v => Math.max(0.2, Math.min(20, r1(v)));
  w = grense(w); h = grense(h); [it.w, it.h] = it.r % 180 ? [h, w] : [w, h];
}
const pxPerM = () => ($("b-stage").clientWidth - 6) / room().w * B.zoom; // rommet fyller bredden
function sizeSvg() {
  const R = room(), svg = $("b-svg"), px = pxPerM();
  svg.style.width = R.w * px + "px"; svg.style.height = R.h * px + "px"; visHank();
}
/** Håndtaket for størrelse står like utenfor hjørnet, og er like stort uansett zoom */
function visHank() {
  const g = $("b-svg").querySelector(".b-hank"), it = selItem(); if (!g || !it) return;
  const R = room(), px = pxPerM(), [w, h] = mal(it);
  g.setAttribute("transform", "translate(" + Math.min(R.w - 11 / px, it.x + w + 14 / px) + " " + Math.min(R.h - 11 / px, it.y + h + 14 / px) + ") scale(" + 1 / px + ")");
}
/** Zoomer slik at punktet under (cx, cy) på skjermen blir liggende der */
const iTegning = (cx, cy) => { const r = $("b-svg").getBoundingClientRect(); return [(cx - r.left) / r.width, (cy - r.top) / r.height]; };
function zoomTil(z, cx, cy, [fx, fy] = iTegning(cx, cy)) {
  B.zoom = Math.max(1, Math.min(8, z)); sizeSvg();
  const r = $("b-svg").getBoundingClientRect();
  stage.scrollLeft += r.left + fx * r.width - cx; stage.scrollTop += r.top + fy * r.height - cy;
}
const zoomMidt = f => { const r = stage.getBoundingClientRect(); zoomTil(B.zoom * f, r.left + r.width / 2, r.top + r.height / 2); };
function addItem(t, x, y) {
  const T = TYPES[t], R = room();
  snapshot();
  const it = { id: uid(), t, x: x ?? r1(Math.max(0, R.w / 2 - T.w / 2)), y: y ?? r1(Math.max(0, R.h / 2 - T.h / 2)), w: T.w, h: T.h, r: 0, label: "" };
  R.items.push(it); B.sel = it.id; dirty(); renderBord();
}

$("b-palette").addEventListener("click", e => { const t = e.target.closest("[data-add]")?.dataset.add; if (t) addItem(t); });
$("b-rooms").addEventListener("click", e => {
  const r = e.target.dataset.room; if (r == null) return;
  if (r === "ny") { snapshot(); B.data.rooms.push({ id: uid(), navn: "Nytt rom", w: 10, h: 8, items: [] }); B.room = B.data.rooms.length - 1; dirty(); }
  else B.room = +r;
  B.sel = null; B.zoom = 1; renderBord();
});
$("b-row").addEventListener("click", () => {
  const n = Math.max(1, Math.min(60, +$("b-n").value || 1)), R = room(), T = TYPES.bord;
  snapshot();
  const maxY = R.items.reduce((m, i) => Math.max(m, i.y + (i.r % 180 ? i.w : i.h)), 0);
  let x = 0.5, y = r1(maxY ? maxY + 1.2 : 0.5);
  for (let k = 0; k < n; k++) {
    if (x + T.w > R.w - 0.2) { x = 0.5; y = r1(y + T.h + 1.2); }
    R.items.push({ id: uid(), t: "bord", x: r1(x), y: Math.min(y, r1(R.h - T.h)), w: T.w, h: T.h, r: 0, label: "" });
    x += T.w;
  }
  B.sel = null; dirty(); renderBord(); toast(n + " bord lagt til");
});
$("b-undo").addEventListener("click", () => hopp("undo", "redo"));
$("b-redo").addEventListener("click", () => hopp("redo", "undo"));
$("b-forkast").addEventListener("click", async () => {
  if (!await ask("Forkaste alt som ikke er lagret?", "Bordoppsettet blir slik det var sist det ble lagret. Du kan hente endringene tilbake med «Angre».")) return;
  snapshot(); const id = room().id; B.data = clone(bordLager.for_); B.room = Math.max(0, B.data.rooms.findIndex(r => r.id === id)); B.sel = null; dirty(); renderBord();
});
$("b-zoomin").addEventListener("click", () => zoomMidt(1.25));
$("b-zoomout").addEventListener("click", () => zoomMidt(1 / 1.25));
$("b-reset").addEventListener("click", async () => {
  const R = room();
  if (!await ask("Tilbakestille " + R.navn + "?", "Rommet får standardoppsettet for opprigg. Det du har flyttet eller lagt til forsvinner.")) return;
  snapshot(); B.data.rooms[B.room] = { ...stdRoom(R.std), id: R.id, navn: R.navn }; B.sel = null; dirty(); renderBord();
});
const selItem = () => room().items.find(i => i.id === B.sel);
$("b-rot").addEventListener("click", () => { const s = selItem(); if (!s) return; 
  const R = room(), [w, h] = mal(s), r2 = v => Math.round(v * 100) / 100; snapshot(); s.r = (s.r + 90) % 360; // om midten, og fortsatt inne i rommet
  s.x = r2(Math.max(0, Math.min(R.w - h, s.x + (w - h) / 2))); s.y = r2(Math.max(0, Math.min(R.h - w, s.y + (h - w) / 2))); dirty(); renderBord();
});
$("b-dup").addEventListener("click", () => { const s = selItem(); if (!s) return; snapshot(); const n = { ...clone(s), id: uid(), x: r1(s.x + 0.3), y: r1(s.y + 0.3), label: "" }; room().items.push(n); B.sel = n.id; dirty(); renderBord(); });
$("b-del").addEventListener("click", () => { snapshot(); room().items = room().items.filter(i => i.id !== B.sel); B.sel = null; dirty(); renderBord(); });
$("b-label").addEventListener("input", e => { const s = selItem(); if (!s) return; snapshot("navn" + s.id); s.label = e.target.value.slice(0, 40); dirty(); renderBord(); });
["w", "h"].forEach((k, i) => {
  const sett = (v, slag) => { const s = selItem(); if (!s || !(v > 0)) return; const ny = mal(s); ny[i] = v; snapshot(slag && slag + s.id); settMal(s, ...ny); dirty(); renderBord(); $("b-" + k).value = mal(s)[i]; };
  $("b-" + k).addEventListener("change", e => sett(+e.target.value));
  for (const b of $("b-" + k).parentElement.querySelectorAll("button")) b.addEventListener("click", () => { const s = selItem(); if (s) sett(mal(s)[i] + +b.dataset.d, "mal" + k); });
});
$("b-rname").addEventListener("change", e => { snapshot(); room().navn = e.target.value.trim().slice(0, 40) || "Rom"; dirty(); renderBord(); });
for (const k of ["w", "h"]) $("b-r" + k).addEventListener("change", e => { const v = +e.target.value; if (!(v >= 2)) return; snapshot(); room()[k] = Math.min(80, v); dirty(); renderBord(); });
$("b-rdel").addEventListener("click", async () => {
  if (!await ask("Slette " + room().navn + "?", "Alt som er tegnet i rommet forsvinner.")) return;
  snapshot(); B.data.rooms.splice(B.room, 1); B.room = 0; B.sel = null; dirty(); renderBord();
});
$("b-save").addEventListener("click", async () => {
  const knapper = [$("b-save"), $("b-forkast")]; knapper.forEach(k => k.disabled = true); B.lagrer = true; $("bo-msg").textContent = "Lagrer …";
  let flettet = false, feil = "";
  try {
    await sendData("bordoppsett", bordLager, () => B.data, (for_, de) => {
      const id = room().id; B.data = slaSammen(for_, B.data, rensBord(de?.rooms?.length ? de : DEFAULT())); if (!B.data.rooms.length) B.data = DEFAULT();
      B.room = Math.max(0, B.data.rooms.findIndex(r => r.id === id)); glemSteg(); flettet = true; renderBord();
    });
    toast(flettet ? "Lagret sammen med det en annen admin har endret" : "Bordoppsettet er lagret");
  }
  catch (err) { feil = err.message; }
  finally { B.lagrer = false; knapper.forEach(k => k.disabled = false); dirty(); if (feil && B.dirty) $("bo-msg").textContent = "Ikke lagret ennå: " + feil; } // er noe flyttet mens det ble lagret, er det fortsatt ulagret
});
$("b-print").addEventListener("click", () => { B.sel = null; renderBord(); document.body.classList.add("printing-bord"); window.print(); setTimeout(() => document.body.classList.remove("printing-bord"), 500); });
$("b-list").addEventListener("click", () => {
  const lines = [];
  for (const r of B.data.rooms) { const n = {}; for (const i of r.items) { n[i.t] = (n[i.t] || 0) + 1; if (i.label) lines.push(celle(r.navn) + "\t" + (TYPES[i.t]?.navn || "") + " " + n[i.t] + "\t" + celle(i.label)); } }
  copy(lines.join("\n") || "Ingen plasser har navn ennå.", "Plasseringslista er kopiert.");
});

// Dra og slipp, panorering med én finger og zoom med to fingre
let drag = null, pan = null, pinch = null;
const ptrs = new Map(), stage = $("b-stage");
const pt = e => { const svg = $("b-svg"), p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
function startPinch() {
  const [a, b] = [...ptrs.values()];
  pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: B.zoom, f: iTegning((a.x + b.x) / 2, (a.y + b.y) / 2) };
}
$("b-svg").addEventListener("pointerdown", e => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  $("b-svg").setPointerCapture(e.pointerId); e.preventDefault();
  if (ptrs.size === 2) { if (drag) { drag = null; renderBord(); } pan = null; startPinch(); return; }
  if (ptrs.size > 2) return;
  if (e.target.closest(".b-hank")) {
    const it = selItem(), p = pt(e), [w, h] = mal(it);
    drag = { it, stor: true, dx: p.x - w, dy: p.y - h, moved: false, pid: e.pointerId }; return;
  }
  const g = e.target.closest(".b-it");
  if (!g) { pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop, moved: false }; return; }
  const it = room().items.find(i => i.id === g.dataset.id); if (!it) return;
  B.sel = it.id; const p = pt(e);
  drag = { it, dx: p.x - it.x, dy: p.y - it.y, moved: false, pid: e.pointerId };
  renderBord();
});
$("b-svg").addEventListener("pointermove", e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    zoomTil(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, (a.x + b.x) / 2, (a.y + b.y) / 2, pinch.f);
    return;
  }
  if (pan) {
    if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > 6) pan.moved = true;
    stage.scrollLeft = pan.sl - (e.clientX - pan.x); stage.scrollTop = pan.st - (e.clientY - pan.y); return;
  }
  if (!drag || e.pointerId !== drag.pid) return;
  const p = pt(e), R = room(), it = drag.it, [w, h] = mal(it);
  const forst = () => { if (!drag.moved) { snapshot(); drag.moved = true; $("b-undo").disabled = false; $("b-redo").disabled = true; } };
  if (drag.stor) {
    const nw = r1(Math.max(0.2, Math.min(20, R.w - it.x, p.x - drag.dx))), nh = r1(Math.max(0.2, Math.min(20, R.h - it.y, p.y - drag.dy)));
    if (nw === w && nh === h) return;
    forst(); settMal(it, nw, nh); dirty(); renderBord(); return;
  }
  const x = r1(Math.max(0, Math.min(R.w - w, p.x - drag.dx))), y = r1(Math.max(0, Math.min(R.h - h, p.y - drag.dy)));
  if (x === it.x && y === it.y) return;
  forst();
  it.x = x; it.y = y; dirty();
  const g = $("b-svg").querySelector('[data-id="' + it.id + '"]'); if (g) g.setAttribute("transform", "translate(" + x + " " + y + ")"); visHank();
});
const end = e => {
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size < 2) pinch = null; return; }
  if (pan) { if (!pan.moved && B.sel) { B.sel = null; renderBord(); } pan = null; return; }
  if (drag) { drag = null; renderBord(); }
};
$("b-svg").addEventListener("pointerup", end); $("b-svg").addEventListener("pointercancel", end);
stage.addEventListener("wheel", e => {
  if (!e.ctrlKey) return; e.preventDefault();
  zoomTil(B.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
}, { passive: false });
addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== "z" && k !== "y") || S.tab !== "bord" || AFK_RUTE.side() !== "admin" || !B.loaded || $("t-bord").querySelector("[inert]") || !$("modal").classList.contains("hide") || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  e.preventDefault(); $(k === "y" || e.shiftKey ? "b-redo" : "b-undo").click();
});
addEventListener("keydown", e => {
  if (S.tab !== "bord" || AFK_RUTE.side() !== "admin" || !B.sel || e.ctrlKey || e.metaKey || e.altKey || !$("modal").classList.contains("hide") || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  const s = selItem(); if (!s) return;
  const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
  if (d) { e.preventDefault(); snapshot("pil" + s.id); s.x = r1(Math.max(0, s.x + d[0])); s.y = r1(Math.max(0, s.y + d[1])); dirty(); renderBord(); }
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); $("b-del").click(); }
  if (e.key.toLowerCase() === "r") $("b-rot").click();
});
addEventListener("resize", () => { if (S.tab === "bord") renderBord(); });

/* =================== TURNERING =================== */
const T = { list: null, cur: null, runde: 0 };
/* Turneringsformene. navn vises overalt, resten er forklaringen man trykker seg inn på. min og maks er antall deltakere eller lag. */
const FORMER = {
  utslag: { navn: "Utslag", valg: "Utslag (taper ryker ut)", min: 2, maks: 64, hva: "Taper du én kamp, er du ute. Den siste som står igjen, vinner.",
    slik: ["Alle settes opp to og to.", "Vinneren går videre til neste runde, og taperen er ferdig.", "Går det ikke opp, får noen gå rett til neste runde. Det kalles walkover."],
    passer: "Når det er mange med og kort tid. Ulempen er at halvparten er ferdige etter én kamp.", kamper: "8 lag gir 7 kamper." },
  dobbel: { navn: "Dobbel utslag", valg: "Dobbel utslag (ute etter to tap)", min: 3, maks: 32, hva: "Du må tape to kamper før du er ute.",
    slik: ["Alle starter i vinnertreet.", "Taper du der, flyttes du til «Andre sjanse». Taper du der også, er du ute.", "De som vinner hver sin del, møtes i finalen.", "Den som kommer fra vinnertreet, har ikke tapt ennå. Taper den finalen, spilles det en omkamp som avgjør."],
    passer: "Når alle skal få minst to kamper, og én uheldig kamp ikke skal avgjøre alt. Mye brukt i Rocket League, Counter-Strike og Super Smash Bros.", kamper: "8 lag gir 14 eller 15 kamper." },
  gruppe: { navn: "Gruppespill", valg: "Gruppespill (alle mot alle)", min: 2, maks: 16, hva: "Alle møter alle én gang, og den med flest poeng vinner.",
    slik: ["Seier gir 3 poeng, uavgjort gir 1 og tap gir 0.", "Tabellen viser hvem som leder.", "Ingen ryker ut, så alle spiller like mange kamper."],
    passer: "Når dere er få, helst 3 til 6 lag, og alle skal få spille mye.", kamper: "4 lag gir 6 kamper, men 8 lag gir 28." },
  sluttspill: { navn: "Grupper og sluttspill", valg: "Grupper og sluttspill (som i fotball-VM)", min: 6, maks: 48, hva: "Først små grupper der alle møter alle, så utslag for de beste.",
    slik: ["Deltakerne fordeles på 2, 4 eller 8 grupper, etter hvor mange som er med.", "Seier gir 3 poeng, uavgjort gir 1 og tap gir 0.", "De to beste i hver gruppe går videre. Står to likt, teller kampen mellom dem.", "I sluttspillet er du ute når du taper."],
    passer: "Når alle skal få flere kamper, og dere vil ha en skikkelig finale. Fint for hovedturneringen.", kamper: "8 lag gir 15 kamper." },
  poeng: { navn: "Poeng per runde", valg: "Poeng per runde (alle spiller samtidig)", min: 2, maks: 64, hva: "Alle spiller samtidig i flere runder. Den med flest poeng til sammen, vinner.",
    slik: ["Dere avtaler på forhånd hvor mange runder det blir, og hva som gir poeng.", "Etter hver runde legges poengene inn, og tabellen viser hvem som leder.", "Mangler dere et poengsystem, kan dere bruke 10, 8, 6, 5, 4, 3, 2 og 1 poeng fra første til åttende plass."],
    passer: "Spill der alle kan være med på én gang, som Fortnite, TrackMania og Mario Kart.", kamper: "Dere velger selv, og 3 til 5 runder er vanlig." }
};
const form = t => FORMER[t.type] || FORMER.gruppe;
/* Minibildene i forklaringene. Alt er tegnet her i 320 x ca. 150, med farger fra style.css (.form-bilde). Grønn går videre, og dempet er ute. */
const tegn = (() => {
  const boks = (x, y, b, navn, k = "", h = 24) => '<g class="' + k + '">' + (k === "gron" ? '<rect class="bunn" x="' + x + '" y="' + y + '" width="' + b + '" height="' + h + '" rx="6"/>' : "") + '<rect x="' + x + '" y="' + y + '" width="' + b + '" height="' + h + '" rx="6"/><text x="' + (x + b / 2) + '" y="' + (y + h / 2 + 4.5) + '" text-anchor="middle">' + navn + "</text></g>";
  const txt = (x, y, t, k = "", anker = "middle") => '<text x="' + x + '" y="' + y + '" text-anchor="' + anker + '" class="liten ' + k + '">' + t + "</text>";
  const strek = (d, k = "") => '<path d="' + d + '" class="' + k + '"/>';
  // Fra to kamper og inn til den neste
  const inn = (x, y1, y2, til, x2) => strek("M" + x + " " + y1 + "H" + (x + x2) / 2 + "V" + y2 + "H" + x + "M" + (x + x2) / 2 + " " + til + "H" + x2);
  const bilde = (h, tekst, innhold) => '<svg class="form-bilde" viewBox="0 0 320 ' + h + '" role="img" aria-label="' + tekst + '">' + innhold + "</svg>";
  return {
    utslag: bilde(142, "Fire lag spiller to semifinaler, og de to vinnerne møtes i finalen.",
      txt(42, 12, "Semifinaler") + txt(160, 12, "Finale") + txt(278, 12, "Vinner") +
      inn(78, 48, 116, 82, 124) + strek("M196 82H242") +
      boks(6, 22, 72, "Lag A", "gron") + boks(6, 50, 72, "Lag B", "ute") + boks(6, 90, 72, "Lag C", "ute") + boks(6, 118, 72, "Lag D", "gron") +
      boks(124, 56, 72, "Lag A", "ute") + boks(124, 84, 72, "Lag D", "gron") + boks(242, 68, 72, "Lag D", "vant", 28)),
    dobbel: bilde(176, "Taper du i vinnertreet, går du til Andre sjanse. Taper du der også, er du ute. Vinnerne av de to delene møtes i finalen.",
      strek("M118 32H256V54M251 48l5 7 5-7", "gron") + txt(176, 24, "best her") +
      strek("M62 50V100M57 94l5 7 5-7", "rod") + txt(70, 79, "1. tap", "", "start") +
      strek("M118 120H256V90M251 96l5-7 5 7", "gron") + txt(176, 112, "best her") +
      strek("M62 138V164H200M194 159l7 5-7 5", "rod") + txt(70, 156, "2. tap", "", "start") +
      boks(6, 14, 112, "Vinnertreet", "", 36) + boks(6, 102, 112, "Andre sjanse", "", 36) + boks(206, 56, 100, "Finale", "vant", 32) + txt(208, 168, "Ute", "", "start")),
    gruppe: bilde(140, "Fire lag der alle møter alle én gang, og en tabell med poengene.",
      strek("M34 30H126V110H34ZM34 30L126 110M126 30L34 110") +
      ["A", "B", "C", "D"].map((n, i) => boks([14, 106, 106, 14][i], [16, 16, 96, 96][i], 40, n, i ? "" : "gron", 28)).join("") +
      txt(194, 12, "Lag", "", "start") + txt(300, 12, "Poeng", "", "end") +
      [["A", 9], ["B", 6], ["C", 3], ["D", 0]].map(([n, p], i) => '<g class="' + (i ? "" : "gron") + '"><rect x="184" y="' + (20 + i * 29) + '" width="128" height="25" rx="6"/><text x="196" y="' + (37 + i * 29) + '">Lag ' + n + '</text><text x="300" y="' + (37 + i * 29) + '" text-anchor="end">' + p + "</text></g>").join("")),
    sluttspill: bilde(214, "De to beste i gruppe A og gruppe B går videre til semifinaler og finale.",
      txt(36, 12, "Gruppe A") + txt(36, 120, "Gruppe B") + txt(144, 12, "Semifinaler") + txt(226, 12, "Finale") + txt(290, 12, "Vinner") +
      [0, 1].map(g => [0, 1, 2, 3].map(i => boks(6, 18 + g * 108 + i * 22, 60, "AB"[g] + (i + 1), i < 2 ? "gron" : "ute", 20)).join("")).join("") +
      strek("M66 28H78V50H66M66 136H78V158H66M78 39H94V147H78M94 73H114M94 145H114") +
      inn(174, 74, 146, 110, 200) + strek("M252 110H266") +
      boks(114, 50, 60, "A1", "gron", 22) + boks(114, 74, 60, "B2", "ute", 22) + boks(114, 122, 60, "B1", "gron", 22) + boks(114, 146, 60, "A2", "ute", 22) +
      boks(200, 87, 52, "A1", "gron", 22) + boks(200, 111, 52, "B1", "ute", 22) + boks(266, 96, 48, "A1", "vant", 28)),
    poeng: bilde(138, "Poengene fra tre runder legges sammen. Sara har 28 poeng og leder foran Ola med 24 og Emil med 15.",
      [["r1", "Runde 1", 60], ["r2", "Runde 2", 140], ["r3", "Runde 3", 220]].map(([k, t, x]) => '<rect x="' + x + '" y="3" width="11" height="11" rx="3" class="' + k + '"/>' + txt(x + 16, 13, t, "", "start")).join("") +
      [["Sara", 8, 10, 10], ["Ola", 10, 8, 6], ["Emil", 5, 6, 4]].map(([n, ...r], i) => {
        const y = 26 + i * 38; let x = 50;
        return '<text x="4" y="' + (y + 19) + '">' + n + "</text>" + r.map((p, k) => { const b = p * 7.8, ut = '<rect x="' + x + '" y="' + y + '" width="' + (b - 2) + '" height="28" rx="5" class="r' + (k + 1) + '"/><text x="' + (x + b / 2 - 1) + '" y="' + (y + 19) + '" text-anchor="middle" class="pa">' + p + "</text>"; x += b; return ut; }).join("") +
          '<text x="' + (x + 8) + '" y="' + (y + 20) + '" class="sum' + (i ? "" : " forst") + '">' + r.reduce((a, b) => a + b) + "</text>";
      }).join(""))
  };
})();
for (const k in tegn) FORMER[k].bilde = tegn[k];
const formTekst = f => "<p>" + f.hva + "</p>" + f.bilde + "<ul>" + f.slik.map(x => "<li>" + x + "</li>").join("") + "</ul><p><b>Passer best:</b> " + f.passer + "</p><p><b>Antall kamper:</b> " + f.kamper + "</p>";
const formFold = (f, tittel, id) => '<details class="fold form-info"' + (id ? ' data-f="' + esc(id) + '"' : "") + "><summary>" + tittel + "</summary>" + formTekst(f) + "</details>";
const harTre = t => t.type === "utslag" || t.type === "sluttspill"; // har et vanlig utslagstre til slutt

function bracket(t) {
  const n = t.names.length, size = Math.max(2, 2 ** Math.ceil(Math.log2(Math.max(2, n))));
  const seeds = new Array(size).fill(undefined);
  let byes = size - n; const nulls = new Set();
  for (let i = 0; i < byes; i++) nulls.add(size - 1 - 2 * i);
  let k = 0; for (let i = 0; i < size; i++) seeds[i] = nulls.has(i) ? null : t.names[k++];
  const rounds = Math.log2(size);
  const memo = {};
  // Hvem står på side «s» i kamp (r, m)? null = walkover, undefined = ikke klart ennå
  function side(r, m, s) {
    if (r === 0) return seeds[m * 2 + s];
    return winner(r - 1, m * 2 + s);
  }
  function winner(r, m) {
    const key = r + "-" + m; if (key in memo) return memo[key];
    const a = side(r, m, 0), b = side(r, m, 1);
    let w;
    if (a === undefined || b === undefined) w = (a === null && b !== undefined) ? b : (b === null && a !== undefined) ? a : undefined;
    else if (a === null && b === null) w = null;
    else if (a === null) w = b; else if (b === null) w = a;
    else { const res = t.res["r" + r + "m" + m]; w = res === 0 ? a : res === 1 ? b : undefined; }
    return memo[key] = w;
  }
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const ms = [];
    for (let m = 0; m < size / 2 ** (r + 1); m++) ms.push({ id: "r" + r + "m" + m, a: side(r, m, 0), b: side(r, m, 1), w: winner(r, m), res: t.res["r" + r + "m" + m] });
    out.push(ms);
  }
  return { rounds: out, champ: winner(rounds - 1, 0) };
}
const roundName = (r, n) => { const left = n - r; return left === 1 ? "Finale" : left === 2 ? "Semifinale" : left === 3 ? "Kvartfinale" : "Runde " + (r + 1); };

/* ---------- Dobbel utslag ----------
   Vinnertreet er et vanlig utslagstre (r0m0). Taperne går til «Andre sjanse» (l0m0), der annenhver runde får inn nye tapere fra vinnertreet.
   Finalen er f0. Vinner den som kommer fra «Andre sjanse», har begge tapt én gang, og f1 avgjør. */
function dobbel(t) {
  const { rounds: vinn, champ: a } = bracket(t), k = vinn.length;
  const taper = m => m.a === null || m.b === null ? null : m.w === undefined ? undefined : m.w === m.a ? m.b : m.a;
  const kamp = (id, a, b) => {
    const res = t.res[id], w = a === null && b === null ? null : a === undefined || b === undefined ? undefined : a === null ? b : b === null ? a : res === 0 ? a : res === 1 ? b : undefined;
    return { id, a, b, w, res };
  };
  const andre = [];
  for (let r = 0; r < 2 * (k - 1); r++) {
    const for_ = andre[r - 1], inn = vinn[(r + 1) / 2], ut = [];
    if (r === 0) for (let m = 0; m < vinn[0].length; m += 2) ut.push([taper(vinn[0][m]), taper(vinn[0][m + 1])]);
    else if (r % 2) for (let m = 0; m < inn.length; m++) ut.push([for_[m].w, taper(inn[inn.length - 1 - m])]); // motsatt rekkefølge, så de samme ikke møtes igjen med en gang
    else for (let m = 0; m < for_.length; m += 2) ut.push([for_[m].w, for_[m + 1].w]);
    andre.push(ut.map(([a, b], m) => kamp("l" + r + "m" + m, a, b)));
  }
  const f0 = kamp("f0", a, andre.at(-1)[0].w), finaler = [f0];
  if (f0.w !== undefined && f0.w === f0.b) finaler.push(kamp("f1", f0.a, f0.b));
  return { vinn, andre, finaler, champ: finaler.at(-1).w };
}

/* ---------- Grupper og sluttspill ----------
   Kampene i gruppene ligger som i gruppespill («0-2»), og sluttspillet som i utslag (r0m0).
   Er noen helt like om en plass videre, velger admin (eller trekker lodd), og rekkefølgen ligger i «q» og gruppenummeret. */
const antGrupper = n => n < 12 ? 2 : n < 24 ? 4 : 8, VIDERE = 2;
const bokstav = g => String.fromCharCode(65 + g);
const iGruppe = (t, g) => { const G = antGrupper(t.names.length); return t.names.map((_, i) => i).filter(i => i % G === g); };
function gruppe(t, g) {
  const med = iGruppe(t, g), rows = table(t, med), ferdig = rows.every(x => x.k === med.length - 1), likePoeng = (x, y) => x.p === y.p && x.v === y.v;
  // Like mange poeng: kampene mellom dem teller
  for (const x of rows) x.inn = table(t, rows.filter(y => likePoeng(x, y)).map(y => y.i)).find(y => y.i === x.i).p;
  const valgt = t.res["q" + g] || [], nr = x => { const i = valgt.indexOf(x.i); return i < 0 ? 99 : i; };
  const lik = (x, y) => likePoeng(x, y) && x.inn === y.inn;
  rows.sort((a, b) => b.p - a.p || b.v - a.v || b.inn - a.inn || (lik(a, b) ? nr(a) - nr(b) : 0) || a.n.localeCompare(b.n, "no"));
  const videre = [], uavklart = [];
  if (ferdig) for (let n = 0; n < VIDERE; n++) {
    const like = rows.filter(y => lik(rows[n], y)), igjen = like.filter(y => nr(y) === 99);
    if (like.length > 1 && nr(rows[n]) === 99 && igjen.length > 1) { uavklart.push(...igjen); break; }
    videre.push(rows[n]);
  }
  return { rows, ferdig, videre, uavklart };
}
function sluttspill(t) {
  const G = antGrupper(t.names.length), grupper = Array.from({ length: G }, (_, g) => gruppe(t, g)), names = [];
  // Vinneren av en gruppe møter toeren i en annen, og de to fra samme gruppe kan ikke møtes før finalen
  for (const [a, b] of [[0, 1], [1, 0]]) for (let g = 0; g < G; g += 2) names.push(grupper[g + a].videre[0]?.n, grupper[g + b].videre[1]?.n);
  return { grupper, ...bracket({ names, res: t.res }) };
}
const tre = t => t.type === "sluttspill" ? sluttspill(t) : bracket(t);

/** Alle kampene i trærne, i rekkefølgen de avhenger av hverandre. */
function treKamper(t) {
  if (harTre(t)) return tre(t).rounds.flat();
  if (t.type !== "dobbel") return [];
  const d = dobbel(t); return [...d.vinn.flat(), ...d.andre.flat(), ...d.finaler];
}

/** Setter vinneren i en kamp, og fjerner resultatene i senere kamper som nå har andre spillere. Ellers arver den nye vinneren seire den ikke har spilt. */
function settVinner(t, id, s) {
  return endre(t, () => { if (t.res[id] === s) delete t.res[id]; else t.res[id] = s; });
}
/** Gjør en endring, og fjerner resultatene i kamper som har fått andre spillere eller ikke finnes lenger. Svarer med hvor mange. */
function endre(t, gjor) {
  const for_ = new Map(treKamper(t).map(m => [m.id, m])); gjor();
  for (let fjernet = 0; ; fjernet++) {
    const na = treKamper(t), m = na.find(m => { const f = for_.get(m.id); return f && m.res != null && (m.a !== f.a || m.b !== f.b); });
    const id = m ? m.id : [...for_.keys()].find(id => t.res[id] != null && !na.some(m => m.id === id));
    if (!id) return fjernet;
    delete t.res[id];
  }
}

/* ---------- Poeng per runde: «p0-3» er poengene til nummer 3 i første runde ---------- */
function poengTab(t) {
  const rows = t.names.map((n, i) => { const r = Array.from({ length: t.runder }, (_, k) => t.res["p" + k + "-" + i]); return { i, n, r, p: Math.round(r.reduce((a, x) => a + (x || 0), 0) * 100) / 100 }; });
  for (const x of rows) x.nr = 1 + rows.filter(y => y.p > x.p).length;
  return rows.sort((a, b) => a.nr - b.nr || a.n.localeCompare(b.n, "no"));
}

function table(t, med = t.names.map((_, i) => i)) {
  const rows = med.map(i => ({ i, n: t.names[i], k: 0, v: 0, u: 0, t: 0, p: 0 }));
  for (let x = 0; x < rows.length; x++) for (let y = x + 1; y < rows.length; y++) {
    const A = rows[x], Bn = rows[y], r = t.res[A.i + "-" + Bn.i]; if (!r) continue;
    A.k++; Bn.k++;
    if (r === "u") { A.u++; Bn.u++; A.p++; Bn.p++; }
    else { const [w, l] = r === "a" ? [A, Bn] : [Bn, A]; w.v++; w.p += 3; l.t++; }
  }
  return rows.sort((a, b) => b.p - a.p || b.v - a.v || a.t - b.t || a.n.localeCompare(b.n, "no"));
}

/* ---------- Topp 3 på storskjermen ---------- */
const TOPPTID = { tre: 1500, to: 5000, spenning: 8500, opp: 11200, en: 13000 }; // når plassene vises, i ms fra visningen starter
const tapere = t => harTre(t) ? (tre(t).rounds.at(-2) || []).map(m => m.w == null ? null : m.w === m.a ? m.b : m.a).filter(n => n != null) : [];
/** Navnene på 1., 2. og 3. plass, eller null til alt er spilt. Er to like gode, deler de plassen. */
function topp3(t) {
  const andre = (m, w) => m.a === w ? m.b : m.a;
  if (harTre(t)) {
    const { rounds, champ } = tre(t); if (!champ) return null;
    const to = andre(rounds.at(-1)[0], champ), l = tapere(t);
    return [[champ], to ? [to] : [], l.includes(t.bronse) ? [t.bronse] : l];
  }
  if (t.type === "dobbel") {
    const d = dobbel(t); if (!d.champ) return null;
    const siste = d.andre.at(-1)[0], nr3 = andre(siste, siste.w);
    return [[d.champ], [andre(d.finaler[0], d.champ)], nr3 ? [nr3] : []];
  }
  if (t.type === "poeng") {
    const rows = poengTab(t); if (rows.some(x => x.r.some(p => p == null))) return null;
    return [1, 2, 3].map(nr => rows.filter(x => x.nr === nr).map(x => x.n));
  }
  if (Object.keys(t.res).length < t.names.length * (t.names.length - 1) / 2) return null;
  const rows = table(t), ut = [[], [], []];
  for (const x of rows) ut[rows.filter(y => y.p > x.p || y.p === x.p && y.v > x.v).length]?.push(x.n);
  return ut;
}
const naaTid = () => Date.now() + (S.skew || 0);
/* Når vinneren er kåret på storskjermen (vist), og når bildet forsvinner (borte), i ms etter at admin trykket. Regnes fra «tid» og ikke fra når storskjermen hentet det,
   så nedtellingen i admin stemmer. Det er tatt høyde for at storskjermen kan bruke ti sekunder på å hente. */
const TVTID = { hjul: { vist: 18000, borte: 38000 }, utdel: { vist: 16000, borte: 36000 }, topp: { vist: 22000, borte: 42000 } };
/** Hvor lenge bildet skal stå fra nå, men minst så lenge som min. */
const tvIgjen = (hva, tid, min) => Math.max(min, tid + TVTID[hva].borte - naaTid());
/* Beskjeden på storskjermen kan ha en slutt. Den ligger bakerst i teksten som «␞» og sekunder i base 36, fordi serveren bare sender selve teksten videre.
   Storskjermen tar den bort selv, så admin trenger ikke være åpen. */
const medSlutt = (tekst, min) => tekst && min ? tekst + "␞" + Math.round(naaTid() / 1000 + min * 60).toString(36) : tekst;
function beskjed(m) { const [, tekst, slutt] = /^([^]*?)(?:␞([0-9a-z]+))?$/.exec(m || ""), til = slutt ? parseInt(slutt, 36) * 1000 : 0; return { tekst, til, vises: !!tekst && (!til || naaTid() < til) }; }
/* ---------- Planlagte beskjeder, nedtelling og avstemning på storskjermen ----------
   Serveren slipper bare gjennom feltene den kjenner. Derfor ligger dette som én «premie» uten navn, der vinneren er «␞» og JSON uten mellomrom (serveren korter ned alt med mellomrom).
   pakk() legger den inn når premiene lagres, og pakkUt() tar den ut igjen, så resten av koden bare ser P.d.skjerm. Krever ingen ny Code.gs.
   plan = planlagte beskjeder { id, tekst, tid, min }, ned = nedtellingen { id, tekst, til }, avst = vis avstemningen, mtid = når beskjeden uten plan ble vist. */
const erSk = p => String(p?.vinner || "").startsWith("␞");
const lesSk = p => { let d = {}; try { d = JSON.parse(p.vinner.slice(1).replaceAll("␣", " ")); } catch {} return { plan: [], ned: null, avst: false, mtid: 0, ...d }; };
function pakk(d) {
  const { skjerm: s, ...ut } = d;
  if (!s || !s.plan.length && !s.ned && !s.avst && !s.mtid) return ut;
  return { ...ut, liste: [...ut.liste, { id: "skjerm", navn: "", kilde: "hjul", vist: true, vinner: "␞" + JSON.stringify(s).replace(/\s/g, "␣") }] };
}
const pakkUt = d => d?.liste ? { ...d, liste: d.liste.filter(p => !erSk(p)), skjerm: lesSk(d.liste.find(erSk)) } : d;
const MAKSPLAN = 40, NEDSLUTT = 60000; // så lenge står «… nå!» etter at nedtellingen er ferdig
const planVises = (p, naa) => p.tid <= naa && naa < p.tid + p.min * 6e4;
/** Beskjeden som skal stå på storskjermen nå. Er det flere, vises den som startet sist. */
function beskjedNaa(melding, sk, naa) {
  const b = beskjed(melding), l = sk.plan.filter(p => planVises(p, naa)).map(p => ({ tekst: p.tekst, fra: p.tid, plan: p.id }));
  if (b.vises) l.push({ tekst: b.tekst, fra: sk.mtid });
  return l.sort((x, y) => y.fra - x.fra)[0] || null;
}
/** Klokkeslett i Norge («2027-04-09T17:00») til ms, også når enheten står på en annen tidssone. */
function osloMs(t) { const mal = Date.parse(t + ":00Z"), avvik = u => Date.parse(oslo(u).replace(" ", "T") + "Z") - u; return mal - avvik(mal - avvik(mal)); }
const osloKl = ms => oslo(ms).slice(11, 16);
const osloDag = iso => new Date(iso + "T12:00:00Z").toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Sier i admin om beskjeden står på storskjermen, og hvor lenge. */
function visBeskjed() {
  const b = beskjed(P.d?.melding), s = Math.ceil((b.til - naaTid()) / 1000), min = Math.ceil(s / 60), el = $("p-mstatus");
  const foran = b.vises && beskjedNaa(P.d.melding, P.d.skjerm, naaTid())?.plan;
  const tekst = !b.tekst ? "" : foran ? "En planlagt beskjed vises på storskjermen nå. Denne kommer tilbake etterpå, hvis tiden ikke er ute." : !b.vises ? "Tiden er ute, så beskjeden er borte fra storskjermen. Trykk på «Vis beskjeden» for å vise den igjen." :
    !b.til ? "Beskjeden står på storskjermen til du fjerner den." :
    "Beskjeden forsvinner fra storskjermen om " + (s < 60 ? s + (s === 1 ? " sekund" : " sekunder") : min + (min === 1 ? " minutt" : " minutter")) + ", kl. " + hm(new Date(b.til)) + ".";
  if (el.textContent !== tekst) el.textContent = tekst; el.classList.toggle("hide", !tekst);
}
function fyllBeskjed() { $("p-melding").value = beskjed(P.d.melding).tekst; $("p-mtid").value = P.d.meldingMin || ""; visBeskjed(); }
/** Teller ned i admin til bildet forsvinner fra storskjermen. */
function visBorte() {
  const t = P.d?.trekning, tur = (T.list || []).find(x => x.id === T.cur);
  const sett = (id, hva, tid) => {
    const el = $(id); if (!el) return;
    const s = tid ? Math.ceil((tid + TVTID[hva].borte - naaTid()) / 1000) : 0, kaaret = s * 1000 <= TVTID[hva].borte - TVTID[hva].vist;
    const tekst = s <= 0 ? "" : kaaret ? "Bildet forsvinner fra storskjermen om " + s + (s === 1 ? " sekund." : " sekunder.") : hva === "topp" ? "Topp 3 vises på storskjermen nå." : "";
    if (el.textContent !== tekst) el.textContent = tekst; el.classList.toggle("hide", !tekst);
  };
  sett("w-borte", "hjul", t?.widx >= 0 && !P.spinning && t.tid); sett("u-borte", "utdel", t?.widx === UT.siste && !P.utVent && t.tid); sett("tu-borte", "topp", tur?.topp3?.tid);
}
setInterval(() => { if (S.kode) { visBorte(); visBeskjed(); visSkjerm(); } }, 500);
/** Turneringen slik deltakerne og storskjermen ser den. Er vinneren hemmelig, vises den først når topp 3 er vist. */
function apenTur(t) {
  const type = form(t).navn;
  if (!t.hemmelig || t.topp3 && naaTid() > t.topp3.tid + 30000 || !topp3(t)) return { sub: type, html: tourHtml(t, false) };
  if (!harTre(t) && t.type !== "dobbel") return { sub: type, html: "<p>Alle " + (t.type === "poeng" ? "rundene" : "kampene") + " er spilt. Vinneren vises snart på storskjermen!</p>" };
  const res = { ...t.res }; delete res[t.type === "dobbel" ? dobbel(t).finaler.at(-1).id : tre(t).rounds.at(-1)[0].id];
  return { sub: type + " · Vinneren vises snart på storskjermen!", html: tourHtml({ ...t, res }, false) };
}
function topp3Boks(t) {
  const klar = !!topp3(t), l = tapere(t), valg = (v, n) => '<option value="' + esc(v) + '"' + (v === (l.includes(t.bronse) ? t.bronse : "") ? " selected" : "") + ">" + esc(n) + "</option>";
  return '<div class="topp3-boks"><h4>Topp 3 på storskjermen</h4><p class="muted">Viser 3. plass, så 2. plass, og til slutt vinneren etter en liten pause. Etterpå slås «Vis for deltakerne og på storskjermen» av, så turneringen vises bare her.</p>' +
    '<label class="switch-row"><span><strong>Hold vinneren hemmelig</strong><small>Deltakerne og storskjermen ser ikke hvem som vant før topp 3 er vist.</small></span><input type="checkbox" class="switch" id="tu-hem"' + (t.hemmelig ? " checked" : "") + "></label>" +
    (klar && l.length === 2 ? '<label>3. plass<select id="tu-bronse">' + valg("", "Delt mellom " + l.join(" og ")) + l.map(n => valg(n, n)).join("") + "</select></label>" : "") +
    '<div class="actions"><button type="button" class="sm red" id="tu-topp"' + (klar && (t.publisert || t.topp3) ? "" : " disabled") + ">" + (t.topp3 ? "Vis topp 3 på nytt" : "Vis topp 3 på storskjermen") + '</button></div><p class="hint hide" id="tu-borte"></p>' +
    (klar && t.publisert ? "" : '<p class="hint">' + (klar && t.topp3 ? "Topp 3 er vist, så turneringen er tatt bort fra storskjermen og siden for deltakerne." : klar ? "Slå på «Vis for deltakerne og på storskjermen» først." : "Knappen virker når alle resultatene er lagt inn" + (t.publisert ? "." : ", og «Vis for deltakerne og på storskjermen» er på.")) + "</p>") + "</div>";
}

/* ---------- Neste kamp på storskjermen ----------
   «rop» på turneringen: { id, tid, naa: [kamper], klar: [kamper] }. Kampen faller bort av seg selv når resultatet er lagt inn. */
/** Kampene der begge er klare, og ingen har vunnet ennå. */
function klareKamper(t) {
  const fra = (ms, navn) => ms.filter(m => m.a != null && m.b != null && m.w === undefined).map(m => ({ id: m.id, a: m.a, b: m.b, runde: navn }));
  const iTre = rs => rs.flatMap((ms, r) => fra(ms, roundName(r, rs.length)));
  const grupper = (med, navn) => med.flatMap((i, x) => med.slice(x + 1).map(j => ({ id: i + "-" + j, a: t.names[i], b: t.names[j], runde: navn }))).filter(k => !t.res[k.id]);
  if (t.type === "poeng") return [];
  if (t.type === "utslag") return iTre(bracket(t).rounds);
  if (t.type === "dobbel") { const d = dobbel(t); return [...d.vinn.flatMap((ms, r) => fra(ms, "Vinnertreet, runde " + (r + 1))), ...d.andre.flatMap(ms => fra(ms, "Andre sjanse")), ...d.finaler.flatMap((m, i) => fra([m], i ? "Omkamp" : "Finale"))]; }
  if (t.type === "sluttspill") { const s = sluttspill(t); return [...s.grupper.flatMap((_, g) => grupper(iGruppe(t, g), "Gruppe " + bokstav(g))), ...iTre(s.rounds)]; }
  return grupper(t.names.map((_, i) => i), "");
}
/** Kampene som er ropt opp og ikke ferdige, eller null. */
function ropt(t) {
  if (!t.rop) return null;
  const l = klareKamper(t), finn = ids => (ids || []).map(id => l.find(k => k.id === id)).filter(Boolean), naa = finn(t.rop.naa), klar = finn(t.rop.klar);
  return naa.length || klar.length ? { naa, klar } : null;
}
/** Det som er valgt i admin. Forslaget er de som skulle gjøre seg klare sist, og så første kamp uten noen av de samme spillerne. */
function ropValg(t) {
  const l = klareKamper(t), key = JSON.stringify([t.id, l.map(k => k.id), t.rop?.id]);
  if (T.rop?.key === key) return T.rop;
  const r = ropt(t); let naa = r?.naa || [], klar = r?.klar || [];
  if (!naa.length) { naa = klar.length ? klar : l.slice(0, 1); klar = []; }
  if (!klar.length) { const opptatt = naa.flatMap(k => [k.a, k.b]), rest = l.filter(k => !naa.includes(k)); klar = [rest.find(k => !opptatt.includes(k.a) && !opptatt.includes(k.b)) || rest[0]].filter(Boolean); }
  return T.rop = { key, naa: naa.map(k => k.id), klar: klar.map(k => k.id) };
}
const MAKSROP = 4; // så mange av hver får plass på storskjermen
function ropBoks(t) {
  const l = klareKamper(t), r = ropt(t); if (t.type === "poeng" || !l.length) return "";
  const v = ropValg(t), knapp = (k, hva, tekst) => '<button type="button" class="sm' + (v[hva].includes(k.id) ? " on" : "") + '" aria-pressed="' + v[hva].includes(k.id) + '" data-rop="' + hva + '" data-k="' + k.id + '">' + tekst + "</button>";
  return '<div class="topp3-boks"><h4>Neste kamp på storskjermen</h4><p class="muted">Velg hvem som skal spille nå, og hvem som må gjøre seg klare. Oppropet fyller skjermen i et halvt minutt. Etterpå vises kampene innimellom til du har lagt inn resultatet.</p>' +
    '<div class="g-games rop-liste">' + l.map(k => '<div class="g-game"><span>' + esc(k.a) + ' <span class="muted">mot</span> ' + esc(k.b) + (k.runde ? '<br><small class="muted">' + k.runde + "</small>" : "") + '</span><span class="actions">' + knapp(k, "naa", "Spiller nå") + knapp(k, "klar", "Gjør seg klare") + "</span></div>").join("") + "</div>" +
    '<div class="actions"><button type="button" class="sm red" id="tu-rop"' + (t.publisert && v.naa.length + v.klar.length ? "" : " disabled") + ">" + (r ? "Rop opp på nytt" : "Rop opp på storskjermen") + "</button>" + (r ? '<button type="button" class="sm" id="tu-ropbort">Ta bort fra storskjermen</button>' : "") + "</div>" +
    (!t.publisert ? '<p class="hint">Slå på «Vis for deltakerne og på storskjermen» først.</p>' : r ? '<p class="hint">Ropt opp kl. ' + osloKl(t.rop.tid) + ".</p>" : "") + "</div>";
}

const deler = n => n.split(/\s+/).filter(Boolean);
/** Turneringer kan vises for alle, så påmeldte får korte navn som på deltakerlista. Er to like, får de flere bokstaver av etternavnet, og har de samme etternavn, skiller mellomnavnet dem. */
function korteNavn() {
  const alle = [...new Set((S.adm?.deltakere || []).map(p => p.navn))], ut = new Map();
  for (const n of alle) {
    const d = deler(n), e = d[d.length - 1], mellom = d.slice(1, -1);
    const like = alle.filter(x => { const y = deler(x); return x !== n && d.length > 1 && y.length > 1 && y[0] === d[0] && y[y.length - 1] === e; });
    let k = kort(n);
    if (d.length > 1) for (let i = 2; i <= e.length && alle.some(x => x !== n && !like.includes(x) && passerKort(k, x)); i++) k = d[0] + " " + e.slice(0, i) + ".";
    if (like.length && mellom.length) {
      const f = [l => l.map(m => m[0] + ".").join(" "), l => l.join(" ")].find(f => !like.some(x => f(deler(x).slice(1, -1)) === f(mellom)));
      k = f ? k.replace(" ", " " + f(mellom) + " ") : n;
    }
    ut.set(n, k);
  }
  return ut;
}
// Kan det korte navnet «Ola N.» være «Ola Nordmann»?
function passerKort(k, fullt) {
  const d = fullt.split(/\s+/).filter(Boolean), m = k.match(/^(\S+) (\S+)\.$/);
  return k === fullt || !!m && d.length > 1 && d[0] === m[1] && d[d.length - 1].startsWith(m[2]);
}
function forkort(names) { const k = korteNavn(); return names.map(n => k.get(n) || n); }

const runde = (navn, ms, edit) => '<div class="b-round"><p class="b-rname">' + navn + "</p>" + ms.map(m => {
  const slot = (who, s) => {
    const name = who === null ? "Walkover" : who === undefined ? "–" : who;
    const win = m.w !== undefined && m.w !== null && who === m.w && who != null;
    const can = edit && m.a != null && m.b != null;
    return '<button type="button" class="b-slot' + (win ? " win" : "") + (who == null ? " empty" : "") + '"' + (can ? ' data-m="' + m.id + '" data-s="' + s + '"' : " disabled") + ">" + esc(name) + "</button>";
  };
  return '<div class="b-match">' + slot(m.a, 0) + slot(m.b, 1) + "</div>";
}).join("") + "</div>";
const vinnerRute = champ => '<div class="b-round"><p class="b-rname">Vinner</p><div class="b-champ">' + (champ ? esc(champ) : "–") + "</div></div>";
const treHtml = ({ rounds, champ }, edit) => '<div class="bracket">' + rounds.map((ms, r) => runde(roundName(r, rounds.length), ms, edit)).join("") + vinnerRute(champ) + "</div>";
const tabell = (rows, videre = []) => '<div class="scroll"><table class="tu-table"><thead><tr><th>#</th><th>Navn</th><th>K</th><th>V</th><th>U</th><th>T</th><th>P</th></tr></thead><tbody>' +
  rows.map((r, i) => "<tr" + (videre.includes(r) ? ' class="videre"' : "") + "><td>" + (i + 1) + "</td><td><b>" + esc(r.n) + "</b></td><td>" + r.k + "</td><td>" + r.v + "</td><td>" + r.u + "</td><td>" + r.t + "</td><td><b>" + r.p + "</b></td></tr>").join("") + "</tbody></table></div>";
const TABELLHINT = "K = kamper, V = vunnet, U = uavgjort, T = tapt, P = poeng (3 for seier, 1 for uavgjort).";
function gruppeKamper(t, med, edit) {
  const games = [];
  for (let x = 0; x < med.length; x++) for (let y = x + 1; y < med.length; y++) games.push([med[x], med[y]]);
  return '<div class="g-games">' + games.map(([i, j]) => {
    const r = t.res[i + "-" + j], id = i + "-" + j;
    const b = (v, txt) => '<button type="button" class="sm' + (r === v ? " on" : "") + '" data-g="' + id + '" data-v="' + v + '">' + txt + "</button>";
    return '<div class="g-game"><span>' + esc(t.names[i]) + ' <span class="muted">mot</span> ' + esc(t.names[j]) + '</span><span class="actions">' + (edit ? b("a", esc(t.names[i])) + b("u", "Uavgjort") + b("b", esc(t.names[j])) : r ? (r === "u" ? "Uavgjort" : "Vinner: " + esc(r === "a" ? t.names[i] : t.names[j])) : '<span class="muted">Ikke spilt</span>') + "</span></div>";
  }).join("") + "</div>";
}
function sluttspillHtml(t, edit) {
  const s = sluttspill(t), ferdig = s.grupper.every(g => g.ferdig && !g.uavklart.length);
  // Storskjermen viser gruppene til det er klart hvem som går videre, og så sluttspillet
  return '<div class="tu-grupper' + (ferdig ? " ikke-tv" : "") + '">' + s.grupper.map((g, i) => {
    const valgt = t.res["q" + i], knapp = x => '<button type="button" class="sm" data-q="' + i + '" data-hvem="' + x.i + '">' + esc(x.n) + "</button>";
    return '<section><h4>Gruppe ' + bokstav(i) + "</h4>" + tabell(g.rows, g.videre) +
      (g.uavklart.length ? '<div class="note"><p>' + esc(g.uavklart.map(x => x.n).join(", ").replace(/, ([^,]*)$/, " og $1")) + " står helt likt." + (edit ? " Spill en omkamp og trykk på den som skal stå øverst, eller trekk lodd." : " De ansvarlige avgjør hvem som går videre.") + "</p>" +
        (edit ? '<div class="actions">' + g.uavklart.map(knapp).join("") + '<button type="button" class="sm red" data-lodd="' + i + '">Trekk lodd</button></div>' : "") + "</div>" : "") +
      (edit && valgt?.length ? '<p><button type="button" class="sm" data-qangre="' + i + '">Angre valget i gruppe ' + bokstav(i) + "</button></p>" : "") + gruppeKamper(t, iGruppe(t, i), edit) + "</section>";
  }).join("") + '</div><p class="hint">De to beste i hver gruppe går videre, og er grønne når det er klart. ' + TABELLHINT + '</p><div class="tu-slutt' + (ferdig ? "" : " ikke-tv") + '"><h4>Sluttspill</h4>' + treHtml(s, edit) + "</div>";
}
function dobbelHtml(t, edit) {
  const d = dobbel(t), n = d.vinn.length;
  const andre = d.andre.map(ms => ms.filter(m => m.a !== null && m.b !== null)).filter(ms => ms.length); // kamper uten motstander er ikke noe å vise
  return '<div class="dobbel"><section><h4>Vinnertreet</h4>' + '<div class="bracket">' + d.vinn.map((ms, r) => runde(r === n - 1 ? "Siste runde" : "Runde " + (r + 1), ms, edit)).join("") + "</div>" +
    "</section><section><h4>Andre sjanse</h4>" + '<div class="bracket">' + andre.map((ms, r) => runde(r === andre.length - 1 ? "Siste runde" : "Runde " + (r + 1), ms, edit)).join("") + "</div>" +
    '</section><section class="finale"><div class="bracket">' + d.finaler.map((m, i) => runde(i ? "Omkamp" : "Finale", [m], edit)).join("") + vinnerRute(d.champ) + "</div></section></div>";
}
const tall = n => n == null ? "–" : String(n).replace(".", ",");
const TVPOENG = 16; // så mange får plass på storskjermen
function poengHtml(t) {
  return '<div class="scroll"><table class="tu-table poeng"><thead><tr><th>#</th><th>Navn</th>' + Array.from({ length: t.runder }, (_, r) => "<th>R" + (r + 1) + "</th>").join("") + "<th>Sum</th></tr></thead><tbody>" +
    poengTab(t).map(x => "<tr><td>" + x.nr + "</td><td><b>" + esc(x.n) + "</b></td>" + x.r.map(p => "<td>" + tall(p) + "</td>").join("") + "<td><b>" + tall(x.p) + "</b></td></tr>").join("") + "</tbody></table></div>" +
    (t.names.length > TVPOENG ? '<p class="bare-tv">De ' + TVPOENG + " øverste av " + t.names.length + "</p>" : "") + '<p class="hint">R1 er første runde. Sum er poengene til sammen.</p>';
}
function poengSkjema(t) {
  const r = T.runde = Math.min(T.runde, t.runder - 1), fylt = k => t.names.every((_, i) => t.res["p" + k + "-" + i] != null);
  return '<h4>Legg inn poeng</h4><div class="chips">' + Array.from({ length: t.runder }, (_, k) => '<button type="button" class="sm' + (k === r ? " on" : "") + '" data-runde="' + k + '">Runde ' + (k + 1) + '<span class="fylt">' + (fylt(k) ? " ✓" : "") + "</span></button>").join("") + "</div>" +
    '<div class="p-inn">' + t.names.map((n, i) => "<label><span>" + esc(n) + '</span><input type="number" step="any" inputmode="decimal" data-poeng="p' + r + "-" + i + '" value="' + (t.res["p" + r + "-" + i] ?? "") + '"></label>').join("") + "</div>" +
    '<p class="hint">Skriv 0 til dem som ikke fikk poeng eller ikke var med. Resultatet er klart når alle feltene i alle rundene er fylt ut.</p><div class="actions">' + (t.runder < 10 ? '<button type="button" class="sm" id="tu-runde-til">Legg til en runde</button>' : "") + (t.runder > 1 ? '<button type="button" class="sm" id="tu-runde-bort">Fjern runde ' + t.runder + "</button>" : "") + "</div>";
}

function tourHtml(t, edit) {
  if (t.type === "utslag") return treHtml(bracket(t), edit);
  if (t.type === "dobbel") return dobbelHtml(t, edit);
  if (t.type === "sluttspill") return sluttspillHtml(t, edit);
  if (t.type === "poeng") return edit ? '<div id="tu-stilling">' + poengHtml(t) + "</div>" + poengSkjema(t) : poengHtml(t);
  return tabell(table(t)) + '<p class="hint">' + TABELLHINT + "</p>" + gruppeKamper(t, t.names.map((_, i) => i), edit);
}

async function hentTur() {
  await turLager.ferdig();
  const n = turLager.nr(), j = await api("dataGet", { kode: S.kode, key: "turneringer" });
  if (n === turLager.nr() || !T.list) { T.list = Array.isArray(j.verdi) ? j.verdi : []; turLager.hentet(j); } // endret mens den ble hentet: behold det som vises
}
/** Slår av haken på turneringer der topp 3 er vist ferdig. */
let ferdigT = null;
function ventFerdig() {
  clearTimeout(ferdigT); if (!T.list || !S.kode) return;
  const vist = T.list.filter(t => t.publisert && t.topp3), slaAv = vist.filter(t => !window.AFK.turSynlig(t));
  if (slaAv.length) { for (const t of slaAv) t.publisert = false; renderTur(); saveTur(true, true); }
  const igjen = vist.filter(t => t.publisert).map(t => t.topp3.tid + 60500 - naaTid());
  if (igjen.length) ferdigT = setTimeout(ventFerdig, Math.max(500, Math.min(...igjen)));
}
async function loadTur() {
  await hentTur(); ventFerdig();
  if (!T.list.find(t => t.id === T.cur)) T.cur = T.list[0]?.id || null;
  renderTur();
}
const turLager = lagrer("turneringer", "t-turn", () => T.list, (for_, de) => { T.list = slaSammen(for_ || [], T.list, de || []); renderTur(); }, quiet => { if (!quiet) toast("Turneringen er lagret"); S.tur = T.list.filter(window.AFK.turSynlig); renderPublic(); });
const saveTur = turLager.save;
function renderTur() {
  if (!T.list) return;
  $("tu-list").innerHTML = T.list.map(t => '<button class="sm' + (t.id === T.cur ? " on" : "") + '" data-tu="' + t.id + '">' + esc(t.navn) + (t.publisert ? " ●" : "") + "</button>").join("") + (T.list.length ? '<button class="sm" data-tu="ny">+ Ny</button>' : "");
  const t = T.list.find(x => x.id === T.cur);
  $("tu-new").classList.toggle("hide", !!t);
  if (!t) { $("tu-view").innerHTML = ""; return; }
  $("tu-view").innerHTML = '<div class="panel"><div class="actions" style="justify-content:space-between"><div><h3 style="margin:0">' + esc(t.navn) + '</h3><p class="muted" style="margin:2px 0 0">' + form(t).navn + " · " + t.names.length + " deltakere</p></div>" +
    '<label class="switch-row" style="padding:8px 12px"><span><strong>Vis for deltakerne og på storskjermen</strong></span><input type="checkbox" class="switch" id="tu-pub"' + (t.publisert ? " checked" : "") + "></label></div>" +
    '<p class="hint">' + ({ gruppe: "Velg resultat for hver kamp.", sluttspill: "Velg resultat for hver kamp i gruppene. I sluttspillet trykker du på navnet som vant. Trykk igjen for å angre.", poeng: "Velg runde, og skriv inn poengene." }[t.type] || "Trykk på navnet som vant kampen. Trykk igjen for å angre.") + "</p>" + tourHtml(t, true) + ropBoks(t) + '<div id="tu-topp3">' + topp3Boks(t) + "</div>" +
    '<div class="actions" style="margin-top:16px"><button class="sm" id="tu-reset">Nullstill resultater</button><button class="sm danger" id="tu-del">Slett turneringen</button></div></div>';
}

/** Forklaringen under valget følger typen som er valgt. */
function visForm() {
  const v = $("tu-type").value; $("tu-runder-l").classList.toggle("hide", v !== "poeng");
  $("tu-form-t").textContent = "Slik fungerer " + FORMER[v].navn.toLowerCase(); $("tu-form-i").innerHTML = formTekst(FORMER[v]);
}
$("tu-type").innerHTML = Object.entries(FORMER).map(([k, f]) => '<option value="' + k + '">' + f.valg + "</option>").join("");
$("tu-type").addEventListener("change", visForm); visForm();
$("former").innerHTML = "<h3>Turneringsformene</h3>" + '<p class="muted">Trykk på en av dem for å se hvordan den fungerer.</p>' + Object.values(FORMER).map(f => formFold(f, f.navn)).join("");
$("tu-fill").addEventListener("click", () => {
  const n = forkort((S.adm?.deltakere || []).filter(window.AFK.erPameldt).map(p => p.navn));
  $("tu-names").value = n.join("\n"); if (!n.length) toast("Ingen påmeldte ennå.");
});
$("tu-new").addEventListener("submit", e => {
  e.preventDefault();
  const names = forkort($("tu-names").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)).map(n => n.slice(0, 40)).slice(0, 64);
  const dobbel = names.find((n, i) => names.indexOf(n) !== i);
  const navn = $("tu-navn").value.trim();
  if (!navn) { $("tu-msg").textContent = "Skriv inn navnet på spillet."; return; }
  if (names.length < 2) { $("tu-msg").textContent = "Det må være minst to deltakere eller lag."; return; }
  if (dobbel) { $("tu-msg").textContent = "«" + dobbel + "» står to ganger. Fjern den ene, eller skriv noe som skiller dem."; return; }
  const type = $("tu-type").value, f = FORMER[type], runder = Math.round(+$("tu-runder").value);
  if (names.length < f.min) { $("tu-msg").textContent = f.navn + " trenger minst " + f.min + " deltakere eller lag."; return; }
  if (names.length > f.maks) { $("tu-msg").textContent = f.navn + " passer for opptil " + f.maks + ". Bruk utslag for flere."; return; }
  if (type === "poeng" && !(runder >= 1 && runder <= 10)) { $("tu-msg").textContent = "Velg mellom 1 og 10 runder."; return; }
  if ($("tu-shuffle").checked) for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const t = { id: uid(), navn: navn.slice(0, 60), type, names, res: {}, publisert: false, ...(type === "poeng" ? { runder } : {}) };
  T.list.push(t); T.cur = t.id; T.runde = 0; $("tu-new").reset(); visForm(); $("tu-msg").textContent = ""; renderTur(); saveTur(true);
});
$("tu-list").addEventListener("click", e => { const id = e.target.dataset.tu; if (!id) return; T.cur = id === "ny" ? null : id; T.runde = 0; renderTur(); });
$("tu-view").addEventListener("click", async e => {
  const t = T.list.find(x => x.id === T.cur); if (!t) return;
  const m = e.target.closest("[data-m]"), g = e.target.closest("[data-g]");
  if (m) { const s = +m.dataset.s; if (settVinner(t, m.dataset.m, s)) toast("Senere kamper er nullstilt, fordi spillerne er endret."); renderTur(); saveTur(); }
  // I grupper og sluttspill kan en endring i gruppene gi andre kamper i sluttspillet. Da spør vi før resultatene der forsvinner.
  const iGruppene = async gjor => {
    const prove = clone(t), n = endre(prove, () => gjor(prove.res));
    if (n && !await ask("Endre gruppene?", "Da får sluttspillet andre kamper, og " + (n === 1 ? "ett resultat" : n + " resultater") + " der slettes.")) return;
    endre(t, () => gjor(t.res)); renderTur(); saveTur();
  };
  if (g) await iGruppene(res => {
    const k = g.dataset.g, v = g.dataset.v; if (res[k] === v) delete res[k]; else res[k] = v;
    if (t.type === "sluttspill") delete res["q" + k.split("-")[0] % antGrupper(t.names.length)]; // resultatet er nytt, så valget mellom dem som sto likt, gjelder ikke
  });
  const { q, hvem, lodd, qangre, runde: r } = e.target.closest("button")?.dataset || {};
  if (q) await iGruppene(res => { res["q" + q] = [...res["q" + q] || [], +hvem]; });
  if (lodd) {
    const l = gruppe(t, +lodd).uavklart.map(x => x.i); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    await iGruppene(res => { res["q" + lodd] = [...res["q" + lodd] || [], ...l]; });
  }
  if (qangre) await iGruppene(res => { delete res["q" + qangre]; });
  if (r) { T.runde = +r; renderTur(); }
  if (e.target.id === "tu-runde-til") { T.runde = t.runder++; renderTur(); saveTur(); }
  if (e.target.id === "tu-runde-bort") {
    const siste = Object.keys(t.res).filter(k => k.startsWith("p" + (t.runder - 1) + "-"));
    if (siste.length && !await ask("Fjerne runde " + t.runder + "?", "Poengene i runden slettes.")) return;
    for (const k of siste) delete t.res[k]; t.runder--; renderTur(); saveTur();
  }
  const { rop, k } = e.target.dataset;
  if (rop) {
    const v = ropValg(t), annen = rop === "naa" ? "klar" : "naa", med = v[rop].includes(k);
    if (!med && v[rop].length >= MAKSROP) { toast("Det er plass til " + MAKSROP + " kamper av hver på storskjermen."); return; }
    v[rop] = med ? v[rop].filter(x => x !== k) : [...v[rop], k]; v[annen] = v[annen].filter(x => x !== k);
    const rull = $("tu-view").querySelector(".rop-liste").scrollTop; renderTur(); $("tu-view").querySelector(".rop-liste").scrollTop = rull;
    $("tu-view").querySelector('[data-rop="' + rop + '"][data-k="' + k + '"]')?.focus({ preventScroll: true });
  }
  if (e.target.id === "tu-rop") { const v = ropValg(t); t.rop = { id: uid(), tid: naaTid(), naa: v.naa, klar: v.klar }; renderTur(); toast("Oppropet kommer på storskjermen om noen sekunder."); saveTur(true, true); }
  if (e.target.id === "tu-ropbort") { delete t.rop; renderTur(); saveTur(true, true); }
  if (e.target.id === "tu-topp") { t.topp3 = { id: uid(), tid: naaTid() }; t.publisert = true; renderTur(); ventFerdig(); toast("Topp 3 vises på storskjermen om noen sekunder."); saveTur(true, true); }
  if (e.target.id === "tu-reset" && await ask("Nullstille resultatene?", "Alle vinnere i " + t.navn + " fjernes.")) { t.res = {}; delete t.topp3; delete t.bronse; delete t.rop; renderTur(); saveTur(true); }
  if (e.target.id === "tu-del" && await ask("Slette " + t.navn + "?", "Turneringen og alle resultater slettes.")) { T.list = T.list.filter(x => x !== t); T.cur = T.list[0]?.id || null; renderTur(); saveTur(true); }
});
$("tu-view").addEventListener("change", e => {
  const t = T.list.find(x => x.id === T.cur); if (!t) return;
  const pk = e.target.dataset.poeng;
  if (pk) { // bare tabellen tegnes på nytt, så man kan gå rett videre til neste felt
    const v = e.target.value.trim() === "" ? NaN : Math.max(-1e6, Math.min(1e6, Math.round(+e.target.value * 100) / 100));
    if (Number.isNaN(v)) { delete t.res[pk]; e.target.value = ""; } else e.target.value = t.res[pk] = v;
    $("tu-stilling").innerHTML = poengHtml(t); $("tu-topp3").innerHTML = topp3Boks(t);
    $("tu-view").querySelector('[data-runde="' + T.runde + '"] .fylt').textContent = t.names.every((_, i) => t.res["p" + T.runde + "-" + i] != null) ? " ✓" : "";
    saveTur();
  }
  if (e.target.id === "tu-hem") { t.hemmelig = e.target.checked; if (t.hemmelig) delete t.topp3; renderTur(); saveTur(true); }
  if (e.target.id === "tu-bronse") { t.bronse = e.target.value; renderTur(); saveTur(true); }
});
$("tu-view").addEventListener("change", e => { if (e.target.id === "tu-pub") { const t = T.list.find(x => x.id === T.cur); t.publisert = e.target.checked; if (t.publisert && t.topp3) { delete t.topp3; t.hemmelig = false; } if (t.publisert) t.names = forkort(t.names); renderTur(); saveTur(true); } });


/* =================== LYKKEHJUL (tegnes bare på storskjermen) =================== */
/** Navnet og skriftstørrelsen som får plass i feltet. Feltet smalner mot midten, så både lengden på navnet og bredden der det begynner teller. */
function hjulNavn(c, navn, seg, { ute, inne, maks, min, vekt }) {
  const smal = 2 * Math.tan(Math.min(seg, Math.PI / 2) / 2), hoyde = 1.15; // feltets bredde per avstand fra midten, og linjehøyden
  c.font = vekt + " 100px Inter, sans-serif";
  const plass = t => { const b = c.measureText(t).width / 100 || .01; return Math.min(smal * ute / (hoyde + smal * b), (ute - inne) / b, maks); };
  let t = navn, fs = plass(t);
  for (let n = navn.length - 1; fs < min && n >= 3; n--) { t = navn.slice(0, n).trimEnd() + "…"; fs = plass(t); }
  return fs < min ? null : { t, fs };
}

/* =================== PREMIER (admin) =================== */
const P = { d: null, spinning: false, last: null, skip: new Set() };
const plass = (t, n) => {
  if (!t) return "";
  if (t.type !== "gruppe") return (topp3(t)?.[n - 1] || []).join(" og ");
  const done = t.names.length * (t.names.length - 1) / 2 === Object.keys(t.res).length;
  return done ? (table(t)[n - 1]?.n || "") : "";
};
function prizeSources() {
  const o = [["egen", "Jeg skriver inn vinneren"], ["hjul", "Lykkehjulet"]];
  for (const t of T.list || []) { o.push(["t:" + t.id + ":1", "1. plass i " + t.navn], ["t:" + t.id + ":2", "2. plass i " + t.navn]); if (!harTre(t)) o.push(["t:" + t.id + ":3", "3. plass i " + t.navn]); }
  return o;
}
function syncTour() {
  let ch = false;
  for (const p of P.d.liste) if (p.kilde.startsWith("t:")) {
    const [, id, n] = p.kilde.split(":"), t = (T.list || []).find(t => t.id === id), v = t?.hemmelig && !t.topp3 ? "" : plass(t, +n);
    if (v !== p.vinner) { p.vinner = v; ch = true; }
  }
  return ch;
}
async function loadPrem() {
  await premLager.ferdig();
  const n = premLager.nr(), [a] = await Promise.all([api("dataGet", { kode: S.kode, key: "premier" }), hentTur()]);
  if (n === premLager.nr() || !P.d) { P.d = pakkUt(a.verdi?.liste ? a.verdi : { liste: [], trekning: null, melding: "" }); premLager.hentet(a); }
  fyllBeskjed();
  if (syncTour()) savePrem(true, true);
  renderPrem();
}
let sendtTrekning = null; // «ny» fjernes bare fra trekningen som faktisk ble sendt, og den får tiden, som serveren også setter
const premLager = lagrer("premier", "t-prem", () => { sendtTrekning = P.d.trekning; return pakk(P.d); }, (for_, de) => {
  P.d = slaSammen(pakkUt(for_) || {}, P.d, pakkUt(de?.liste ? de : { liste: [], trekning: null, melding: "" }));
  if (![$("p-melding"), $("p-mtid")].includes(document.activeElement)) fyllBeskjed();
  renderPrem();
}, quiet => { if (sendtTrekning?.ny) { delete sendtTrekning.ny; sendtTrekning.tid = naaTid(); } if (!quiet) toast("Lagret"); });
const savePrem = premLager.save;
const people = () => (S.adm?.deltakere || []);
function candidates() {
  const k = $("w-kilde").value;
  let n = k === "egen" ? $("w-egen").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : people().filter(p => k === "alle" || (k === "mott" ? p.mott : window.AFK.erPameldt(p))).map(p => p.navn);
  n = [...new Set(n)];
  if ($("w-uten").checked) { const won = new Set(P.d.liste.map(p => p.vinner).filter(Boolean)), kn = korteNavn(), er = (w, x) => w === x || kn.get(x) === w;
    n = n.filter(x => ![...won].some(w => n.some(y => er(w, y)) ? er(w, x) : passerKort(w, x)));
  }
  return n.filter(x => !P.skip.has(x)).slice(0, 80);
}
function renderPrem() {
  if (!P.d) return;
  const u = new URL(AFK_RUTE.url("skjerm")), kode = S.adm?.skjermKode; if (kode) u.searchParams.set("skjerm", kode);
  const url = u.href; $("p-nylenke").classList.toggle("hide", !kode);
  $("p-link").value = url; $("p-open").href = url;
  const src = prizeSources();
  $("p-names").innerHTML = people().map(p => '<option value="' + esc(p.navn) + '">').join("");
  $("p-rows").innerHTML = P.d.liste.length ? P.d.liste.map(p => {
    const t = p.kilde.startsWith("t:"), h = p.kilde === "hjul";
    return '<div class="p-row" data-p="' + esc(p.id) + '"><div class="p-top"><b>' + esc(p.navn) + '</b><button class="sm danger" data-pa="del">Slett</button></div>' +
      '<div class="f2"><label>Vinner bestemmes av<select data-pf="kilde">' + src.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === p.kilde ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>" +
      '<label>Vinner<input data-pf="vinner" list="p-names" maxlength="60" value="' + esc(p.vinner || "") + '"' + (t ? ' readonly placeholder="Ikke klart ennå"' : h ? ' placeholder="Trekkes med lykkehjulet"' : ' placeholder="Skriv navnet"') + "></label>" +
      '<label>Verdi i kr (valgfritt)<input data-pf="verdi" type="number" min="0" inputmode="numeric" value="' + esc(p.verdi || "") + '"></label></div>' +
      '<label class="chk"><input type="checkbox" data-pf="vist"' + (p.vist ? " checked" : "") + "><span>Vis vinneren på storskjermen</span></label></div>";
  }).join("") : '<p class="empty">Ingen premier ennå. Legg til den første under.</p>';
  const verdi = P.d.liste.reduce((n, p) => n + (+p.verdi || 0), 0);
  $("p-sum").textContent = P.d.liste.length ? P.d.liste.length + (P.d.liste.length === 1 ? " premie" : " premier") + (verdi ? ", til sammen " + verdi.toLocaleString("no-NO") + " kr" : "") + ". Verdien vises bare i admin." : "";
  const open = P.d.liste.filter(p => p.kilde === "hjul" && !p.vinner), cur = $("w-premie").value;
  $("w-premie").innerHTML = '<option value="">Ingen premie, bare trekning</option>' + open.map(p => '<option value="' + esc(p.id) + '">' + esc(p.navn) + "</option>").join("");
  $("w-premie").value = open.some(p => p.id === cur) ? cur : P.noPrize ? "" : open[0]?.id || "";
  $("w-egen-wrap").classList.toggle("hide", $("w-kilde").value !== "egen");
  const c = candidates(); $("w-count").textContent = c.length + " navn er med i trekningen." + (P.skip.size ? " " + P.skip.size + " er tatt ut fordi de ikke var her." : "");
  renderVis(c); renderUtdel(); renderPlan(); visSkjerm();
}
/* Hjulet på storskjermen før trekningen: en trekning uten vinner (widx -1). «forrige» er trekningen som sto der, og settes tilbake når hjulet tas bort. */
const visNaa = () => P.d.trekning?.widx === -1, visPremie = () => P.d.liste.find(p => p.id === $("w-premie").value)?.navn || "";
function visHjul(c) {
  const t = P.d.trekning, forrige = visNaa() ? t.forrige : t?.widx >= 0 ? t : null;
  P.visId = uid(); // ny id hver gang, så to admins som lagrer samtidig ikke får et hjul som er satt sammen av begge
  P.d.trekning = { id: P.visId, premie: visPremie(), kandidater: c, vinner: "", widx: -1, ny: true, ...(forrige ? { forrige } : {}) };
}
function skjulHjul() { P.d.trekning = P.d.trekning.forrige || null; renderPrem(); savePrem(true, true); }
/** Den som viste hjulet, får endringer i navn og premie rett på storskjermen. Andre må trykke på «Oppdater». */
function renderVis(c) {
  const t = P.d.trekning;
  let ulik = visNaa() && !lik([t.premie, t.kandidater], [visPremie(), c]);
  if (ulik && t.id === P.visId && !P.spinning && c.length > 1 && document.activeElement !== $("w-egen")) { visHjul(c); savePrem(false, true); ulik = false; }
  const vis = visNaa();
  $("w-vis").textContent = vis ? "Oppdater hjulet på storskjermen" : "Vis hjulet på storskjermen";
  $("w-vis").classList.toggle("hide", vis && !ulik); $("w-vis").disabled = P.spinning || !!P.pause;
  $("w-skjul").classList.toggle("hide", !vis);
  const snurrer = P.spinning && $("w-tv").checked;
  $("w-visnaa").classList.toggle("hide", !vis && !snurrer);
  $("w-visnaa").textContent = snurrer ? "Hjulet snurrer på storskjermen. Vinneren vises her etterpå." : vis ? "Hjulet med " + P.d.trekning.kandidater.length + " navn står på storskjermen og venter. " + (ulik ? "Valgene her er ikke de samme som på storskjermen." : "Trykk på «Snurr hjulet» når dere er klare.") : "";
}
/* Premieutdelingen: vinnere som er bestemt, vises én og én på storskjermen. Den ligger i «trekning» uten kandidater, så serveren sender den videre som den er:
   widx -2 = vinnerne kommer snart (premie = den første ut, uten vinner), -3 = vis vinneren, flere kommer, -4 = vis den siste vinneren.
   På premien er «valgt» haken i lista, og «delt» at vinneren er vist. */
const UT = { snart: -2, flere: -3, siste: -4 }, utNaa = () => [UT.snart, UT.flere].includes(P.d.trekning?.widx);
const erValgt = p => !!p.vinner && (p.valgt ?? !p.delt), utKo = () => P.d.liste.filter(erValgt);
/** Navnet slik storskjermen skal vise det. Serveren korter ned alt med mellomrom, så de byttes ut her og tilbake i tvUtdel(). Lag i turneringer beholder hele navnet. */
const utNavn = p => { const k = forkort([p.vinner])[0]; return (k !== p.vinner || p.kilde.startsWith("t:") ? k : kort(k)).replace(/\s+/g, "␣"); };
function utSett(widx, p) {
  for (const x of utKo()) x.vist = false; // ellers står vinnerne på lista på storskjermen før de er vist
  P.utId = uid();
  P.d.trekning = { id: P.utId, premie: p?.navn || "", kandidater: [], vinner: widx === UT.snart ? "" : utNavn(p), widx, ny: true };
}
function renderUtdel() {
  const l = P.d.liste.filter(p => p.vinner), ko = utKo(), t = P.d.trekning, aktiv = utNaa(), snart = t?.widx === UT.snart, neste = ko[0];
  if (snart && t.id === P.utId && t.premie !== (neste?.navn || "")) { utSett(UT.snart, neste); savePrem(false, true); }
  $("u-rows").innerHTML = l.length ? l.map(p => '<label class="chk"><input type="checkbox" data-u="' + esc(p.id) + '"' + (erValgt(p) ? " checked" : "") + "><span><b>" + esc(p.navn) + "</b> – " + esc(p.vinner) + (p.delt ? ' <span class="muted">(vist)</span>' : "") + "</span></label>").join("") : '<p class="empty">Ingen premier har fått en vinner ennå.</p>';
  $("u-snart").classList.toggle("hide", aktiv); $("u-snart").disabled = !ko.length || !!P.utVent;
  $("u-neste").disabled = !ko.length || !!P.utVent || P.spinning; $("u-neste").textContent = neste ? "Vis vinneren av " + neste.navn : "Vis vinneren";
  $("u-skjul").classList.toggle("hide", !aktiv);
  const apne = ko.filter(p => p.vist).length;
  $("u-status").textContent = P.utVent ? "Vinneren vises på storskjermen nå." :
    snart ? "Storskjermen sier at vinnerne kommer snart. " + (ko.length ? "Trykk på den røde knappen når dere er klare." : "Huk av for minst én vinner.") :
    aktiv ? "Vinneren står på storskjermen til du viser den neste eller tar den bort." :
    apne ? (apne === 1 ? "Én av vinnerne står" : apne + " av vinnerne står") + " allerede på lista på storskjermen, og tas bort derfra når du starter. Skal de være hemmelige til da, slår du av «Vis vinneren på storskjermen» på premien." : "";
}
$("u-rows").addEventListener("change", e => {
  const p = P.d.liste.find(x => x.id === e.target.dataset.u); if (!p) return;
  p.valgt = e.target.checked; if (p.valgt && utNaa()) p.vist = false;
  renderPrem(); savePrem(false, true);
  [...$("u-rows").querySelectorAll("input")].find(x => x.dataset.u === p.id)?.focus();
});
$("u-snart").addEventListener("click", () => { utSett(UT.snart, utKo()[0]); renderPrem(); savePrem(true, true); toast("Storskjermen viser det om noen sekunder."); });
$("u-neste").addEventListener("click", () => {
  const ko = utKo(), p = ko[0]; if (!p || P.utVent) return;
  utSett(ko.length > 1 ? UT.flere : UT.siste, p); p.valgt = false; p.delt = true;
  P.utVent = setTimeout(() => { P.utVent = null; if (P.d) renderPrem(); }, 16000); // storskjermen skal rekke å hente og vise den før neste
  renderPrem(); savePrem(true, true);
});
$("u-skjul").addEventListener("click", () => { P.d.trekning = null; renderPrem(); savePrem(true, true); });
$("w-vis").addEventListener("click", () => {
  const c = candidates(); if (c.length < 2) { toast("Det må være minst to navn i hjulet."); return; }
  $("w-tv").checked = true; visHjul(c); renderPrem(); savePrem(true, true); toast("Hjulet kommer på storskjermen om noen sekunder.");
});
$("w-skjul").addEventListener("click", skjulHjul);
$("w-tv").addEventListener("change", e => { if (!e.target.checked && visNaa() && !P.spinning) skjulHjul(); });
$("w-egen").addEventListener("blur", () => { if (P.d) renderPrem(); }); // ikke halvskrevne navn på storskjermen
$("p-add").addEventListener("submit", e => {
  e.preventDefault(); const n = $("p-navn").value.trim(); if (!n) return;
  P.d.liste.push({ id: uid(), navn: n.slice(0, 60), kilde: "hjul", vinner: "", vist: true }); $("p-navn").value = ""; renderPrem(); savePrem(true);
});
// Én premie per linje. «2 Gavekort» blir to premier.
$("p-bulk").addEventListener("submit", e => {
  e.preventDefault();
  for (const l of $("p-bulk-t").value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 60)) {
    const m = l.match(/^(\d{1,2})\s+(.+)$/);
    for (let i = 0; i < Math.min(20, m ? +m[1] || 1 : 1); i++) P.d.liste.push({ id: uid(), navn: (m ? m[2] : l).slice(0, 60), kilde: "hjul", vinner: "", vist: true });
  }
  $("p-bulk-t").value = ""; renderPrem(); savePrem(true);
});
$("p-rows").addEventListener("change", e => {
  const row = e.target.closest("[data-p]"), f = e.target.dataset.pf; if (!row || !f) return;
  const p = P.d.liste.find(x => x.id === row.dataset.p);
  if (f === "verdi") p.verdi = Math.max(0, +e.target.value || 0);
  else if (f === "vist") p.vist = e.target.checked; else if (f === "vinner") { p.vinner = e.target.value.trim().slice(0, 60); delete p.delt; delete p.valgt; }
  else { p.kilde = e.target.value; if (!p.kilde.startsWith("t:") && p.vinner && p.kilde === "hjul") p.vinner = ""; syncTour(); }
  renderPrem(); savePrem();
});
$("p-rows").addEventListener("click", async e => {
  if (e.target.dataset.pa !== "del") return;
  const p = P.d.liste.find(x => x.id === e.target.closest("[data-p]").dataset.p);
  if (!await ask("Slette " + p.navn + "?", "Premien og vinneren fjernes.")) return;
  P.d.liste = P.d.liste.filter(x => x !== p); renderPrem(); savePrem(true);
});
$("p-copy").addEventListener("click", () => copy($("p-link").value, "Lenken til storskjermen er kopiert."));
$("p-nylenke").addEventListener("click", async e => {
  if (!await ask("Lage ny lenke til storskjermen?", "Den gamle lenken slutter å virke. Åpne den nye på PC-en som er koblet til storskjermen.")) return;
  const b = $("p-nylenke"); b.disabled = true;
  try { S.adm.skjermKode = (await api("skjermNy", { kode: S.kode })).skjermKode; renderPrem(); toast("Den nye lenken er klar."); } catch (err) { toast(err.message); }
  b.disabled = false;
});
$("p-msave").addEventListener("click", () => {
  const min = +$("p-mtid").value;
  P.d.melding = medSlutt($("p-melding").value.trim().slice(0, 290), min); P.d.meldingMin = min; P.d.skjerm.mtid = P.d.melding ? naaTid() : 0; // serveren tar med 300 tegn, og slutten må få plass
  visBeskjed(); savePrem(true);
});
$("p-mclear").addEventListener("click", () => { $("p-melding").value = ""; P.d.melding = ""; P.d.skjerm.mtid = 0; visBeskjed(); savePrem(true); });
/* Planlagte beskjeder */
const minTekst = n => n < 60 ? n + " minutter" : n === 60 ? "1 time" : n / 60 + " timer";
/** Dagene i LANet, og i dag hvis det ikke har startet, så det går an å prøve. */
function planDager() {
  const e = S.ev || {}, idag = oslo(naaTid()).slice(0, 10), ut = [];
  if (e.fra) for (let t = Date.parse(e.fra + "T12:00:00Z"), slutt = Date.parse((e.til || e.fra) + "T12:00:00Z"); t <= slutt && ut.length < 10; t += 864e5) ut.push(new Date(t).toISOString().slice(0, 10));
  if (!ut.includes(idag)) ut.unshift(idag);
  return ut.filter(d => d >= idag);
}
function fyllDager(valgt) {
  const l = planDager(), idag = oslo(naaTid()).slice(0, 10); if (valgt && !l.includes(valgt)) l.unshift(valgt);
  const html = l.map(d => '<option value="' + d + '">' + esc(osloDag(d)) + (d === idag ? " (i dag)" : "") + "</option>").join(""), s = $("pl-dag");
  const for_ = valgt || s.value; if (s.dataset.html !== html) { s.innerHTML = html; s.dataset.html = html; }
  s.value = l.includes(for_) ? for_ : S.ev?.fra >= idag ? S.ev.fra : l[0];
}
function renderPlan() {
  const naa = naaTid(), l = [...P.d.skjerm.plan].sort((a, b) => a.tid - b.tid), vises = beskjedNaa(P.d.melding, P.d.skjerm, naa)?.plan;
  const status = p => p.id === vises ? "Vises nå, til kl. " + osloKl(p.tid + p.min * 6e4) : planVises(p, naa) ? "Venter bak en nyere beskjed" : p.tid > naa ? "Skal stå i " + minTekst(p.min) : "Er vist";
  const html = l.map(p => '<li class="' + (p.id === vises ? "naa" : p.tid + p.min * 6e4 <= naa ? "vist" : "") + '"><span><b>' + esc(osloDag(oslo(p.tid).slice(0, 10)).replace(/^./, c => c.toUpperCase())) + " kl. " + osloKl(p.tid) + "</b><br>" + esc(p.tekst) + '<br><small class="muted">' + status(p) + '</small></span><span class="actions"><button type="button" class="sm" data-pl="endre" data-id="' + esc(p.id) + '">Endre</button><button type="button" class="sm" data-pl="slett" data-id="' + esc(p.id) + '">Slett</button></span></li>').join("") || '<li class="muted">Ingen planlagte beskjeder ennå.</li>';
  if ($("pl-liste").dataset.html !== html) $("pl-liste").innerHTML = $("pl-liste").dataset.html = html;
  const igjen = l.filter(p => p.tid > naa), tekst = vises ? "Vises nå" : igjen.length ? igjen.length + " venter" + ", neste kl. " + osloKl(igjen[0].tid) : "Ingen";
  if ($("pl-t").textContent !== tekst) $("pl-t").textContent = tekst;
  $("pl-lagre").textContent = P.endrer ? "Lagre endringen" : "Legg til beskjeden"; $("pl-avbryt").classList.toggle("hide", !P.endrer);
}
function tomPlan() { P.endrer = null; $("pl-form").reset(); $("pl-msg").textContent = ""; fyllDager(); renderPlan(); }
$("pl-form").addEventListener("submit", e => {
  e.preventDefault(); const si = t => { $("pl-msg").textContent = t; }, sk = P.d.skjerm;
  const tekst = $("pl-tekst").value.replace(/\s+/g, " ").trim(), min = +$("pl-min").value, kl = $("pl-kl").value;
  if (!tekst) return si("Skriv beskjeden først.");
  if (!kl) return si("Velg klokkeslett.");
  const tid = osloMs($("pl-dag").value + "T" + kl);
  if (tid + min * 6e4 <= naaTid()) return si("Tidspunktet er passert. Velg et som kommer.");
  const gammel = sk.plan.find(p => p.id === P.endrer);
  if (!gammel && sk.plan.length >= MAKSPLAN) return si("Det er plass til " + MAKSPLAN + " beskjeder. Slett noen som er vist.");
  if (gammel) Object.assign(gammel, { tekst, tid, min }); else sk.plan.push({ id: uid(), tekst, tid, min });
  tomPlan(); visBeskjed(); savePrem(true);
});
$("pl-avbryt").addEventListener("click", tomPlan);
$("pl-liste").addEventListener("click", async e => {
  const { pl, id } = e.target.dataset, p = P.d?.skjerm.plan.find(x => x.id === id); if (!p) return;
  if (pl === "endre") {
    P.endrer = id; $("pl-tekst").value = p.tekst; fyllDager(oslo(p.tid).slice(0, 10)); $("pl-kl").value = osloKl(p.tid); $("pl-min").value = p.min;
    $("pl-msg").textContent = ""; renderPlan(); $("pl-tekst").focus(); return;
  }
  if (!await ask("Slette beskjeden?", "«" + p.tekst + "» kommer ikke på storskjermen.")) return;
  P.d.skjerm.plan = P.d.skjerm.plan.filter(x => x.id !== id); if (P.endrer === id) tomPlan(); else renderPlan(); savePrem(true);
});
/* Nedtellingen og avstemningen. Kjøres to ganger i sekundet, så tallene i admin følger storskjermen. */
function visSkjerm() {
  if (!P.d?.skjerm || $("t-prem").classList.contains("hide")) return;
  const naa = naaTid(), { ned, avst } = P.d.skjerm, sett = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  const gaar = ned && ned.til > naa, slutt = ned && !gaar && ned.til + NEDSLUTT > naa;
  sett("ne-t", gaar ? tvLeft(ned.til - naa) + " igjen" : slutt ? "Ferdig" : "Ikke i gang");
  sett("ne-status", gaar ? "Storskjermen viser «" + ned.tekst + " om " + tvLeft(ned.til - naa) + "». Den er ferdig kl. " + osloKl(ned.til) + "." : slutt ? "Storskjermen viser «" + ned.tekst + " nå!» i ett minutt." : "");
  $("ne-status").classList.toggle("hide", !gaar && !slutt); $("ne-stopp").classList.toggle("hide", !gaar && !slutt);
  sett("ne-start", gaar ? "Start på nytt" : "Start nedtellingen");
  const apen = !!S.avstemning?.spill.length, paa = avst && apen;
  sett("as-t", paa ? "Vises nå" : !apen ? "Avstemningen er stengt" : "Vises ikke");
  sett("as-status", paa ? "Avstemningen står på storskjermen til du tar den bort. Turneringer og premievinnere vises ikke der imens." : !apen ? "Åpne avstemningen i fanen Turnering, under «Stem på spill», først." : "");
  $("as-status").classList.toggle("hide", !paa && apen); $("as-vis").disabled = !apen; $("as-vis").classList.toggle("hide", paa); $("as-skjul").classList.toggle("hide", !paa);
  fyllDager(P.endrer ? $("pl-dag").value : ""); renderPlan();
}
$("ne-form").addEventListener("submit", e => {
  e.preventDefault(); const tekst = $("ne-tekst").value.replace(/\s+/g, " ").trim(), min = +$("ne-min").value;
  const feil = !tekst ? "Skriv hva dere teller ned til." : !(min >= 1 && min <= 180) ? "Velg mellom 1 og 180 minutter." : "";
  $("ne-msg").textContent = feil; if (feil) return;
  P.d.skjerm.ned = { id: uid(), tekst, til: Math.round(naaTid() + min * 6e4) }; visSkjerm(); savePrem(true, true); toast("Nedtellingen kommer på storskjermen om noen sekunder.");
});
$("ne-stopp").addEventListener("click", () => { P.d.skjerm.ned = null; visSkjerm(); savePrem(true, true); });
$("as-vis").addEventListener("click", () => { P.d.skjerm.avst = true; visSkjerm(); savePrem(true, true); toast("Avstemningen kommer på storskjermen om noen sekunder."); });
$("as-skjul").addEventListener("click", () => { P.d.skjerm.avst = false; visSkjerm(); savePrem(true, true); });
for (const id of ["w-kilde", "w-uten", "w-premie"]) $(id).addEventListener("change", () => { P.skip.clear(); P.noPrize = $("w-premie").value === ""; renderPrem(); });
$("w-egen").addEventListener("input", renderPrem);
async function spin() {
  if (P.spinning) return;
  const names = candidates();
  if (names.length < 2) { toast("Det må være minst to navn i hjulet."); return; }
  const rnd = new Uint32Array(1); crypto.getRandomValues(rnd);
  const idx = rnd[0] % names.length, vinner = names[idx], prem = P.d.liste.find(p => p.id === $("w-premie").value), tv = $("w-tv").checked;
  P.spinning = true; $("w-spin").disabled = true; $("w-again").classList.add("hide"); $("w-win").classList.add("hide");
  P.last = { vinner, prem: prem?.id || null };
  if (prem) { prem.vinner = vinner; delete prem.valgt; delete prem.delt; if (tv) { prem.vist = false; prem.delt = true; } } // vises trekningen på storskjermen, trenger ikke vinneren stå på lista der etterpå
  const venter = visNaa();
  if (tv) P.d.trekning = { id: uid(), premie: prem ? prem.navn : "", kandidater: names, vinner, widx: idx, ny: true };
  renderVis(names);
  const save = savePrem(true, true);
  await save;
  if (tv) await new Promise(r => setTimeout(r, venter ? 13000 : 18000)); // vinneren skal ikke stå her før hjulet har stoppet: tiden før storskjermen henter trekningen, og ni sekunder snurring
  P.spinning = false; $("w-spin").disabled = false;
  P.pause = true; setTimeout(() => { P.pause = false; if (P.d) renderPrem(); }, 5000); // storskjermen må rekke å hente trekningen før et nytt hjul tar plassen
  $("w-win").innerHTML = "Vinneren er<b>" + esc(vinner) + "</b>" + (prem ? '<span class="muted">' + esc(prem.navn) + "</span>" : "");
  $("w-win").classList.remove("hide"); $("w-again").classList.remove("hide");
  renderPrem();
}
$("w-spin").addEventListener("click", spin);
$("w-again").addEventListener("click", () => {
  const l = P.last; if (!l) return;
  P.skip.add(l.vinner);
  const p = P.d.liste.find(x => x.id === l.prem); if (p) p.vinner = "";
  renderPrem(); if (p) $("w-premie").value = p.id; spin();
});

/* =================== STORSKJERM =================== */
const TV = { on: false, hentet: 0, ventFra: 0, poll: null, fail: 0, slide: 0, slideT: 0, seen: null, sett: null, vist: "", ropt: new Set(), bytter: false, busy: false, agenda: "", qr: "" };
const hm = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
function timeline() {
  const e = S.ev || {}, days = parseAgenda(e.agenda);
  if (!days.length) return [];
  const base = e.fra ? new Date(e.fra + "T00:00:00") : null, out = [];
  const WD = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
  days.forEach(([dag, items], i) => {
    let d = base ? new Date(base.getFullYear(), base.getMonth(), base.getDate() + i) : null;
    if (!d) { const w = WD.indexOf(dag.toLowerCase().split(/\s/)[0]); if (w < 0) return; d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + ((w - d.getDay() + 7) % 7)); }
    let prev = -1, add = 0;
    for (const [tid, txt] of items) {
      const [h, m] = tid.split(/[–-]/)[0].trim().split(":").map(Number), min = h * 60 + m;
      if (min < prev) add = 1; prev = min;
      const at = new Date(d.getTime()); at.setDate(at.getDate() + add); at.setHours(h, m, 0, 0);
      out.push({ at, tid, txt, dag, i });
    }
  });
  return out;
}
const ropHtml = r => [["naa", "Spiller nå"], ["klar", "Gjør dere klare"]].filter(([k]) => r[k].length).map(([k, navn]) =>
  '<section class="rop-' + k + '"><h3>' + navn + "</h3>" + r[k].map(m => "<p><b>" + esc(m.a) + "</b> <i>mot</i> <b>" + esc(m.b) + "</b></p>").join("") + "</section>").join("");
const TVROW = 12; // premier per lysbilde
function tvSlides() {
  const s = [], pr = (S.prem?.liste || []).filter(p => !erSk(p));
  for (const t of S.tur || []) { const r = ropt(t); if (r) s.push({ id: "r" + t.id, h: "<h2>" + esc(t.navn) + "</h2>" + ropHtml(r) }); }
  // Er topp 3 vist, er turneringen ferdig på storskjermen.
  for (const t of S.tur || []) if (!t.topp3 || !topp3(t)) { const v = apenTur(t); s.push({ id: "t" + t.id, h: "<h2>" + esc(t.navn) + '</h2><p class="tv-sub">' + v.sub + "</p>" + v.html }); }
  for (let i = 0; i < pr.length; i += TVROW) {
    const l = pr.slice(i, i + TVROW);
    s.push({ id: "p" + i, h: '<h2>Premievinnere</h2><ul class="tv-prizes' + (l.length > 6 ? " many" : "") + '">' + l.map(p => "<li><span>" + esc(p.navn) + "</span><b>" + esc(p.vinner) + "</b></li>").join("") + "</ul>" });
  }
  return s;
}
/** Logoen, så turneringer og premievinnere etter tur (15 sekunder på hver). Innholdet skaleres så alt får plass. */
function tvSlide() {
  if (TV.bytter || TV.busy) return; // midt i et bytte, eller dekket av hjulet eller topp 3
  const sl = tvSlides(), n = sl.length + 1, box = $("tv-slide"), fit = $("tv-fit");
  if (Date.now() - TV.slideT > 15000) { TV.slide++; TV.slideT = Date.now(); }
  const s = sl[TV.slide % n - 1], id = s?.id || "", key = id && s.h + innerWidth + "x" + innerHeight + "x" + box.parentElement.clientHeight; // feltet under blir høyere når det kommer en beskjed
  if (fit.dataset.h === key && TV.vist === id) return;
  const for_ = TV.vist, vis = () => {
    TV.bytter = false; TV.vist = id; fit.dataset.h = key;
    box.classList.remove("ut"); fit.classList.remove("ut"); box.classList.toggle("hide", !id);
    if (!id) return;
    const nytt = for_ !== id, deler = () => [...fit.querySelectorAll(".b-slot,.b-champ,tbody tr,.tv-prizes li")], gamle = nytt ? [] : deler().map(x => x.outerHTML.replace(" ny", ""));
    fit.classList.toggle("inn", nytt);
    if (nytt || fit.dataset.html !== s.h) {
      fit.innerHTML = s.h; fit.dataset.html = s.h;
      if (!nytt) deler().forEach((x, i) => { if (x.outerHTML !== gamle[i]) x.classList.add("ny"); }); // resultatet som kom, lyser opp
    }
    fit.style.zoom = 1;
    fit.style.zoom = Math.min(box.clientWidth * .92 / fit.offsetWidth, box.clientHeight * .9 / fit.offsetHeight, innerWidth / 640);
  };
  if (!for_ || for_ === id) return vis();
  // Det som står der, toner ut først. Er det logoen som kommer, blir hele ruta borte.
  TV.bytter = true; (id ? fit : box).classList.add("ut"); setTimeout(vis, 700);
}
/** Tilbake til logoen med en gang, og 15 sekunder til neste. */
function tvTilLogo() { TV.slide = 0; TV.slideT = Date.now(); TV.vist = ""; $("tv-fit").dataset.h = ""; $("tv-slide").classList.add("hide"); }
function tvLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), t = Math.floor(s / 3600), p = x => String(x).padStart(2, "0");
  if (t >= 48) return Math.floor(t / 24) + " dager";
  return (t ? t + ":" + p(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ":" + p(s % 60);
}
/** Dagens program, med punktet som pågår uthevet. Er det ikke plass til alt, faller de eldste bort først. */
function tvAgenda(tl, ci, now) {
  const cur = tl[ci], nxt = tl[ci + 1], idag = d => d && d.at.toDateString() === now.toDateString();
  const day = (idag(nxt) ? nxt : cur || nxt)?.dag, list = tl.filter(x => x.dag === day);
  $("tv-agenda").classList.toggle("hide", !list.length);
  const key = JSON.stringify([list.map(x => [x.tid, x.txt]), list.indexOf(cur), innerWidth, $("tv-agenda").clientHeight]);
  if (TV.agenda === key) return;
  TV.agenda = key;
  if (!list.length) return;
  $("tv-day").textContent = list.some(idag) ? "Program i dag" : "Program " + day.toLowerCase();
  const ol = $("tv-list");
  ol.classList.toggle("wide", list.some(x => x.tid.length > 5));
  ol.innerHTML = list.map(x => '<li class="' + (x === cur ? "now" : x.at <= now ? "past" : "") + '"><b>' + esc(x.tid) + "</b><span>" + esc(x.txt) + "</span></li>").join("");
  while (ol.scrollHeight > ol.clientHeight + 1 && ol.children.length > 1) (ol.firstElementChild.className === "past" ? ol.firstElementChild : ol.lastElementChild).remove();
}
async function tvQr(url) {
  if (TV.qr === url) return;
  TV.qr = $("tv-qr").dataset.url = url;
  try {
    await lastScript("vendor/qrcode.js");
    const q = window.qrcode(0, "M"); q.addData(url); q.make();
    if (TV.qr === url) $("tv-qr").innerHTML = q.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
  } catch { TV.qr = ""; }
}
function renderTv() {
  if (!TV.on || !S.ev) return;
  const now = new Date(Date.now() + (S.skew || 0)), e = S.ev, ph = phase(), none = ph === "ingen" || S.sperret, pr = S.sperret ? {} : S.prem || {};
  tvDraw(now); tvTopp(now); tvRop(now);
  const show = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; $(id).classList.toggle("hide", !t); };
  $("tv").classList.toggle("none", none);
  $("tv-name").textContent = S.sperret ? "Storskjermen" : e.navn || "AFK LAN";
  $("tv-name").classList.toggle("long", (e.navn || "").length > 26);
  const sk = lesSk(pr.liste?.find(erSk)), msg = beskjedNaa(pr.melding, sk, +now)?.tekst || "", ned = !none && sk.ned && +now < sk.ned.til + NEDSLUTT ? sk.ned : null, ny = msg && $("tv-msg").textContent !== msg;
  // En beskjed fra admin får hele feltet i gult og stor skrift, som blir mindre når teksten er lang
  const felt = $("tv-text"); $("tv-hero").classList.toggle("beskjed", !!msg || !!ned); felt.classList.toggle("begge", !!msg && !!ned);
  const igjen = ned ? ned.til - now : 0, nt = !ned ? "" : igjen > 0 ? ned.tekst + " om" : ned.tekst + " nå!", nk = igjen > 0 ? tvLeft(igjen) : "";
  $("tv-ned").classList.toggle("hide", !ned); $("tv-ned").classList.toggle("naa", !!ned && igjen <= 0); $("tv-ned").classList.toggle("snart", igjen > 0 && igjen <= 10000);
  if ($("tv-nedt").textContent !== nt) $("tv-nedt").textContent = nt; if ($("tv-nedk").textContent !== nk) $("tv-nedk").textContent = nk;
  $("tv-msg").classList.toggle("middels", msg.length > 45 && msg.length <= 110); $("tv-msg").classList.toggle("lang", msg.length > 110);
  if (ny) { felt.classList.remove("ny"); void felt.offsetWidth; felt.classList.add("ny"); }
  show("tv-msg", S.sperret ? "Åpne lenken til storskjermen fra admin." : msg || (none ? "Ingen LAN akkurat nå. Følg med for neste LAN!" : ""));
  if (none) { tvTilLogo(); $("tv-stem").classList.add("hide"); return; }

  const tl = timeline(); let ci = -1; tl.forEach((x, i) => { if (x.at <= now) ci = i; });
  const nxt = tl[ci + 1], start = tl[0]?.at || at(e.fra);
  let label = "", val = hm(now), txt = false;
  if (now < start) { label = "Starter om"; val = tvLeft(start - now); }
  else if (nxt) { label = nxt.txt + " om"; val = tvLeft(nxt.at - now); }
  else if (tl.length) { val = "Takk for denne gang!"; txt = true; }
  $("tv-time").textContent = now.toLocaleDateString("nb-NO", { weekday: "long" }) + (val === hm(now) ? "" : " " + hm(now));
  $("tv-clabel").textContent = label; $("tv-clock").textContent = val; $("tv-clock").className = txt ? "text" : "";
  const meld = ph === "kommer" && S.status === "apen", n = S.antall || 0;
  const stem = sk.avst && S.avstemning?.spill.length ? S.avstemning.spill : null, under = stem ? "Skann og stem på spill!" : window.AFK_N?.skjermQr(); // mens LANet varer, er alle påmeldt
  $("tv-jtext").textContent = under || (meld ? "Skann og meld deg på!" : "Skann og følg med!");
  $("tv-count").textContent = n === 1 ? "1 påmeldt" : n + " påmeldte";
  tvQr(AFK_RUTE.url(under ? "min" : meld ? "pamelding" : ""));
  tvAgenda(tl, ci, now); // etter klokken, som avgjør hvor mye plass programmet får
  tvStem(stem); if (!stem) tvSlide();
}

const TVSTEM = 10; // så mange spill får plass
/** Avstemningen: én rad per spill. Radene beholdes når tallene endres, så stolpene vokser og bytter plass. */
function tvStem(spill) {
  const boks = $("tv-stem"), ol = $("tv-stemmer");
  if (!spill) { if (!boks.classList.contains("hide")) { boks.classList.add("hide"); ol.innerHTML = ""; tvTilLogo(); } return; }
  if (boks.classList.contains("hide")) { tvTilLogo(); boks.classList.remove("hide"); }
  const l = spill.map((x, i) => ({ ...x, i })).sort((a, b) => b.s - a.s || b.t - a.t || a.i - b.i).slice(0, TVSTEM), maks = Math.max(5, ...l.map(x => Math.max(x.s, x.t)));
  boks.style.setProperty("--n", l.length);
  const rader = new Map([...ol.children].map(li => [li.dataset.id, li]));
  l.forEach((x, nr) => {
    let li = rader.get(x.id); rader.delete(x.id);
    if (!li) { li = document.createElement("li"); li.dataset.id = x.id; li.innerHTML = '<b></b><span class="s"><i></i><em></em></span><span class="t"><i></i><em></em></span>'; li.style.setProperty("--nr", nr); ol.append(li); void li.offsetWidth; }
    li.style.setProperty("--nr", nr); if (li.firstChild.textContent !== x.navn) li.firstChild.textContent = x.navn;
    for (const k of ["s", "t"]) { const r = li.querySelector("." + k); r.style.setProperty("--v", x[k] / maks); if (r.lastChild.textContent !== String(x[k])) r.lastChild.textContent = x[k]; }
  });
  for (const li of rader.values()) li.remove();
  const flere = spill.length > TVSTEM ? "De " + TVSTEM + " med flest stemmer av " + spill.length : ""; if ($("tv-stemflere").textContent !== flere) $("tv-stemflere").textContent = flere;
}

/* Trekningen: vinneren er alltid trukket på forhånd, hjulet snurrer bare frem til den. */
const TVCOL = ["#c8202b", "#f59e0b", "#0e9f9a", "#6d5dfc", "#7a141b", "#ef7d1a", "#2f80ed", "#16a34a"];
const tvLogo = new Image(); tvLogo.src = "afk-logo.png";
/** Tegner feltene én gang, så animasjonen bare trenger å rotere bildet. */
function tvWheelImg(names, W) {
  const cv = document.createElement("canvas"), c = cv.getContext("2d"), R = W * .45, seg = 2 * Math.PI / names.length;
  cv.width = cv.height = W; c.translate(W / 2, W / 2);
  names.forEach((name, i) => {
    let col = TVCOL[i % 8]; if (i && i === names.length - 1 && i % 8 === 0) col = TVCOL[2]; // ikke samme farge som nabofeltet
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, i * seg, (i + 1) * seg); c.closePath();
    c.fillStyle = col; c.fill(); c.strokeStyle = "#ffffff55"; c.lineWidth = Math.max(1, W / 500); c.stroke();
  });
  c.textAlign = "right"; c.textBaseline = "middle"; c.lineJoin = "round";
  names.forEach((name, i) => {
    const p = hjulNavn(c, name, seg, { ute: R * .93, inne: R * .2, maks: R * .13, min: W / 90, vekt: 800 });
    if (!p) return;
    const { t, fs } = p;
    c.save(); c.rotate((i + .5) * seg); c.font = "800 " + fs + "px Inter, sans-serif";
    c.lineWidth = fs / 6; c.strokeStyle = "#00000066"; c.strokeText(t, R * .93, 0); c.fillStyle = "#fff"; c.fillText(t, R * .93, 0); c.restore();
  });
  return cv;
}
function tvWheel(cv, img, rot, lights, win, seg, now) {
  const c = cv.getContext("2d"), W = cv.width, R = W * .45;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W); c.translate(W / 2, W / 2);
  const ring = (r, a = 0, b = 2 * Math.PI) => { c.beginPath(); c.arc(0, 0, r, a, b); };
  ring(R * 1.07); c.fillStyle = "#120b0b"; c.fill(); c.strokeStyle = "#ffd166"; c.lineWidth = W / 160; c.stroke();
  c.save(); c.rotate(rot); c.drawImage(img, -W / 2, -W / 2);
  if (win >= 0) {
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, win * seg, (win + 1) * seg); c.closePath();
    c.fillStyle = "rgba(255,255,255," + (.25 + .25 * Math.sin(now / 120)) + ")"; c.fill(); c.lineWidth = W / 120; c.strokeStyle = "#ffd166"; c.stroke();
  }
  c.restore();
  for (let i = 0; i < 28; i++) {
    const a = i / 14 * Math.PI;
    c.beginPath(); c.arc(Math.cos(a) * R * 1.035, Math.sin(a) * R * 1.035, W / 140, 0, 2 * Math.PI); c.fillStyle = (i + lights) % 2 ? "#ffd16655" : "#fff7d6"; c.fill();
  }
  ring(R * .17); c.fillStyle = "#1c1010"; c.fill(); c.lineWidth = W / 90; c.strokeStyle = TVCOL[0]; c.stroke();
  if (tvLogo.naturalWidth) { const w = R * .25, h = w * tvLogo.naturalHeight / tvLogo.naturalWidth; c.drawImage(tvLogo, -w / 2, -h / 2, w, h); }
  c.beginPath(); c.moveTo(-W / 22, -R * 1.1); c.lineTo(W / 22, -R * 1.1); c.lineTo(0, -R * 1.1 + W / 13); c.closePath();
  c.fillStyle = "#ffd166"; c.fill(); c.lineWidth = W / 300; c.strokeStyle = "#7a5600"; c.stroke();
}
function tvConfetti() {
  const cv = $("tv-confetti"), c = cv.getContext("2d"), W = cv.width = innerWidth, H = cv.height = innerHeight, col = [...TVCOL, "#ffd166", "#ffffff"], rnd = k => (Math.random() - .5) * k;
  const l = Array.from({ length: 160 }, (_, i) => ({ x: W / 2 + rnd(W * .3), y: H * .45, vx: rnd(18), vy: -Math.random() * 18 - 6, r: Math.random() * 6 + 4, a: rnd(6), va: rnd(.3), c: col[i % col.length] }));
  const t0 = performance.now();
  requestAnimationFrame(function step(now) {
    c.clearRect(0, 0, W, H);
    if (now - t0 > 4000) return;
    for (const p of l) { p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.c; c.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); c.restore(); }
    requestAnimationFrame(step);
  });
}
/** Premien, antallet navn og feltene i hjulet, likt før og under trekningen. */
function tvOppsett(t) {
  const cv = $("tv-canvas"), h = $("tv-wprem");
  h.textContent = t.premie || "Hvem blir trukket ut?";
  h.style.fontSize = "min(clamp(30px,4.6vw,90px)," + (40 / Math.max(...h.textContent.split(/\s+/).map(w => w.length))).toFixed(1) + "vw)"; // lange ord skal ikke deles
  $("tv-wcat").textContent = t.kandidater.length + " navn i hjulet";
  cv.width = cv.height = Math.round((cv.clientWidth || 600) * Math.min(2, devicePixelRatio || 1));
  return tvWheelImg(t.kandidater, cv.width);
}
const tvSkrift = () => document.fonts?.load("800 20px Inter").catch(() => {});
/** Hent oftere det første kvarteret, så det skjer noe raskt når admin trykker. */
function tvOftere() { if (Date.now() - TV.hentet > 3000 && Date.now() - (TV.ventFra ||= Date.now()) < 9e5) tvPoll(); }
/** Før trekningen: hjulet går sakte rundt til admin snurrer det. Tegnes på nytt når navnene, premien eller størrelsen på skjermen endres. */
async function tvVent(t) {
  const ov = $("tv-wheel"), cv = $("tv-canvas");
  ov.classList.remove("hide", "won"); ov.classList.add("vent");
  const key = JSON.stringify([t.premie, t.kandidater, cv.clientWidth, devicePixelRatio]);
  tvOftere();
  if (TV.vent?.key === key) return;
  const v = TV.vent = { key, rot: TV.vent?.rot || 0 };
  $("tv-won").textContent = "Trekningen starter snart";
  await tvSkrift(); if (TV.vent !== v) return;
  const img = tvOppsett(t); let sist = performance.now();
  requestAnimationFrame(function step(ts) {
    if (TV.vent !== v) return;
    v.rot = (v.rot + Math.min(100, Math.max(0, ts - sist)) * .00015) % (2 * Math.PI); sist = ts;
    tvWheel(cv, img, v.rot, Math.floor(ts / 600), -1, 0, ts);
    requestAnimationFrame(step);
  });
}
async function tvDraw(now) {
  const t = S.prem?.trekning;
  if (TV.busy) return;
  tvUtdel(t?.widx < -1 && t.id !== TV.utVist ? t : null, now);
  if (t?.widx < -1) { TV.vent = null; $("tv-wheel").classList.add("hide"); return; }
  if (t?.widx < 0 && t.kandidater?.length) { tvVent(t); return; }
  const vent = TV.vent; TV.vent = null; TV.ventFra = 0;
  if (vent) $("tv-wheel").classList.add("hide"); // vises igjen under hvis det er trukket
  if (!t || !t.kandidater?.length) return;
  if (TV.seen === null) { TV.seen = now - t.tid > 90000 ? t.id : ""; }
  if (t.id === TV.seen) return;
  TV.seen = t.id; TV.busy = true;
  const ov = $("tv-wheel"), cv = $("tv-canvas"), names = t.kandidater, seg = 2 * Math.PI / names.length, idx = Math.min(t.widx, names.length - 1);
  ov.classList.remove("hide", "won", "vent"); $("tv-won").textContent = "";
  $("tv-wwin").textContent = t.vinner;
  await tvSkrift();
  const img = tvOppsett(t), ms = 9000, t0 = performance.now(), wait = vent ? 0 : 800, fra = vent?.rot || 0; // står hjulet der fra før, snurrer det videre derfra
  const to = -Math.PI / 2 - (idx + .2 + Math.random() * .6) * seg + 2 * Math.PI * 9;
  let done = false;
  const stop = () => { if (done) return; done = true; ov.classList.add("won"); $("tv-won").textContent = "🏆 " + t.vinner; tvConfetti(); };
  requestAnimationFrame(function step(ts) {
    if (!TV.busy) return;
    const k = Math.min(1, Math.max(0, (ts - t0 - wait) / ms));
    tvWheel(cv, img, fra + (to - fra) * (1 - Math.pow(1 - k, 4)), Math.floor(ts / (k > 0 && k < .8 ? 90 : 300)), k < 1 ? -1 : idx, seg, ts);
    if (k === 1) stop();
    requestAnimationFrame(step);
  });
  setTimeout(() => { stop(); setTimeout(() => { ov.classList.add("hide"); TV.busy = false; renderTv(); }, tvIgjen("hjul", t.tid, 10000)); }, wait + ms + 300);
}
/** Premieutdelingen: sier at vinnerne kommer, og viser dem én og én med litt spenning først. Kodene i widx står ved UT. */
function tvUtdel(t, now) {
  const ov = $("tv-utdel");
  if (!t) {
    if (!TV.ut) return;
    TV.ut = ""; TV.ventFra = 0; tvTilLogo(); ov.classList.add("ut"); setTimeout(() => { if (!TV.ut) ov.classList.add("hide"); }, 900);
    return;
  }
  const snart = t.widx === UT.snart, siste = t.widx === UT.siste, key = snart ? "snart" + t.premie : t.id, gammel = now - t.tid > 90000;
  if (!siste) tvOftere();
  if (TV.ut === key) return;
  if (siste && gammel) { TV.utVist = t.id; tvUtdel(null); return; }
  TV.ut = key; TV.ventFra = 0;
  const si = x => { $("tv-usier").textContent = x; }, h = $("tv-uprem"), n = $("tv-unavn"), passer = (el, stor, vw) => { el.style.fontSize = "min(" + stor + "," + (vw / Math.max(...el.textContent.split(/\s+/).map(w => w.length))).toFixed(1) + "vw)"; }; // lange ord skal ikke deles
  ov.className = "tv-utdel " + (snart ? "snart" : "");
  h.textContent = snart ? "Snart viser vi vinnerne" : t.premie; passer(h, "clamp(30px,5vw,96px)", 110);
  n.textContent = snart ? "" : t.vinner.replaceAll("␣", " "); passer(n, "clamp(34px,6.4vw,124px)", 100);
  if (snart) { si(t.premie ? "Først ut: " + t.premie : "Følg med!"); return; }
  const apne = () => { ov.classList.remove("spent"); ov.classList.add("apen"); si("Gratulerer!"); };
  if (gammel) { apne(); return; } // siden er lastet på nytt mens vinneren står der
  TV.busy = true; si("Hvem har vunnet?");
  setTimeout(() => { ov.classList.add("spent"); si("Og vinneren er …"); }, 2500);
  setTimeout(() => { apne(); tvConfetti(); }, 7500);
  setTimeout(() => { TV.busy = false; if (siste) TV.utVist = t.id; renderTv(); }, siste ? tvIgjen("utdel", t.tid, 17500) : 9500);
}
/** Topp 3 i en turnering: 3. plass, 2. plass, en liten pause og så vinneren. */
function tvTopp(now) {
  if (TV.busy || S.sperret) return;
  const t = (S.tur || []).filter(t => t.topp3).sort((a, b) => b.topp3.tid - a.topp3.tid)[0];
  if (TV.sett === null) TV.sett = t && now - t.topp3.tid > 90000 ? t.topp3.id : "";
  if (!t || t.topp3.id === TV.sett) return;
  TV.sett = t.topp3.id;
  const p = topp3(t); if (!p) return;
  TV.busy = true;
  const ov = $("tv-topp"), navn = [...ov.querySelectorAll(".tv-pnavn")];
  $("tv-tnavn").textContent = t.navn; ov.className = "tv-topp maal";
  for (const n of [1, 2, 3]) {
    const d = ov.querySelector(".p" + n); d.classList.toggle("tom", !p[n - 1].length);
    d.querySelector(".tv-pnavn").innerHTML = p[n - 1].map(x => "<span>" + esc(x) + "</span>").join("");
  }
  // Lange navn og delte plasser: gjør teksten mindre til alt får plass uten å dele ord
  for (let f = 1; f > .25; f -= .05) {
    ov.style.setProperty("--f", f.toFixed(2));
    if (ov.scrollHeight <= ov.clientHeight && navn.every(x => x.scrollWidth <= x.clientWidth)) break;
  }
  ov.classList.remove("maal");
  const steg = (k, tekst, ms) => setTimeout(() => { ov.classList.add(k); $("tv-tsier").textContent = tekst; }, ms);
  $("tv-tsier").textContent = "Her kommer de beste";
  if (p[2].length) steg("vis3", p[2].length > 1 ? "Delt 3. plass" : "3. plass", TOPPTID.tre);
  if (p[1].length) steg("vis2", p[1].length > 1 ? "Delt 2. plass" : "2. plass", TOPPTID.to);
  steg("spent", p[0].length > 1 ? "Og vinnerne er …" : "Og vinneren er …", TOPPTID.spenning);
  setTimeout(() => ov.classList.add("opp"), TOPPTID.opp); // pallplass 1 kommer rett før vinneren
  steg("vis1", p[0].length > 1 ? "Vi har flere vinnere!" : "Gratulerer!", TOPPTID.en);
  setTimeout(tvConfetti, TOPPTID.en);
  const slutt = tvIgjen("topp", t.topp3.tid, TOPPTID.en + 10000);
  setTimeout(() => { tvTilLogo(); ov.classList.add("ut"); }, slutt);
  setTimeout(() => { ov.classList.add("hide"); TV.busy = false; renderTv(); }, slutt + 900);
}
/** Oppropet: hvem som spiller nå, og hvem som må gjøre seg klare. Fyller skjermen i et halvt minutt, og står så blant bildene som vises etter tur. */
const ROPTID = 30000;
function tvRop(now) {
  if (TV.busy || S.sperret) return;
  const t = (S.tur || []).filter(t => t.rop && !TV.ropt.has(t.rop.id) && now - t.rop.tid < 90000).sort((a, b) => a.rop.tid - b.rop.tid)[0], r = t && ropt(t);
  if (!t) return;
  TV.ropt.add(t.rop.id); if (!r) return;
  TV.busy = true;
  const ov = $("tv-rop"), inn = $("tv-rinn");
  $("tv-rnavn").textContent = t.navn; inn.innerHTML = ropHtml(r); ov.className = "tv-rop"; ov.classList.toggle("mange", r.naa.length + r.klar.length > 3);
  // Lange navn og mange kamper: gjør teksten mindre til alt får plass
  for (let f = 1; f > .25; f -= .05) { ov.style.setProperty("--f", f.toFixed(2)); if (ov.scrollHeight <= ov.clientHeight && inn.scrollWidth <= inn.clientWidth) break; }
  const slutt = Math.max(15000, t.rop.tid + ROPTID - naaTid());
  setTimeout(() => { tvTilLogo(); ov.classList.add("ut"); }, slutt);
  setTimeout(() => { ov.classList.add("hide"); TV.busy = false; renderTv(); }, slutt + 900);
}
async function tvPoll() {
  if (TV.henter) return; TV.henter = true; TV.hentet = Date.now(); // et tregt svar skal ikke komme etter et nyere
  try { const j = await window.AFK.hentAapent(); TV.fail = 0; window.AFK_apply?.(j); } catch { TV.fail++; }
  TV.henter = false;
  $("tv-off").classList.toggle("hide", TV.fail < 2);
}
function tvMode() {
  const on = location.hash === "#skjerm";
  if (on === TV.on) return; TV.on = on;
  clearInterval(TV.poll); clearInterval(TV.tick);
  if (on) { if (!TV.busy) TV.seen = TV.sett = null; TV.fail = 0; TV.slide = 0; TV.slideT = Date.now(); TV.poll = setInterval(tvPoll, 8000); TV.tick = setInterval(renderTv, 1000); renderTv(); }
}
addEventListener("hashchange", tvMode);
// Trykk hvor som helst går inn i fullskjerm. Bare knappen går ut igjen. Fullskjerm med F11 kan bare avsluttes med F11.
const tvF11 = matchMedia("(display-mode: fullscreen)"), tvFull = () => !!document.fullscreenElement || tvF11.matches;
let tvRo = 0, tvMus = "";
/** I fullskjerm forsvinner knappen og musepekeren etter tre sekunder i ro. */
function tvVak() {
  $("v-skjerm").classList.remove("ro"); clearTimeout(tvRo);
  if (tvFull()) tvRo = setTimeout(() => $("v-skjerm").classList.add("ro"), 3000);
}
function tvKnapp() {
  $("tv-fs").textContent = document.fullscreenElement ? "Avslutt fullskjerm" : tvF11.matches ? "Trykk F11 for å avslutte fullskjerm" : "Fullskjerm";
  tvVak();
}
$("v-skjerm").addEventListener("click", e => {
  const tips = () => { $("tv-fs").textContent = "Trykk F11 for fullskjerm"; }, el = document.documentElement;
  if (document.fullscreenElement) { if (e.target.id === "tv-fs") document.exitFullscreen().catch(() => {}); }
  else if (!tvF11.matches) { if (el.requestFullscreen) el.requestFullscreen().catch(tips); else tips(); }
  TV.vaken = true; holdVaken();
});
document.addEventListener("pointermove", e => { // nettleseren kan melde om bevegelse selv om musa står stille
  const her = e.screenX + "," + e.screenY; if (her !== tvMus) { tvMus = her; tvVak(); }
});
for (const t of ["pointerdown", "keydown"]) document.addEventListener(t, tvVak);
document.addEventListener("fullscreenchange", tvKnapp); tvF11.addEventListener?.("change", tvKnapp); tvKnapp();
// Nettleseren slipper skjermen når fanen skjules, så den må holdes våken på nytt når den vises igjen
function holdVaken() { if (TV.on && TV.vaken && !document.hidden) navigator.wakeLock?.request("screen").catch(() => {}); }
document.addEventListener("visibilitychange", holdVaken);

/* =================== Offentlig visning =================== */
let pubHtml = null;
function renderPublic() {
  const L = S.tur || [];
  $("tile-tur").classList.toggle("hide", window.AFK.phase() === "ingen" || !!window.AFK.ferdigLan() || !L.length && !(S.harTur && !S.inne)); $("pub-tur").classList.toggle("hide", !S.inne);
  $("former").classList.toggle("hide", !S.inne);
  const boks = $("pub-tur"), html = L.length ? L.map(t => { const v = apenTur(t); return '<div class="panel"><h3>' + esc(t.navn) + '</h3><p class="muted" style="margin-top:0">' + v.sub + "</p>" + v.html + formFold(form(t), "Slik fungerer " + form(t).navn.toLowerCase(), t.id) + "</div>"; }).join("") : '<p class="empty">Ingen turneringer ennå.</p>';
  if (html === pubHtml) return;
  const apne = [...boks.querySelectorAll("details[open]")].map(d => d.dataset.f); // forklaringen skal ikke lukke seg når det kommer nye resultater
  boks.innerHTML = pubHtml = html; for (const d of boks.querySelectorAll("details")) d.open = apne.includes(d.dataset.f);
}

// Last data når admin åpner fanene
document.querySelector(".admin-nav").addEventListener("click", e => {
  const t = e.target.closest("[data-t]")?.dataset.t;
  if (t === "bord") { if (!B.dirty) hentFane("t-bord", loadBord); else setTimeout(renderBord); }
  if (t === "turn") hentFane("t-turn", loadTur);
  if (t === "prem") hentFane("t-prem", loadPrem);
});
addEventListener("beforeunload", e => { if (B.dirty || turLager.ulagret() || premLager.ulagret()) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("afk-ut", () => { B.dirty = false; turLager.glem(); premLager.glem(); });
/** Fyller ut skjemaet for ny turnering med dem som har meldt seg på (docs/mer.js). */
function brukNavn(navn, names) {
  T.cur = null; renderTur(); $("tu-navn").value = navn; $("tu-names").value = names.join("\n");
  $("tu-new").scrollIntoView({ behavior: "smooth" }); toast("Skjemaet er fylt ut. Velg type, og trykk «Lag turnering».");
}
window.AFK_T = { hentFane, lagrer, slaSammen, forkort, plass, brukNavn, uid, timeline, glem() { turLager.glem(); premLager.glem(); }, renderPublic: () => { renderPublic(); renderTv(); } };
renderPublic(); tvMode();
})();
