// Bordoppsett og turneringer (admin), og visning av publiserte turneringer.
(() => {
const { api, S, $, esc, toast, ask, copy, parseAgenda } = window.AFK;
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = o => JSON.parse(JSON.stringify(o));
const r1 = n => Math.round(n * 10) / 10;

/* =================== BORDOPPSETT =================== */
const TYPES = {
  bord:  { navn: "Bord", w: 1.8, h: 0.8 },
  stol:  { navn: "Stol", w: 0.5, h: 0.5 },
  sopp:  { navn: "Søppelkasse", w: 0.5, h: 0.5 },
  pant:  { navn: "Pant", w: 0.6, h: 0.4 },
  tv:    { navn: "TV", w: 1.2, h: 0.25 },
  sofa:  { navn: "Sofa", w: 2, h: 0.9 },
  strom: { navn: "Strøm", w: 0.4, h: 0.4 },
  boks:  { navn: "Egen boks", w: 1, h: 1 }
};
const DEFAULT = () => ({ rooms: [
  { id: uid(), navn: "Salen", w: 20, h: 14, items: [] },
  { id: uid(), navn: "Foajéen", w: 12, h: 8, items: [] },
  { id: uid(), navn: "Gymsalen", w: 20, h: 12, items: [] }
] });
const B = { data: null, room: 0, sel: null, undo: [], dirty: false, zoom: 1, loaded: false };
const room = () => B.data.rooms[B.room];

function snapshot() { B.undo.push(clone(B.data)); if (B.undo.length > 50) B.undo.shift(); }
function dirty() { B.dirty = true; $("b-unsaved").classList.remove("hide"); }

async function loadBord() {
  try { const j = await api("dataGet", { kode: S.kode, key: "bordoppsett" }); B.data = j.verdi && j.verdi.rooms ? j.verdi : DEFAULT(); }
  catch (e) { toast(e.message); B.data = DEFAULT(); }
  B.loaded = true; B.room = 0; B.sel = null; B.undo = []; B.dirty = false; $("b-unsaved").classList.add("hide");
  $("b-palette").innerHTML = Object.entries(TYPES).map(([k, t]) => '<button class="sm" data-add="' + k + '">+ ' + t.navn + "</button>").join("");
  renderBord();
}

function renderBord() {
  if (!B.data) return;
  const R = room();
  $("b-rooms").innerHTML = B.data.rooms.map((r, i) => '<button class="sm' + (i === B.room ? " on" : "") + '" data-room="' + i + '">' + esc(r.navn) + "</button>").join("") + '<button class="sm" data-room="ny">+ Nytt rom</button>';
  $("b-rname").value = R.navn; $("b-rw").value = R.w; $("b-rh").value = R.h;
  const svg = $("b-svg");
  const px = Math.max(16, Math.min(60, ($("b-stage").clientWidth - 4) / R.w)) * B.zoom;
  svg.setAttribute("viewBox", "0 0 " + R.w + " " + R.h);
  svg.style.width = R.w * px + "px"; svg.style.height = R.h * px + "px";
  let g = '<rect class="b-floor" x="0" y="0" width="' + R.w + '" height="' + R.h + '"/>';
  for (let x = 1; x < R.w; x++) g += '<line class="b-grid" x1="' + x + '" y1="0" x2="' + x + '" y2="' + R.h + '"/>';
  for (let y = 1; y < R.h; y++) g += '<line class="b-grid" x1="0" y1="' + y + '" x2="' + R.w + '" y2="' + y + '"/>';
  const nr = {};
  for (const it of R.items) {
    const t = TYPES[it.t] || TYPES.boks; nr[it.t] = (nr[it.t] || 0) + 1;
    const rot = it.r % 180 !== 0, w = rot ? it.h : it.w, h = rot ? it.w : it.h;
    const txt = it.label || (it.t === "bord" ? t.navn + " " + nr[it.t] : it.t === "boks" ? "" : t.navn);
    const fs = Math.min(0.32, Math.max(0.14, Math.min(w, h) * 0.38));
    g += '<g class="b-it b-' + it.t + (B.sel === it.id ? " sel" : "") + '" data-id="' + it.id + '" transform="translate(' + it.x + " " + it.y + ')">' +
      '<rect width="' + w + '" height="' + h + '" rx="0.06"/>' +
      (txt ? '<text x="' + w / 2 + '" y="' + h / 2 + '" font-size="' + fs + '"' + (h > w * 1.6 ? ' transform="rotate(-90 ' + w / 2 + " " + h / 2 + ')"' : "") + ">" + esc(txt) + "</text>" : "") + "</g>";
  }
  svg.innerHTML = g;
  const c = {}; R.items.forEach(i => c[i.t] = (c[i.t] || 0) + 1);
  $("b-sum").textContent = R.w + " × " + R.h + " m · " + (Object.keys(TYPES).filter(k => c[k]).map(k => c[k] + " " + TYPES[k].navn.toLowerCase()).join(" · ") || "Tomt rom");
  const s = R.items.find(i => i.id === B.sel);
  $("b-sel").classList.toggle("hide", !s);
  if (s && document.activeElement?.closest?.("#b-sel") == null) { $("b-label").value = s.label || ""; $("b-w").value = s.w; $("b-h").value = s.h; }
  $("b-names").innerHTML = (S.adm?.deltakere || []).map(p => '<option value="' + esc(p.navn) + '">').join("");
}

function addItem(t, x, y) {
  const T = TYPES[t], R = room();
  snapshot();
  const it = { id: uid(), t, x: x ?? r1(Math.max(0, R.w / 2 - T.w / 2)), y: y ?? r1(Math.max(0, R.h / 2 - T.h / 2)), w: T.w, h: T.h, r: 0, label: "" };
  R.items.push(it); B.sel = it.id; dirty(); renderBord();
}

$("b-palette").addEventListener("click", e => { const t = e.target.dataset.add; if (t) addItem(t); });
$("b-rooms").addEventListener("click", e => {
  const r = e.target.dataset.room; if (r == null) return;
  if (r === "ny") { snapshot(); B.data.rooms.push({ id: uid(), navn: "Nytt rom", w: 10, h: 8, items: [] }); B.room = B.data.rooms.length - 1; dirty(); }
  else B.room = +r;
  B.sel = null; renderBord();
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
$("b-undo").addEventListener("click", () => { const u = B.undo.pop(); if (u) { B.data = u; B.room = Math.min(B.room, u.rooms.length - 1); B.sel = null; dirty(); renderBord(); } });
$("b-zoomin").addEventListener("click", () => { B.zoom = Math.min(3, B.zoom * 1.25); renderBord(); });
$("b-zoomout").addEventListener("click", () => { B.zoom = Math.max(0.4, B.zoom / 1.25); renderBord(); });
const selItem = () => room().items.find(i => i.id === B.sel);
$("b-rot").addEventListener("click", () => { const s = selItem(); if (!s) return; snapshot(); s.r = (s.r + 90) % 360; dirty(); renderBord(); });
$("b-dup").addEventListener("click", () => { const s = selItem(); if (!s) return; snapshot(); const n = { ...clone(s), id: uid(), x: r1(s.x + 0.3), y: r1(s.y + 0.3), label: "" }; room().items.push(n); B.sel = n.id; dirty(); renderBord(); });
$("b-del").addEventListener("click", () => { snapshot(); room().items = room().items.filter(i => i.id !== B.sel); B.sel = null; dirty(); renderBord(); });
let labT;
$("b-label").addEventListener("input", e => { const s = selItem(); if (!s) return; if (!labT) snapshot(); clearTimeout(labT); labT = setTimeout(() => labT = null, 800); s.label = e.target.value.slice(0, 40); dirty(); renderBord(); });
for (const k of ["w", "h"]) $("b-" + k).addEventListener("change", e => { const s = selItem(); const v = +e.target.value; if (!s || !(v > 0)) return; snapshot(); s[k] = r1(v); dirty(); renderBord(); });
$("b-rname").addEventListener("change", e => { snapshot(); room().navn = e.target.value.trim().slice(0, 40) || "Rom"; dirty(); renderBord(); });
for (const k of ["w", "h"]) $("b-r" + k).addEventListener("change", e => { const v = +e.target.value; if (!(v >= 2)) return; snapshot(); room()[k] = Math.min(80, v); dirty(); renderBord(); });
$("b-rdel").addEventListener("click", async () => {
  if (B.data.rooms.length < 2) { toast("Du må ha minst ett rom."); return; }
  if (!await ask("Slette " + room().navn + "?", "Alt som er tegnet i rommet forsvinner.")) return;
  snapshot(); B.data.rooms.splice(B.room, 1); B.room = 0; B.sel = null; dirty(); renderBord();
});
$("b-save").addEventListener("click", async e => {
  e.target.disabled = true; $("bo-msg").textContent = "Lagrer …";
  try { await api("dataSet", { kode: S.kode, key: "bordoppsett", verdi: B.data }); B.dirty = false; $("b-unsaved").classList.add("hide"); $("bo-msg").textContent = ""; toast("Bordoppsettet er lagret"); }
  catch (err) { $("bo-msg").textContent = err.message; }
  finally { e.target.disabled = false; }
});
$("b-print").addEventListener("click", () => { B.sel = null; renderBord(); document.body.classList.add("printing-bord"); window.print(); setTimeout(() => document.body.classList.remove("printing-bord"), 500); });
$("b-list").addEventListener("click", () => {
  const lines = [];
  for (const r of B.data.rooms) { const n = {}; for (const i of r.items) { n[i.t] = (n[i.t] || 0) + 1; if (i.label) lines.push(r.navn + "\t" + (TYPES[i.t]?.navn || "") + " " + n[i.t] + "\t" + i.label); } }
  copy(lines.join("\n") || "Ingen plasser har navn ennå.", "Plasseringslista er kopiert.");
});

// Dra og slipp (mus og berøring)
let drag = null;
const pt = e => { const svg = $("b-svg"), p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
$("b-svg").addEventListener("pointerdown", e => {
  const g = e.target.closest(".b-it");
  if (!g) { B.sel = null; renderBord(); return; }
  const it = room().items.find(i => i.id === g.dataset.id); if (!it) return;
  B.sel = it.id; const p = pt(e);
  drag = { it, dx: p.x - it.x, dy: p.y - it.y, moved: false, pid: e.pointerId };
  $("b-svg").setPointerCapture(e.pointerId); e.preventDefault(); renderBord();
});
$("b-svg").addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.pid) return;
  const p = pt(e), R = room(), it = drag.it, rot = it.r % 180 !== 0, w = rot ? it.h : it.w, h = rot ? it.w : it.h;
  const x = r1(Math.max(0, Math.min(R.w - w, p.x - drag.dx))), y = r1(Math.max(0, Math.min(R.h - h, p.y - drag.dy)));
  if (x === it.x && y === it.y) return;
  if (!drag.moved) { snapshot(); drag.moved = true; }
  it.x = x; it.y = y; dirty();
  const g = $("b-svg").querySelector('[data-id="' + it.id + '"]'); if (g) g.setAttribute("transform", "translate(" + x + " " + y + ")");
});
const end = () => { if (drag) { drag = null; renderBord(); } };
$("b-svg").addEventListener("pointerup", end); $("b-svg").addEventListener("pointercancel", end);
addEventListener("keydown", e => {
  if (S.tab !== "bord" || !B.sel || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  const s = selItem(); if (!s) return;
  const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
  if (d) { e.preventDefault(); snapshot(); s.x = r1(Math.max(0, s.x + d[0])); s.y = r1(Math.max(0, s.y + d[1])); dirty(); renderBord(); }
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); $("b-del").click(); }
  if (e.key.toLowerCase() === "r") $("b-rot").click();
});
addEventListener("resize", () => { if (S.tab === "bord") renderBord(); });

/* =================== TURNERING =================== */
const T = { list: null, cur: null, saveT: null };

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

function cleanBracket(t) {
  // Fjern resultater i kamper der en av spillerne ikke lenger er klar
  for (let i = 0; i < 8; i++) {
    const { rounds } = bracket(t); let changed = false;
    for (const ms of rounds) for (const m of ms) if (m.res != null && (m.a == null || m.b == null)) { delete t.res[m.id]; changed = true; }
    if (!changed) break;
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

async function loadTur() {
  try { const j = await api("dataGet", { kode: S.kode, key: "turneringer" }); T.list = Array.isArray(j.verdi) ? j.verdi : []; }
  catch (e) { toast(e.message); T.list = []; }
  if (!T.list.find(t => t.id === T.cur)) T.cur = T.list[0]?.id || null;
  renderTur();
}
function saveTur(now) {
  clearTimeout(T.saveT);
  T.saveT = setTimeout(async () => {
    try { await api("dataSet", { kode: S.kode, key: "turneringer", verdi: T.list }); toast("Turneringen er lagret"); S.tur = T.list.filter(t => t.publisert); renderPublic(); }
    catch (e) { toast(e.message); }
  }, now ? 0 : 700);
}
function renderTur() {
  if (!T.list) return;
  $("tu-list").innerHTML = T.list.map(t => '<button class="sm' + (t.id === T.cur ? " on" : "") + '" data-tu="' + t.id + '">' + esc(t.navn) + (t.publisert ? " ●" : "") + "</button>").join("") + (T.list.length ? '<button class="sm" data-tu="ny">+ Ny</button>' : "");
  const t = T.list.find(x => x.id === T.cur);
  $("tu-new").classList.toggle("hide", !!t);
  if (!t) { $("tu-view").innerHTML = ""; return; }
  $("tu-view").innerHTML = '<div class="panel"><div class="actions" style="justify-content:space-between"><div><h3 style="margin:0">' + esc(t.navn) + '</h3><p class="muted" style="margin:2px 0 0">' + (t.type === "utslag" ? "Utslag" : "Gruppespill") + " · " + t.names.length + " deltakere</p></div>" +
    '<label class="switch-row" style="padding:8px 12px"><span><strong>Vis for deltakerne</strong></span><input type="checkbox" class="switch" id="tu-pub"' + (t.publisert ? " checked" : "") + "></label></div>" +
    '<p class="hint">' + (t.type === "utslag" ? "Trykk på navnet som vant kampen. Trykk igjen for å angre." : "Velg resultat for hver kamp.") + "</p>" + tourHtml(t, true) +
    '<div class="actions" style="margin-top:16px"><button class="sm" id="tu-reset">Nullstill resultater</button><button class="sm danger" id="tu-del">Slett turneringen</button></div></div>';
}

$("tu-fill").addEventListener("click", () => {
  const n = (S.adm?.deltakere || []).filter(p => p.betalt).map(p => p.navn);
  $("tu-names").value = n.join("\n"); if (!n.length) toast("Ingen betalte deltakere ennå.");
});
$("tu-new").addEventListener("submit", e => {
  e.preventDefault();
  let names = [...new Set($("tu-names").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean))].slice(0, 64);
  const navn = $("tu-navn").value.trim();
  if (!navn) { $("tu-msg").textContent = "Skriv inn navnet på spillet."; return; }
  if (names.length < 2) { $("tu-msg").textContent = "Det må være minst to deltakere eller lag."; return; }
  if ($("tu-type").value === "gruppe" && names.length > 16) { $("tu-msg").textContent = "Gruppespill passer for opptil 16. Bruk utslag for flere."; return; }
  if ($("tu-shuffle").checked) for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const t = { id: uid(), navn: navn.slice(0, 60), type: $("tu-type").value, names: names.map(n => n.slice(0, 40)), res: {}, publisert: false };
  T.list.push(t); T.cur = t.id; $("tu-new").reset(); $("tu-msg").textContent = ""; renderTur(); saveTur(true);
});
$("tu-list").addEventListener("click", e => { const id = e.target.dataset.tu; if (!id) return; T.cur = id === "ny" ? null : id; renderTur(); });
$("tu-view").addEventListener("click", async e => {
  const t = T.list.find(x => x.id === T.cur); if (!t) return;
  const m = e.target.closest("[data-m]"), g = e.target.closest("[data-g]");
  if (m) { const s = +m.dataset.s; if (t.res[m.dataset.m] === s) delete t.res[m.dataset.m]; else t.res[m.dataset.m] = s; cleanBracket(t); renderTur(); saveTur(); }
  if (g) { const v = g.dataset.v; if (t.res[g.dataset.g] === v) delete t.res[g.dataset.g]; else t.res[g.dataset.g] = v; renderTur(); saveTur(); }
  if (e.target.id === "tu-reset" && await ask("Nullstille resultatene?", "Alle vinnere i " + t.navn + " fjernes.")) { t.res = {}; renderTur(); saveTur(true); }
  if (e.target.id === "tu-del" && await ask("Slette " + t.navn + "?", "Turneringen og alle resultater slettes.")) { T.list = T.list.filter(x => x !== t); T.cur = T.list[0]?.id || null; renderTur(); saveTur(true); }
});
$("tu-view").addEventListener("change", e => { if (e.target.id === "tu-pub") { const t = T.list.find(x => x.id === T.cur); t.publisert = e.target.checked; renderTur(); saveTur(true); } });


/* =================== LYKKEHJUL (felles tegning) =================== */
const WCOL = ["oklch(52% .2 27)", "oklch(30% .03 20)", "oklch(42% .15 27)", "oklch(38% .03 20)"];
function drawWheel(cv, names, ang) {
  const c = cv.getContext("2d"), W = cv.width, r = W / 2 - 6, n = Math.max(1, names.length), seg = 2 * Math.PI / n;
  c.clearRect(0, 0, W, W); c.save(); c.translate(W / 2, W / 2);
  for (let i = 0; i < n; i++) {
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, ang + i * seg, ang + (i + 1) * seg); c.closePath();
    c.fillStyle = names.length ? WCOL[(n % 2 && i === n - 1 && n > 1) ? 3 : i % 2 ? 1 : (i % 4 ? 2 : 0)] : WCOL[1]; c.fill();
    c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 2; c.stroke();
    if (!names.length) continue;
    c.save(); c.rotate(ang + (i + .5) * seg); c.textAlign = "right"; c.textBaseline = "middle"; c.fillStyle = "#fff";
    const fs = Math.max(10, Math.min(W / 18, r * seg * 0.55)); c.font = "700 " + fs + "px Inter, sans-serif";
    let t = names[i]; while (t.length > 3 && c.measureText(t).width > r * 0.7) t = t.slice(0, -1);
    if (t !== names[i]) t = t.slice(0, -1) + "…";
    c.fillText(t, r - 14, 0); c.restore();
  }
  c.beginPath(); c.arc(0, 0, r, 0, 2 * Math.PI); c.lineWidth = 6; c.strokeStyle = "#fff"; c.stroke();
  c.beginPath(); c.arc(0, 0, W * 0.06, 0, 2 * Math.PI); c.fillStyle = "#111"; c.fill(); c.lineWidth = 4; c.strokeStyle = "#fff"; c.stroke();
  if (!names.length) { c.fillStyle = "#fff"; c.font = "600 " + W / 22 + "px Inter"; c.textAlign = "center"; c.fillText("Ingen navn", 0, -W * 0.15); }
  c.restore();
}
function spinWheel(cv, names, idx, ms, from) {
  const n = names.length, seg = 2 * Math.PI / n, jit = (Math.random() - .5) * seg * 0.6;
  let target = -Math.PI / 2 - (idx + .5) * seg + jit;
  const start = from || 0;
  target += Math.ceil((start - target) / (2 * Math.PI)) * 2 * Math.PI + 2 * Math.PI * 6;
  return new Promise(res => {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 4);
      const a = start + (target - start) * e; drawWheel(cv, names, a);
      if (k < 1) requestAnimationFrame(step); else res(a % (2 * Math.PI));
    };
    requestAnimationFrame(step);
  });
}

