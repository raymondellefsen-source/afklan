// Bordoppsett og turneringer (admin), og visning av publiserte turneringer.
(() => {
const { celle, api, S, $, esc, toast, ask, copy, parseAgenda, phase, at, lastScript, kort } = window.AFK;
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
const T = { list: null, cur: null };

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

/** Setter vinneren i en kamp, og fjerner resultatene i senere kamper som nå har andre spillere. Ellers arver den nye vinneren seire den ikke har spilt. */
function settVinner(t, id, s) {
  const for_ = bracket(t).rounds.flat(); let fjernet = 0;
  if (t.res[id] === s) delete t.res[id]; else t.res[id] = s;
  for (let r = 1; ; r++) {
    const ms = bracket(t).rounds[r]; if (!ms) return fjernet;
    for (const m of ms) { const f = for_.find(x => x.id === m.id); if (m.res != null && (m.a !== f.a || m.b !== f.b)) { delete t.res[m.id]; fjernet++; } }
  }
}

function table(t) {
  const rows = t.names.map((n, i) => ({ i, n, k: 0, v: 0, u: 0, t: 0, p: 0 }));
  for (let i = 0; i < t.names.length; i++) for (let j = i + 1; j < t.names.length; j++) {
    const r = t.res[i + "-" + j]; if (!r) continue;
    const A = rows[i], Bn = rows[j]; A.k++; Bn.k++;
    if (r === "u") { A.u++; Bn.u++; A.p++; Bn.p++; }
    else { const [w, l] = r === "a" ? [A, Bn] : [Bn, A]; w.v++; w.p += 3; l.t++; }
  }
  return rows.sort((a, b) => b.p - a.p || b.v - a.v || a.t - b.t || a.n.localeCompare(b.n, "no"));
}

/* ---------- Topp 3 på storskjermen ---------- */
const TOPPTID = { tre: 1500, to: 5000, spenning: 8500, opp: 11200, en: 13000 }; // når plassene vises, i ms fra visningen starter
const tapere = t => t.type === "utslag" ? (bracket(t).rounds.at(-2) || []).map(m => m.w == null ? null : m.w === m.a ? m.b : m.a).filter(n => n != null) : [];
/** Navnene på 1., 2. og 3. plass, eller null til alt er spilt. Er to like gode, deler de plassen. */
function topp3(t) {
  if (t.type === "utslag") {
    const { rounds, champ } = bracket(t); if (!champ) return null;
    const f = rounds.at(-1)[0], to = f.a === champ ? f.b : f.a, tre = tapere(t);
    return [[champ], to ? [to] : [], tre.includes(t.bronse) ? [t.bronse] : tre];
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
setInterval(() => { if (S.kode) visBorte(); }, 500);
/** Turneringen slik deltakerne og storskjermen ser den. Er vinneren hemmelig, vises den først når topp 3 er vist. */
function apenTur(t) {
  const type = t.type === "utslag" ? "Utslag" : "Gruppespill";
  if (!t.hemmelig || t.topp3 && naaTid() > t.topp3.tid + 30000 || !topp3(t)) return { sub: type, html: tourHtml(t, false) };
  if (t.type !== "utslag") return { sub: type, html: "<p>Alle kampene er spilt. Vinneren vises snart på storskjermen!</p>" };
  const res = { ...t.res }; delete res["r" + (bracket(t).rounds.length - 1) + "m0"];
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

function tourHtml(t, edit) {
  let h = "";
  if (t.type === "utslag") {
    const { rounds, champ } = bracket(t);
    h += '<div class="bracket">' + rounds.map((ms, r) => '<div class="b-round"><p class="b-rname">' + roundName(r, rounds.length) + "</p>" + ms.map(m => {
      const slot = (who, s) => {
        const name = who === null ? "Walkover" : who === undefined ? "–" : who;
        const win = m.w !== undefined && m.w !== null && who === m.w && who != null;
        const can = edit && m.a != null && m.b != null;
        return '<button type="button" class="b-slot' + (win ? " win" : "") + (who == null ? " empty" : "") + '"' + (can ? ' data-m="' + m.id + '" data-s="' + s + '"' : " disabled") + ">" + esc(name) + "</button>";
      };
      return '<div class="b-match">' + slot(m.a, 0) + slot(m.b, 1) + "</div>";
    }).join("") + "</div>").join("") + '<div class="b-round"><p class="b-rname">Vinner</p><div class="b-champ">' + (champ ? esc(champ) : "–") + "</div></div></div>";
  } else {
    const rows = table(t);
    h += '<div class="scroll"><table class="tu-table"><thead><tr><th>#</th><th>Navn</th><th>K</th><th>V</th><th>U</th><th>T</th><th>P</th></tr></thead><tbody>' +
      rows.map((r, i) => "<tr><td>" + (i + 1) + "</td><td><b>" + esc(r.n) + "</b></td><td>" + r.k + "</td><td>" + r.v + "</td><td>" + r.u + "</td><td>" + r.t + "</td><td><b>" + r.p + "</b></td></tr>").join("") + "</tbody></table></div>" +
      '<p class="hint">K = kamper, V = vunnet, U = uavgjort, T = tapt, P = poeng (3 for seier, 1 for uavgjort).</p>';
    const games = [];
    for (let i = 0; i < t.names.length; i++) for (let j = i + 1; j < t.names.length; j++) games.push([i, j]);
    h += '<div class="g-games">' + games.map(([i, j]) => {
      const r = t.res[i + "-" + j], id = i + "-" + j;
      const b = (v, txt) => edit ? '<button type="button" class="sm' + (r === v ? " on" : "") + '" data-g="' + id + '" data-v="' + v + '">' + txt + "</button>" : (r === v ? "<b>" + txt + "</b>" : "");
      return '<div class="g-game"><span>' + esc(t.names[i]) + ' <span class="muted">mot</span> ' + esc(t.names[j]) + '</span><span class="actions">' + (edit ? b("a", esc(t.names[i])) + b("u", "Uavgjort") + b("b", esc(t.names[j])) : r ? (r === "u" ? "Uavgjort" : "Vinner: " + esc(r === "a" ? t.names[i] : t.names[j])) : '<span class="muted">Ikke spilt</span>') + "</span></div>";
    }).join("") + "</div>";
  }
  return h;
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
  $("tu-view").innerHTML = '<div class="panel"><div class="actions" style="justify-content:space-between"><div><h3 style="margin:0">' + esc(t.navn) + '</h3><p class="muted" style="margin:2px 0 0">' + (t.type === "utslag" ? "Utslag" : "Gruppespill") + " · " + t.names.length + " deltakere</p></div>" +
    '<label class="switch-row" style="padding:8px 12px"><span><strong>Vis for deltakerne og på storskjermen</strong></span><input type="checkbox" class="switch" id="tu-pub"' + (t.publisert ? " checked" : "") + "></label></div>" +
    '<p class="hint">' + (t.type === "utslag" ? "Trykk på navnet som vant kampen. Trykk igjen for å angre." : "Velg resultat for hver kamp.") + "</p>" + tourHtml(t, true) + topp3Boks(t) +
    '<div class="actions" style="margin-top:16px"><button class="sm" id="tu-reset">Nullstill resultater</button><button class="sm danger" id="tu-del">Slett turneringen</button></div></div>';
}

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
  if ($("tu-type").value === "gruppe" && names.length > 16) { $("tu-msg").textContent = "Gruppespill passer for opptil 16. Bruk utslag for flere."; return; }
  if ($("tu-shuffle").checked) for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const t = { id: uid(), navn: navn.slice(0, 60), type: $("tu-type").value, names, res: {}, publisert: false };
  T.list.push(t); T.cur = t.id; $("tu-new").reset(); $("tu-msg").textContent = ""; renderTur(); saveTur(true);
});
$("tu-list").addEventListener("click", e => { const id = e.target.dataset.tu; if (!id) return; T.cur = id === "ny" ? null : id; renderTur(); });
$("tu-view").addEventListener("click", async e => {
  const t = T.list.find(x => x.id === T.cur); if (!t) return;
  const m = e.target.closest("[data-m]"), g = e.target.closest("[data-g]");
  if (m) { const s = +m.dataset.s; if (settVinner(t, m.dataset.m, s)) toast("Senere kamper er nullstilt, fordi spillerne er endret."); renderTur(); saveTur(); }
  if (g) { const v = g.dataset.v; if (t.res[g.dataset.g] === v) delete t.res[g.dataset.g]; else t.res[g.dataset.g] = v; renderTur(); saveTur(); }
  if (e.target.id === "tu-topp") { t.topp3 = { id: uid(), tid: naaTid() }; t.publisert = true; renderTur(); ventFerdig(); toast("Topp 3 vises på storskjermen om noen sekunder."); saveTur(true, true); }
  if (e.target.id === "tu-reset" && await ask("Nullstille resultatene?", "Alle vinnere i " + t.navn + " fjernes.")) { t.res = {}; delete t.topp3; delete t.bronse; renderTur(); saveTur(true); }
  if (e.target.id === "tu-del" && await ask("Slette " + t.navn + "?", "Turneringen og alle resultater slettes.")) { T.list = T.list.filter(x => x !== t); T.cur = T.list[0]?.id || null; renderTur(); saveTur(true); }
});
$("tu-view").addEventListener("change", e => {
  const t = T.list.find(x => x.id === T.cur); if (!t) return;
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
  if (t.type === "utslag") {
    const { rounds, champ } = bracket(t); if (n === 1) return champ || "";
    const f = rounds[rounds.length - 1][0]; if (n === 2 && champ) return f.a === champ ? f.b || "" : f.a || "";
    return "";
  }
  const done = t.names.length * (t.names.length - 1) / 2 === Object.keys(t.res).length;
  return done ? (table(t)[n - 1]?.n || "") : "";
};
function prizeSources() {
  const o = [["egen", "Jeg skriver inn vinneren"], ["hjul", "Lykkehjulet"]];
  for (const t of T.list || []) { o.push(["t:" + t.id + ":1", "1. plass i " + t.navn], ["t:" + t.id + ":2", "2. plass i " + t.navn]); if (t.type === "gruppe") o.push(["t:" + t.id + ":3", "3. plass i " + t.navn]); }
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
  if (n === premLager.nr() || !P.d) { P.d = a.verdi && a.verdi.liste ? a.verdi : { liste: [], trekning: null, melding: "" }; premLager.hentet(a); }
  $("p-melding").value = P.d.melding || "";
  if (syncTour()) savePrem(true, true);
  renderPrem();
}
let sendtTrekning = null; // «ny» fjernes bare fra trekningen som faktisk ble sendt, og den får tiden, som serveren også setter
const premLager = lagrer("premier", "t-prem", () => { sendtTrekning = P.d.trekning; return P.d; }, (for_, de) => {
  P.d = slaSammen(for_ || {}, P.d, de?.liste ? de : { liste: [], trekning: null, melding: "" });
  if (document.activeElement !== $("p-melding")) $("p-melding").value = P.d.melding || "";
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
  renderVis(c); renderUtdel();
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
$("p-msave").addEventListener("click", () => { P.d.melding = $("p-melding").value.trim().slice(0, 300); savePrem(true); });
$("p-mclear").addEventListener("click", () => { $("p-melding").value = ""; P.d.melding = ""; savePrem(true); });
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
const TV = { on: false, hentet: 0, ventFra: 0, poll: null, fail: 0, slide: 0, slideT: 0, seen: null, sett: null, vist: "", bytter: false, busy: false, agenda: "", qr: "" };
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
const TVROW = 12; // premier per lysbilde
function tvSlides() {
  const s = [], pr = S.prem?.liste || [];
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
  const s = sl[TV.slide % n - 1], id = s?.id || "", key = id && s.h + innerWidth + "x" + innerHeight;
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
  TV.qr = url;
  try {
    await lastScript("vendor/qrcode.js");
    const q = window.qrcode(0, "M"); q.addData(url); q.make();
    if (TV.qr === url) $("tv-qr").innerHTML = q.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
  } catch { TV.qr = ""; }
}
function renderTv() {
  if (!TV.on || !S.ev) return;
  const now = new Date(Date.now() + (S.skew || 0)), e = S.ev, ph = phase(), none = ph === "ingen" || S.sperret, pr = S.sperret ? {} : S.prem || {};
  tvDraw(now); tvTopp(now);
  const show = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; $(id).classList.toggle("hide", !t); };
  $("tv").classList.toggle("none", none);
  $("tv-name").textContent = S.sperret ? "Storskjermen" : e.navn || "AFK LAN";
  $("tv-name").classList.toggle("long", (e.navn || "").length > 26);
  show("tv-msg", S.sperret ? "Åpne lenken til storskjermen fra admin." : pr.melding || (none ? "Ingen LAN akkurat nå. Følg med for neste LAN!" : ""));
  if (none) { tvTilLogo(); return; }

  const tl = timeline(); let ci = -1; tl.forEach((x, i) => { if (x.at <= now) ci = i; });
  const nxt = tl[ci + 1], start = tl[0]?.at || at(e.fra);
  let label = "", val = hm(now), txt = false;
  if (now < start) { label = "Starter om"; val = tvLeft(start - now); }
  else if (nxt) { label = nxt.txt + " om"; val = tvLeft(nxt.at - now); }
  else if (tl.length) { val = "Takk for denne gang!"; txt = true; }
  $("tv-time").textContent = now.toLocaleDateString("nb-NO", { weekday: "long" }) + (val === hm(now) ? "" : " " + hm(now));
  $("tv-clabel").textContent = label; $("tv-clock").textContent = val; $("tv-clock").className = txt ? "text" : "";
  const meld = ph === "kommer" && S.status === "apen", n = S.antall || 0;
  $("tv-jtext").textContent = meld ? "Skann og meld deg på!" : "Skann og følg med!";
  $("tv-count").textContent = n === 1 ? "1 påmeldt" : n + " påmeldte";
  tvQr(AFK_RUTE.url(meld ? "pamelding" : ""));
  tvAgenda(tl, ci, now); // etter klokken, som avgjør hvor mye plass programmet får
  tvSlide();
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
function renderPublic() {
  const L = S.tur || [];
  $("tile-tur").classList.toggle("hide", window.AFK.phase() === "ingen" || !!window.AFK.ferdigLan() || !L.length && !(S.harTur && !S.inne)); $("pub-tur").classList.toggle("hide", !S.inne);
  $("pub-tur").innerHTML = L.length ? L.map(t => { const v = apenTur(t); return '<div class="panel"><h3>' + esc(t.navn) + '</h3><p class="muted" style="margin-top:0">' + v.sub + "</p>" + v.html + "</div>"; }).join("") : '<p class="empty">Ingen turneringer ennå.</p>';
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