/* =================== PREMIER (admin) =================== */
const P = { d: null, ang: 0, spinning: false, last: null, skip: new Set() };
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
    const [, id, n] = p.kilde.split(":"), v = plass((T.list || []).find(t => t.id === id), +n);
    if (v !== p.vinner) { p.vinner = v; ch = true; }
  }
  return ch;
}
async function loadPrem() {
  try {
    const [a, b] = await Promise.all([api("dataGet", { kode: S.kode, key: "premier" }), api("dataGet", { kode: S.kode, key: "turneringer" })]);
    P.d = a.verdi && a.verdi.liste ? a.verdi : { liste: [], trekning: null, melding: "" };
    T.list = Array.isArray(b.verdi) ? b.verdi : [];
  } catch (e) { toast(e.message); P.d = P.d || { liste: [], trekning: null, melding: "" }; }
  $("p-melding").value = P.d.melding || "";
  if (syncTour()) savePrem(true, true);
  renderPrem();
}
function savePrem(now, quiet) {
  clearTimeout(P.t);
  return new Promise(res => { P.t = setTimeout(async () => {
    try { await api("dataSet", { kode: S.kode, key: "premier", verdi: P.d }); if (P.d.trekning) delete P.d.trekning.ny; if (!quiet) toast("Lagret"); }
    catch (e) { toast(e.message); }
    res();
  }, now ? 0 : 700); });
}
const people = () => (S.adm?.deltakere || []);
function candidates() {
  const k = $("w-kilde").value;
  let n = k === "egen" ? $("w-egen").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : people().filter(p => k === "alle" || p.betalt).map(p => p.navn);
  n = [...new Set(n)];
  if ($("w-uten").checked) { const won = new Set(P.d.liste.map(p => p.vinner).filter(Boolean)); n = n.filter(x => !won.has(x)); }
  return n.filter(x => !P.skip.has(x)).slice(0, 80);
}
function renderPrem() {
  if (!P.d) return;
  const url = location.href.split("#")[0] + "#skjerm";
  $("p-link").value = url; $("p-open").href = url;
  const src = prizeSources();
  $("p-names").innerHTML = people().map(p => '<option value="' + esc(p.navn) + '">').join("");
  $("p-rows").innerHTML = P.d.liste.length ? P.d.liste.map(p => {
    const t = p.kilde.startsWith("t:"), h = p.kilde === "hjul";
    return '<div class="p-row" data-p="' + p.id + '"><div class="p-top"><b>' + esc(p.navn) + '</b><button class="sm danger" data-pa="del">Slett</button></div>' +
      '<div class="f2"><label>Vinner bestemmes av<select data-pf="kilde">' + src.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === p.kilde ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>" +
      '<label>Vinner<input data-pf="vinner" list="p-names" maxlength="60" value="' + esc(p.vinner || "") + '"' + (t ? ' readonly placeholder="Ikke klart ennå"' : h ? ' placeholder="Trekkes med lykkehjulet"' : ' placeholder="Skriv navnet"') + "></label></div>" +
      '<label class="chk"><input type="checkbox" data-pf="vist"' + (p.vist ? " checked" : "") + "><span>Vis vinneren på storskjermen</span></label></div>";
  }).join("") : '<p class="empty">Ingen premier ennå. Legg til den første under.</p>';
  const open = P.d.liste.filter(p => p.kilde === "hjul" && !p.vinner), cur = $("w-premie").value;
  $("w-premie").innerHTML = '<option value="">Ingen premie, bare trekning</option>' + open.map(p => '<option value="' + p.id + '">' + esc(p.navn) + "</option>").join("");
  $("w-premie").value = open.some(p => p.id === cur) ? cur : P.noPrize ? "" : open[0]?.id || "";
  $("w-egen-wrap").classList.toggle("hide", $("w-kilde").value !== "egen");
  const c = candidates(); $("w-count").textContent = c.length + " navn er med i trekningen." + (P.skip.size ? " " + P.skip.size + " er tatt ut fordi de ikke var her." : "");
  if (!P.spinning) drawWheel($("w-canvas"), c, P.ang);
}
$("p-add").addEventListener("submit", e => {
  e.preventDefault(); const n = $("p-navn").value.trim(); if (!n) return;
  P.d.liste.push({ id: uid(), navn: n.slice(0, 60), kilde: "hjul", vinner: "", vist: true }); $("p-navn").value = ""; renderPrem(); savePrem(true);
});
$("p-rows").addEventListener("change", e => {
  const row = e.target.closest("[data-p]"), f = e.target.dataset.pf; if (!row || !f) return;
  const p = P.d.liste.find(x => x.id === row.dataset.p);
  if (f === "vist") p.vist = e.target.checked; else if (f === "vinner") p.vinner = e.target.value.trim().slice(0, 60);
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
$("p-msave").addEventListener("click", () => { P.d.melding = $("p-melding").value.trim().slice(0, 300); savePrem(true); });
$("p-mclear").addEventListener("click", () => { $("p-melding").value = ""; P.d.melding = ""; savePrem(true); });
for (const id of ["w-kilde", "w-uten", "w-premie"]) $(id).addEventListener("change", () => { P.skip.clear(); P.noPrize = $("w-premie").value === ""; renderPrem(); });
$("w-egen").addEventListener("input", () => renderPrem());
async function spin() {
  if (P.spinning) return;
  const names = candidates();
  if (names.length < 2) { toast("Det må være minst to navn i hjulet."); return; }
  const rnd = new Uint32Array(1); crypto.getRandomValues(rnd);
  const idx = rnd[0] % names.length, vinner = names[idx], prem = P.d.liste.find(p => p.id === $("w-premie").value);
  P.spinning = true; $("w-spin").disabled = true; $("w-again").classList.add("hide"); $("w-win").classList.add("hide");
  P.last = { vinner, prem: prem?.id || null };
  if (prem) { prem.vinner = vinner; prem.vist = true; }
  if ($("w-tv").checked) P.d.trekning = { id: uid(), premie: prem ? prem.navn : "", kandidater: names, vinner, widx: idx, ny: true };
  const save = savePrem(true, true);
  P.ang = await spinWheel($("w-canvas"), names, idx, 7000, P.ang);
  await save;
  P.spinning = false; $("w-spin").disabled = false;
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
const TV = { on: false, poll: null, slide: 0, slideT: 0, seen: null, busy: false };
const hm = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
function timeline() {
  const e = S.ev || {}, days = parseAgenda(e.agenda);
  if (!days.length) return [];
  const base = e.fra ? new Date(e.fra + "T00:00:00") : null, out = [];
  const WD = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
  days.forEach(([dag, items], i) => {
    let d = base ? new Date(base.getTime() + i * 864e5) : null;
    if (!d) { const w = WD.indexOf(dag.toLowerCase().split(/\s/)[0]); if (w < 0) return; d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + ((w - d.getDay() + 7) % 7)); }
    let prev = -1, add = 0;
    for (const [tid, txt] of items) {
      const [h, m] = tid.split(/[–-]/)[0].trim().split(":").map(Number), min = h * 60 + m;
      if (min < prev) add = 1; prev = min;
      const at = new Date(d.getTime()); at.setDate(at.getDate() + add); at.setHours(h, m, 0, 0);
      out.push({ at, tid, txt, dag });
    }
  });
  return out;
}
function tvSlides() {
  const s = [], L = S.tur || [], pr = S.prem?.liste || [];
  for (const t of L) s.push('<h2>' + esc(t.navn) + '</h2><p class="tv-sub">' + (t.type === "utslag" ? "Utslag" : "Gruppespill") + "</p>" + tourHtml(t, false));
  if (pr.length) s.push('<h2>Premievinnere</h2><ul class="tv-prizes">' + pr.map(p => "<li><span>" + esc(p.navn) + "</span><b>" + esc(p.vinner) + "</b></li>").join("") + "</ul>");
  return s;
}
function renderTv(force) {
  if (!TV.on) return;
  const now = new Date(Date.now() + (S.skew || 0)), e = S.ev || {};
  $("tv-clock").textContent = hm(now);
  $("tv-name").textContent = e.navn || "AFK LAN";
  const m = S.prem?.melding || ""; $("tv-msg").textContent = m; $("tv-msg").classList.toggle("hide", !m);
  const tl = timeline(); let ni = -1; tl.forEach((x, i) => { if (x.at <= now) ni = i; });
  const nxt = tl[ni + 1], cur = tl[ni];
  let h = "";
  if (!tl.length) h = '<h2>Velkommen!</h2><p class="tv-big">' + esc(e.navn || "AFK LAN") + '</p><p class="tv-sub">' + (S.antall || 0) + " deltakere</p>";
  else {
    h = '<div class="tv-now"><p class="tv-lab">Nå</p><p class="tv-big">' + (cur ? esc(cur.txt) : "Snart i gang") + "</p></div>";
    if (nxt) { const mins = Math.round((nxt.at - now) / 6e4); h += '<div class="tv-next"><p class="tv-lab">Neste</p><p class="tv-mid"><b>' + esc(nxt.tid) + "</b> " + esc(nxt.txt) + '</p><p class="tv-sub">' + (mins < 60 ? "om " + mins + " min" : mins < 1440 ? "om " + Math.floor(mins / 60) + " t " + (mins % 60) + " min" : esc(nxt.dag)) + "</p></div>"; }
    const day = (cur || nxt || tl[0]).dag;
    h += '<p class="tv-lab" style="margin-top:22px">' + esc(day) + '</p><ul class="tv-list">' + tl.filter(x => x.dag === day).map(x => '<li class="' + (x === cur ? "cur" : x.at < now ? "past" : "") + '"><b>' + esc(x.tid) + "</b>" + esc(x.txt) + "</li>").join("") + "</ul>";
  }
  if ($("tv-prog").dataset.h !== h) { $("tv-prog").innerHTML = h; $("tv-prog").dataset.h = h; }
  const sl = tvSlides();
  if (Date.now() - TV.slideT > 15000) { TV.slide++; TV.slideT = Date.now(); force = true; }
  const side = sl.length ? sl[TV.slide % sl.length] + (sl.length > 1 ? '<p class="tv-dots">' + sl.map((_, i) => i === TV.slide % sl.length ? "●" : "○").join(" ") + "</p>" : "") : '<h2>Påmeldte</h2><p class="tv-huge">' + (S.antall || 0) + '</p><p class="tv-sub">Ha et fantastisk LAN!</p>';
  if (force || $("tv-side").dataset.h !== side) { $("tv-side").innerHTML = side; $("tv-side").dataset.h = side; }
  $("tv-foot").textContent = location.host + location.pathname.replace(/index\.html$/, "");
  tvDraw(now);
}
async function tvDraw(now) {
  const t = S.prem?.trekning;
  if (!t || TV.busy) return;
  if (TV.seen === null) { TV.seen = now - t.tid > 90000 ? t.id : ""; }
  if (t.id === TV.seen) return;
  TV.seen = t.id; TV.busy = true;
  const ov = $("tv-wheel"); ov.classList.remove("hide", "done");
  $("tv-wprem").textContent = t.premie ? "Trekning: " + t.premie : "Trekning";
  $("tv-wwin").textContent = "";
  await spinWheel($("tv-canvas"), t.kandidater, Math.min(t.widx, t.kandidater.length - 1), 9000, 0);
  ov.classList.add("done"); $("tv-wwin").textContent = t.vinner;
  setTimeout(() => { ov.classList.add("hide"); TV.busy = false; }, 20000);
}
async function tvPoll() { try { const j = await api("public"); window.AFK_apply?.(j); } catch {} }
function tvMode() {
  const on = location.hash === "#skjerm";
  if (on === TV.on) return; TV.on = on;
  clearInterval(TV.poll); clearInterval(TV.tick);
  if (on) { TV.seen = null; TV.poll = setInterval(tvPoll, 8000); TV.tick = setInterval(renderTv, 1000); renderTv(true); }
}
addEventListener("hashchange", tvMode);
$("v-skjerm").addEventListener("click", () => { document.documentElement.requestFullscreen?.().catch(() => {}); navigator.wakeLock?.request("screen").catch(() => {}); });

/* =================== Offentlig visning =================== */
function renderPublic() {
  const L = S.tur || [];
  $("tile-tur").classList.toggle("hide", !L.length);
  $("pub-tur").innerHTML = L.length ? L.map(t => '<div class="panel"><h3>' + esc(t.navn) + '</h3><p class="muted" style="margin-top:0">' + (t.type === "utslag" ? "Utslag" : "Gruppespill") + "</p>" + tourHtml(t, false) + "</div>").join("") : '<p class="empty">Ingen turneringer ennå.</p>';
}

// Last data når admin åpner fanene
document.querySelector(".admin-nav").addEventListener("click", e => {
  const t = e.target.dataset.t;
  if (t === "bord") { if (!B.loaded) loadBord(); else setTimeout(renderBord); }
  if (t === "turn") loadTur();
  if (t === "prem") loadPrem();
});
addEventListener("beforeunload", e => { if (B.dirty) { e.preventDefault(); e.returnValue = ""; } });
window.AFK_T = { renderPublic: () => { renderPublic(); renderTv(); } };
renderPublic(); tvMode();
})();
