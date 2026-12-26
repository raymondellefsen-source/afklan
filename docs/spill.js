// Påskeegg for admins: løse kabler i admin gir tre lapper, lappene gir et ord, og ordet på tastene på forsiden starter «Kabelkaos».
// Fra VERSJON 7 av Code.gs velger man et spillernavn, og navn, fremgang og rekord lagres i fanen «Kabelkaos» i regnearket. Med en eldre Code.gs blir alt på enheten.
// Filen hentes først når noen er logget inn i admin (se slutten av docs/admin.js).
(() => {
const { S, $, esc, api, erRed, ask, copy, toast } = window.AFK;
const ORD = "GASS", LAGER = document.body.classList.contains("test") ? "afk-test-spill" : "afk-spill";
const UTGAVE = 3; // øk når løypa endres, så alle må lete på nytt. Rekorden beholdes
let husk = { lapper: [], fram: [], lost: false, best: 0, nett: 0, lyd: false, id: "", navn: "", usendt: false, ryddet: false };
try { husk = { ...husk, ...JSON.parse(localStorage.getItem(LAGER)) }; } catch {}
if (husk.utgave !== UTGAVE) Object.assign(husk, { utgave: UTGAVE, lapper: [], fram: [], lost: false, ryddet: false });
const lagre = () => { try { localStorage.setItem(LAGER, JSON.stringify(husk)); } catch {} };
const rolig = matchMedia("(prefers-reduced-motion:reduce)");

/* ---------- Vinduet som lappene og spillet ligger i ---------- */
let lukk = null;
function vindu(klasse, navn, html, vedLukk) {
  lukk?.();
  const fra = document.activeElement, v = document.createElement("div");
  v.className = "modal " + klasse; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true"); v.setAttribute("aria-label", navn); v.innerHTML = html;
  const bak = [...document.body.children].filter(x => x.id !== "toast" && !x.inert);
  bak.forEach(x => { x.inert = true; }); document.body.append(v); document.body.classList.add("spill-apent");
  lukk = () => { lukk = null; vedLukk?.(); v.remove(); bak.forEach(x => { x.inert = false; }); document.body.classList.remove("spill-apent"); fra?.focus?.({ preventScroll: true }); };
  v.querySelectorAll("[data-lukk]").forEach(b => b.addEventListener("click", () => lukk?.()));
  return v;
}

/* ---------- Spillernavn og fremgang i regnearket ---------- */
const medArk = () => !!S.adm && S.versjon >= 7;
// 1 første lapp, 2 kabel 2 fram, 3 lapp 2, 4 kabel 3 fram, 5 lapp 3, 6 spillet
const steg = () => husk.lost ? 6 : husk.lapper.includes(2) ? 5 : husk.fram.includes(2) ? 4 : husk.lapper.includes(1) ? 3 : husk.fram.includes(1) ? 2 : husk.lapper.includes(0) ? 1 : 0;
// Hele tilstanden sendes hver gang, så noe som ikke kom fram, blir med neste gang. Svarer med topplisten når man har kommet til spillet.
let ko = Promise.resolve();
function send() {
  if (!medArk() || !husk.navn) return Promise.resolve(null);
  husk.usendt = true; lagre();
  return ko = ko.then(async () => {
    try { const j = await api("spill", { kode: S.kode, id: husk.id, navn: husk.navn, steg: steg(), best: husk.best, nett: husk.nett }); husk.usendt = false; lagre(); return j.toppliste || null; }
    catch { return null; }
  });
}
// Den som ikke har valgt navn ennå, gjør det først
function medNavn(videre) {
  if (!medArk() || husk.navn) return videre();
  const v = vindu("lapp-v", "Velg spillernavn", '<form class="lapp"><p class="lapp-nr">Hvem der?</p><p>Velg et spillernavn til topplisten.</p>' +
    '<label>Spillernavn<input maxlength="20" autocomplete="off" required></label><div class="actions"><button type="submit" class="sm red">Fortsett</button><button type="button" class="sm" data-lukk>Avbryt</button></div></form>');
  const felt = v.querySelector("input"); felt.focus();
  v.querySelector("form").addEventListener("submit", e => {
    e.preventDefault(); const n = felt.value.trim(); if (!n) { felt.value = ""; return; }
    husk.navn = n; husk.id = husk.id || "s" + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join(""); lagre(); lukk(); videre(); send();
  });
}

/* ---------- Lappene ---------- */
const LAPPER = [
  ["0x42 0x4F 0x52 0x44", "For en datamaskin er dette et helt vanlig ord. Der ligger neste kabel, men under gulvet. Den kommer frem med starten på en gammel juksekode: ↑ ↑ ↓ ↓ Ingen piltaster? Pluss er også oppover."], // BORD i ASCII (hex): fanen Bordoppsett, og zoom + + – –
  ["Neste kabel voktes av en boss, der gamle LAN gir XP.", "Bossen er helt øverst og ser ut som en vanlig tittel. Slå til den gir seg."], // fanen Erfaringer: trykk fem ganger på overskriften
  ["Du sitter i bilen og holder inne W. Hva gir du?", "Svaret skal ikke skrives her. Tastene du trenger, har alle sett, men ingen har prøvd å trykke på dem."] // GASS på tastene på forsiden
];
const KABEL = '<svg viewBox="0 0 132 40" aria-hidden="true"><path class="k-led" d="M0 27C24 27 22 11 44 12S66 30 88 21"/><path class="k-plugg" d="M86 12l22-7 6 17-22 8z"/><path class="k-pinner" d="M103 10l5-2M105 15l5-2M107 20l5-2"/></svg>';
function visLapp(i) {
  if (!husk.lapper.includes(i)) { husk.lapper.push(i); lagre(); visKabler(); send(); }
  const v = vindu("lapp-v", "Lapp " + (i + 1) + " av 3", '<div class="lapp"><p class="lapp-nr">Lapp ' + (i + 1) + " av 3</p><p><b>" + LAPPER[i][0] + "</b></p><p>" + LAPPER[i][1] + "</p>" +
    '<p class="lapp-funnet">Du har funnet ' + husk.lapper.length + ' av 3 lapper.</p><button type="button" class="sm" data-lukk>Lukk</button></div>');
  v.addEventListener("click", e => { if (e.target === v) lukk?.(); });
  v.querySelector("button").focus();
}
function kabel(i, hvor) {
  const b = document.createElement("button"); b.type = "button"; b.className = "los-kabel"; b.innerHTML = KABEL;
  b.addEventListener("click", () => medNavn(() => husk.lost && !i ? spill() : visLapp(i)));
  hvor.append(b); return b;
}
const kabler = [$("t-neste"), $("t-bord"), $("t-erf")].map((n, i) => kabel(i, n));
// Den som har løst gåten, kan rydde bort kablene. Ordet på forsiden virker fortsatt, og i spillet kan de legges tilbake
const rydd = document.createElement("button"); rydd.type = "button"; rydd.className = "sm rydd-kabler"; rydd.textContent = "Rydd bort kablene"; kabler[0].after(rydd);
rydd.addEventListener("click", async () => {
  if (!await ask("Rydde bort kablene?", "De forsvinner fra admin på denne enheten. Du kommer fortsatt til spillet med ordet på forsiden, og der kan du legge kablene tilbake.")) return;
  husk.ryddet = true; lagre(); visKabler(); toast("Kablene er ryddet bort.");
});
$("b-stage").after(kabler[1]); $("t-erf").querySelector(".page-head").after(kabler[2]);
function visKabler() {
  // Kabel 2 og 3 dukker først opp når gåten på lappen før er løst, se frem()
  kabler.forEach((b, i) => { b.setAttribute("aria-label", husk.lost && !i ? "Spill Kabelkaos" : "En løs kabel"); b.classList.toggle("hide", husk.ryddet || i > 0 && !husk.fram.includes(i)); });
  rydd.classList.toggle("hide", !husk.lost || husk.ryddet);
  kabler[0].classList.toggle("koblet", husk.lost);
  kabler[0].innerHTML = KABEL + (husk.lost ? "<span>Spill Kabelkaos</span>" : "");
}
visKabler();

/* ---------- Få frem kabel 2 og 3 ----------
   Ingenting her endrer eller lagrer noe i bordoppsettet eller erfaringene. Zoom er bare visning, og overskriften gjør ellers ingenting. */
const venter = i => !!S.adm && !lukk && husk.lapper.includes(i - 1) && !husk.fram.includes(i);
function frem(i, tekst) {
  husk.fram.push(i); lagre(); visKabler(); send(); toast(tekst);
  kabler[i].classList.add("kryper"); kabler[i].scrollIntoView({ block: "center", behavior: rolig.matches ? "auto" : "smooth" });
}
let kode = "";
function juks(t) { if (!venter(1)) return; kode = (kode + t).slice(-4); if (kode === "++--") { kode = ""; frem(1, "Det rasler under gulvet …"); } }
$("b-zoomin").addEventListener("click", () => juks("+")); $("b-zoomout").addEventListener("click", () => juks("-"));
// Piltastene virker også, men ikke når et bord er valgt, for da flytter de bordet
addEventListener("keydown", e => {
  if (S.tab !== "bord" || e.repeat || e.target.closest?.("input,textarea,select") || document.querySelector("#b-svg .sel")) return;
  if (e.key === "ArrowUp") juks("+"); else if (e.key === "ArrowDown") juks("-");
});
const boss = $("t-erf").querySelector(".page-head h3"), LIV = 5; let slag = 0;
boss.addEventListener("mousedown", e => { if (venter(2)) e.preventDefault(); });
boss.addEventListener("click", () => {
  if (!venter(2)) return;
  slag++; const p = document.createElement("span"); p.className = "boss-xp"; p.textContent = slag < LIV ? "+" + slag * 10 + " XP" : "Level up!";
  boss.classList.remove("truffet"); void boss.offsetWidth; boss.classList.add("truffet");
  boss.querySelector(".boss-xp")?.remove(); boss.append(p); setTimeout(() => p.remove(), 900);
  if (slag === LIV) { slag = 0; frem(2, "Bossen er slått. Den mistet en kabel."); }
});

/* ---------- Tastene på forsiden ---------- */
let skrevet = "";
const TEKST = ":scope>.key-dark-text,:scope>.key-red-text";
const taster = () => [...document.querySelectorAll("#home-top .wall g")].filter(g => g.querySelector(TEKST));
const bokstav = g => g.querySelector(TEKST).textContent;
function trykk(b) {
  if (!ORD.startsWith(skrevet + b)) skrevet = "";
  if (ORD.startsWith(skrevet + b)) skrevet += b;
  for (const g of taster()) {
    g.classList.toggle("tast-lys", skrevet === ORD && ORD.includes(bokstav(g))); // lyser først når hele ordet er riktig
    if (bokstav(g) === b) { g.classList.add("tast-ned"); setTimeout(() => g.classList.remove("tast-ned"), 130); }
  }
  if (skrevet !== ORD) return;
  // Riktig ord, men ikke alle lappene: den som har fått ordet av andre, må løse løypa selv. Den som alt har kommet til spillet, slipper
  const mangler = LAPPER.length - husk.lapper.length;
  if (!husk.lost && mangler) {
    skrevet = ""; setTimeout(() => taster().forEach(g => g.classList.remove("tast-lys")), 350);
    toast("Motoren hoster, men starter ikke. Du mangler " + mangler + " av " + LAPPER.length + " lapper. Juksing gir 999 i ping."); return;
  }
  skrevet = ""; husk.lost = true; lagre(); visKabler(); send();
  setTimeout(() => { taster().forEach(g => g.classList.remove("tast-lys")); if (S.adm) medNavn(spill); }, 350);
}
document.addEventListener("click", e => {
  if (!S.adm) return;
  const g = e.target.closest?.("#home-top .wall g"); if (g?.querySelector(TEKST)) trykk(bokstav(g));
});
// Uten dette setter noen nettlesere en skrivestrek på tasten
document.addEventListener("mousedown", e => { if (S.adm && e.target.closest?.("#home-top .wall g")) e.preventDefault(); });
addEventListener("keydown", e => {
  if (!S.adm || lukk || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || !$("modal").classList.contains("hide")) return;
  if (e.target.closest?.("input,textarea,select,[contenteditable]")) return;
  trykk(e.key.toUpperCase());
});

/* ---------- Kabelkaos ---------- */
// Vises på startkortet i spillet, altså bare for den som har kommet dit. Må endres sammen med LAPPER og måten kablene kommer frem på
const LOSNING = [
  ["0x42 0x4F 0x52 0x44", "er bokstavene B, O, R og D i tallkoden datamaskiner bruker (ASCII, i heksadesimal). Kabel 2 lå altså i Bordoppsett."],
  ["↑ ↑ ↓ ↓", "er starten på Konami-koden, en kjent juksekode fra gamle spill. Piltastene virket, og det gjorde også +&nbsp;+&nbsp;–&nbsp;– på zoomknappene."],
  ["Der gamle LAN gir XP", "er Erfaringer, for XP betyr erfaringspoeng. Bossen var tittelen på siden, og den tålte fem slag."],
  ["Du holder inne W i bilen", "og gir gass, som i de fleste bilspill. Ordet GASS trykket du på tastene øverst på forsiden."]
];
const N = 15, PER_DAG = 10;
const DAGER = [
  { navn: "Fredag", tekst: "Opprigg. Alle vil på nett samtidig.", ms: 185, gulv: ["#241313", "#291616"] },
  { navn: "Lørdag", tekst: "Pizzaen er kommet. Se opp for tomme esker.", ms: 158, gulv: ["#1d1420", "#221826"] },
  { navn: "Søndag", tekst: "Vask! Noen har satt bøtter overalt.", ms: 138, gulv: ["#14191f", "#181e25"] }
];
// Oppdiktede kallenavn. Navn på påmeldte skal aldri brukes her.
const NAVN = ["PotetPC", "xX_Brunost_Xx", "LaggLise", "NoobMaster13", "RGB-Roger", "Ping999", "CtrlAltElite", "KebabKriger", "MuteMeg", "SkjermSkrekk", "Respawn-Reidun", "TastaTor", "404Funnet", "LootLama", "BufferBjørn", "GGWP-Guri", "HeadsetHåkon", "Campa1time", "BareEnTil", "Vaffel_Boss", "WifiWilly", "MammaRoper", "EnergiErik", "SmurfSmurf", "LavFPS", "TurboTorsk", "Skjøteledning", "AltF4-Alf", "SistePizza", "KlarSnart"];
const TAPT = {
  kabel: ["Du snublet i din egen kabel. Rad 3 mistet nettet.", "Kabelen slo knute på seg selv. Ingen vet hvem som dro den ut.", "Alle fikk 999 i ping. Det var visst din kabel."],
  eske: ["Pluggen sitter fast i en pizzaeske. Den lukter pepperoni.", "Du kjørte inn i pizzaen. Mat og nettverk hører ikke sammen."],
  botte: ["Rett i vaskebøtta. Da er det du som tar gulvet.", "Kabelen ble våt. Det ble heldigvis gulvet også."]
};
const velg = l => l[Math.floor(Math.random() * l.length)];
const RETN = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };

function spill() {
  const v = vindu("spill-v", "Kabelkaos",
    '<div class="spill"><div class="spill-topp"><b class="spill-navn">Kabelkaos</b><button type="button" class="sm" id="sp-lyd"></button><button type="button" class="sm" data-lukk>Lukk</button></div>' +
    '<div class="spill-tall"><span id="sp-dag"></span><span><b id="sp-nett"></b> på nett</span><span><b id="sp-poeng"></b> poeng</span><span>Rekord <b id="sp-best"></b></span></div>' +
    '<div class="spill-brett"><canvas id="sp-c" tabindex="-1" aria-label="Spillebrett"></canvas><div class="spill-kort" id="sp-kort" aria-live="polite"></div></div>' +
    '<div class="spill-styr" aria-label="Styring">' + [["w", "Opp"], ["a", "Venstre"], ["s", "Ned"], ["d", "Høyre"]].map(([k, t]) => '<button type="button" data-r="' + k + '" aria-label="' + t + '">' + k.toUpperCase() + "</button>").join("") + "</div></div>",
    () => { cancelAnimationFrame(ramme); removeEventListener("keydown", tast, true); removeEventListener("blur", pause); removeEventListener("resize", mal); document.removeEventListener("visibilitychange", pause); lydkort?.close(); });
  const c = $("sp-c"), x = c.getContext("2d"), brett = c.parentElement;
  let ramme = 0, sist = 0, C = 24, lydkort = null, klokke = 0;
  // modus: start, spiller, dag (kort stans når en ny dag begynner), pause, slutt
  let g = null, modus = "start";

  /* Lyd: korte pip, av til man slår den på */
  function pip(...toner) {
    if (!husk.lyd) return;
    try {
      lydkort = lydkort || new AudioContext(); const t = lydkort.currentTime;
      toner.forEach((f, i) => { const o = lydkort.createOscillator(), a = lydkort.createGain(); o.type = "square"; o.frequency.value = f; a.gain.setValueAtTime(.045, t + i * .07); a.gain.exponentialRampToValueAtTime(.001, t + i * .07 + .1); o.connect(a).connect(lydkort.destination); o.start(t + i * .07); o.stop(t + i * .07 + .11); });
    } catch {}
  }
  const visLyd = () => { $("sp-lyd").textContent = husk.lyd ? "Lyd på" : "Lyd av"; $("sp-lyd").setAttribute("aria-pressed", husk.lyd); };
  $("sp-lyd").addEventListener("click", () => { husk.lyd = !husk.lyd; lagre(); visLyd(); pip(523, 784); if (modus === "spiller") c.focus(); }); visLyd();

  /* Regler */
  const lik = (a, b) => a[0] === b[0] && a[1] === b[1], mod = n => (n + N) % N;
  const avst = (a, b) => Math.max(...[0, 1].map(i => { const d = Math.abs(a[i] - b[i]); return Math.min(d, N - d); }));
  function ledig(krav = () => true) {
    const l = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = [i, j]; if (!g.k.some(q => lik(p, q)) && !g.hinder.some(h => lik(h.p, p)) && !g.ting.some(t => lik(t.p, p)) && krav(p)) l.push(p); }
    return l.length ? velg(l) : null;
  }
  const legg = (type, liv) => { const p = ledig(q => avst(q, g.k[0]) > 1); if (p) g.ting.push({ type, p, liv, fodt: klokke }); };
  // Hindre står aldri inntil hverandre eller nær pluggen, så det finnes alltid en vei ut
  const hindre = (type, n) => { while (n--) { const p = ledig(q => avst(q, g.k[0]) > 3 && g.hinder.every(h => avst(h.p, q) > 1)); if (p) g.hinder.push({ type, p, fodt: klokke }); } };
  function ny() {
    g = { k: [[5, 7], [4, 7], [3, 7]], hale: [2, 7], r: [1, 0], ko: [], vokse: 0, nett: 0, poeng: 0, dag: 0, hinder: [], ting: [], gnist: [], opp: [], tid: 0, rist: 0, navn: [...NAVN].sort(() => Math.random() - .5) };
    legg("spiller"); tall(); nyDag();
  }
  function nyDag() {
    if (g.dag === 1) hindre("eske", 6);
    if (g.dag === 2) hindre("botte", 5);
    modus = "dag"; g.vent = 1500; kort("<h3>" + DAGER[g.dag].navn + "</h3><p>" + DAGER[g.dag].tekst + "</p>", true); c.focus(); pip(392, 523, 659);
  }
  const midt = p => [p[0] + .5, p[1] + .5];
  function sprut(p, farge, n) { const [a, b] = midt(p); for (let i = 0; i < (rolig.matches ? 0 : n); i++) { const v = Math.random() * 7, f = 1.5 + Math.random() * 4; g.gnist.push({ x: a, y: b, vx: Math.cos(v) * f, vy: Math.sin(v) * f, t: 0, farge }); } }
  const si = (p, tekst) => { g.opp.push({ p: midt(p), tekst, t: 0 }); };
  function steg() {
    const r = g.ko.shift(); if (r) g.r = r;
    const h = [mod(g.k[0][0] + g.r[0]), mod(g.k[0][1] + g.r[1])], hinder = g.hinder.find(o => lik(o.p, h));
    if (hinder) return tapt(hinder.type, h);
    if (g.k.slice(0, g.vokse ? undefined : -1).some(q => lik(q, h))) return tapt("kabel", h);
    g.k.unshift(h); if (g.vokse) { g.vokse--; g.hale = null; } else g.hale = g.k.pop();
    g.ting = g.ting.filter(t => t.liv === undefined || --t.liv > 0);
    const t = g.ting.find(o => lik(o.p, h)); if (!t) return;
    g.ting.splice(g.ting.indexOf(t), 1);
    if (t.type === "spiller") {
      g.nett++; g.poeng += 10; g.vokse++; sprut(h, "#5fe08a", 12); si(h, g.navn[g.nett - 1] + " er på nett"); pip(659, 880);
      if (g.nett === PER_DAG * DAGER.length) return vunnet();
      legg("spiller");
      if (g.nett % 4 === 0) legg("pizza", 45);
      if (g.nett % 5 === 3 && g.k.length > 6) legg("strips", 55);
      if (g.nett % PER_DAG === 0) { g.dag++; tall(); nyDag(); }
    } else if (t.type === "pizza") { g.poeng += 30; sprut(h, "#ffc857", 16); si(h, "Pizza! +30"); pip(784, 988, 1175); }
    else { g.k.splice(Math.max(3, g.k.length - 3)); g.hale = null; g.vokse = 0; g.poeng += 5; sprut(h, "#fff", 10); si(h, "Strips! Kortere kabel"); pip(988, 740); }
    tall();
  }
  function slutt() { modus = "slutt"; const ny = g.poeng > husk.best; if (ny) husk.best = g.poeng; husk.nett = Math.max(husk.nett, g.nett); lagre(); tall(); plass(); return ny; }
  // Plassen på topplisten fylles inn når regnearket har svart
  let plassT = "";
  const visPlass = () => { const n = $("sp-plass"); if (n) n.textContent = plassT; };
  function plass() { plassT = ""; send().then(l => { const i = l ? l.findIndex(p => p.meg) : -1; if (i >= 0) { plassT = "Du er nr. " + (i + 1) + " på topplisten."; visPlass(); } }); }
  const resultat = ny => '<p class="spill-res"><b>' + g.poeng + "</b> poeng" + (ny ? ", ny rekord!" : "") + '</p><p id="sp-plass"></p>';
  const TOPP = '<button type="button" data-topp>Toppliste</button>';
  const KNAPPER = '<div class="actions"><button type="button" class="red" data-ny>Spill igjen</button><button type="button" data-kopi>Kopier resultatet</button>' + (medArk() ? TOPP : "") + "</div>";
  function tapt(type, p) {
    const ny = slutt(); g.tid = 1e9; g.rist = 1; sprut(p, "#ff5a4d", 26); pip(220, 165, 110);
    const n = g; setTimeout(() => { if (g === n && lukk) kort("<h3>Nettet er nede</h3><p>" + velg(TAPT[type]) + "</p>" + resultat(ny) + KNAPPER); }, 550);
  }
  function vunnet() {
    g.poeng += 200; const ny = slutt(); g.tid = 1e9; pip(523, 659, 784, 1047, 1319); for (let i = 0; i < 14; i++) sprut([i, 3 + i * 5 % 9], velg(["#ff5a4d", "#5fe08a", "#ffc857", "#fff"]), 9);
    kort("<h3>Hele LANet er på nett</h3><p>Alle 30 er koblet til, og gulvet er rent. Nå kan du endelig gå AFK.</p>" + resultat(ny) + KNAPPER);
  }
  function pause() { if (modus !== "spiller" && modus !== "dag") return; g.for = modus; modus = "pause"; kort('<h3>Pause</h3><p>Du er AFK.</p><div class="actions"><button type="button" class="red" data-videre>Fortsett</button></div>'); }
  function videre() { modus = g.for; if (modus === "dag") kort("<h3>" + DAGER[g.dag].navn + "</h3><p>" + DAGER[g.dag].tekst + "</p>", true); else skjul(); c.focus(); }

  // Et kort med «Tilbake» til kortet man kom fra, og til knappen man trykket på
  function visMedTilbake(knapp, for0, html) {
    const k = $("sp-kort"); kort(html + '<div class="actions"><button type="button" class="red">Tilbake</button></div>');
    k.querySelector("button").addEventListener("click", () => { k.replaceChildren(for0); for0.querySelector(knapp)?.focus(); });
  }
  const visLosning = () => visMedTilbake("[data-losning]", $("sp-kort").firstElementChild, '<h3>Løsningen</h3><ol class="spill-losning">' + LOSNING.map(([t, f]) => "<li><b>" + t + "</b> " + f + "</li>").join("") + "</ol>");
  async function toppliste() {
    const k = $("sp-kort"), for0 = k.firstElementChild;
    kort('<h3>Toppliste</h3><p>Henter …</p>'); const her = k.firstElementChild, l = await send();
    if (k.firstElementChild !== her) return;
    const rad = (p, i) => "<li" + (p.meg ? ' class="meg"' : "") + "><span>" + (i + 1) + ".</span><span>" + esc(p.navn) + "</span><b>" + p.best + "</b></li>", meg = l ? l.findIndex(p => p.meg) : -1;
    visMedTilbake("[data-topp]", for0, "<h3>Toppliste</h3>" + (!l ? "<p>Fikk ikke hentet topplisten. Prøv igjen.</p>" : !l.length ? "<p>Ingen har fått poeng ennå.</p>" : '<ol class="spill-topp10">' + l.slice(0, 10).map(rad).join("") + (meg > 9 ? rad(l[meg], meg) : "") + "</ol>"));
  }

  /* Kort oppå brettet og tallene over det */
  function kort(html, lett) { const k = $("sp-kort"); k.innerHTML = "<div>" + html + "</div>"; k.className = "spill-kort" + (lett ? " lett" : ""); k.querySelector("button")?.focus({ preventScroll: true }); k.scrollTop = 0; visPlass(); }
  const skjul = () => { $("sp-kort").className = "spill-kort hide"; };
  function tall() { $("sp-dag").textContent = DAGER[g ? g.dag : 0].navn; $("sp-nett").textContent = (g ? g.nett : 0) + "/" + PER_DAG * DAGER.length; $("sp-poeng").textContent = g ? g.poeng : 0; $("sp-best").textContent = husk.best; }
  $("sp-kort").addEventListener("click", e => {
    if (e.target.closest("[data-ny]")) ny();
    else if (e.target.closest("[data-videre]")) videre();
    else if (e.target.closest("[data-topp]")) toppliste();
    else if (e.target.closest("[data-losning]")) visLosning();
    else if (e.target.closest("[data-tilbake]")) { husk.ryddet = false; lagre(); visKabler(); e.target.remove(); toast("Kablene ligger i admin igjen."); $("sp-kort").querySelector("button")?.focus(); }
    else if (e.target.closest("[data-kopi]")) {
      if (navigator.clipboard) copy("Jeg fikk " + g.nett + " av " + PER_DAG * DAGER.length + " på nett og " + g.poeng + " poeng i Kabelkaos. Klarer du å slå det?", "Resultatet er kopiert."); else toast("Nettleseren stoppet kopieringen.");
    }
  });

  /* Styring: piltaster, WASD, sveip og knappene på mobil */
  function snu(r) {
    if (modus !== "spiller" && modus !== "dag") return;
    const f = g.ko[g.ko.length - 1] || g.r; if (g.ko.length > 1 || f[0] === r[0] && f[1] === r[1] || f[0] === -r[0] && f[1] === -r[1]) return;
    g.ko.push(r);
  }
  function tast(e) {
    e.stopImmediatePropagation(); // skjemaene bak vinduet skal ikke merke tastene
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, aktiv = modus === "spiller" || modus === "dag";
    if (k === "Escape") { e.preventDefault(); aktiv ? pause() : lukk?.(); }
    else if (RETN[k]) { e.preventDefault(); if (!e.repeat) snu(RETN[k]); }
    else if (k === " " && aktiv && !e.target.closest("button")) { e.preventDefault(); pause(); }
    else if (k === "p" && !e.repeat) aktiv ? pause() : modus === "pause" && videre();
  }
  addEventListener("keydown", tast, true); addEventListener("blur", pause); document.addEventListener("visibilitychange", pause);
  v.querySelector(".spill-styr").addEventListener("pointerdown", e => { const k = e.target.dataset.r; if (k) { e.preventDefault(); snu(RETN[k]); } });
  let fra = null;
  brett.addEventListener("pointerdown", e => { if (!e.target.closest("button")) fra = [e.clientX, e.clientY]; });
  brett.addEventListener("pointermove", e => {
    if (!fra) return; const dx = e.clientX - fra[0], dy = e.clientY - fra[1]; if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    fra = [e.clientX, e.clientY]; snu(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
  });
  for (const n of ["pointerup", "pointercancel", "pointerleave"]) brett.addEventListener(n, () => { fra = null; });

  /* Tegning. Alt tegnes med én rute = 1 */
  function mal() { const b = brett.clientWidth, d = Math.min(3, devicePixelRatio || 1); c.width = c.height = Math.round(b * d); C = c.width / N; }
  const rr = (a, b, w, h, r, f) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = f; x.fill(); };
  const TEGN = {
    spiller(t) { // en skjerm som er lei seg fordi den ikke har nett
      rr(-.1, .24, .2, .14, 0, "#6d5f5f"); rr(-.24, .35, .48, .08, .04, "#8d7d7d"); rr(-.42, -.38, .84, .64, .1, "#efe6e4"); rr(-.35, -.31, .7, .5, .05, "#c8161d");
      x.fillStyle = "#fff"; const blunk = (t / 1000) % 3 < .12 ? .02 : .1; x.fillRect(-.19, -.17, .1, blunk); x.fillRect(.09, -.17, .1, blunk);
      x.beginPath(); x.arc(0, .13, .12, Math.PI * 1.15, Math.PI * 1.85); x.lineWidth = .06; x.strokeStyle = "#fff"; x.lineCap = "round"; x.stroke();
    },
    pizza() { x.beginPath(); x.moveTo(0, .42); x.lineTo(-.36, -.24); x.quadraticCurveTo(0, -.42, .36, -.24); x.closePath(); x.fillStyle = "#ffc857"; x.fill(); x.beginPath(); x.moveTo(-.37, -.24); x.quadraticCurveTo(0, -.43, .37, -.24); x.lineWidth = .13; x.lineCap = "round"; x.strokeStyle = "#c47a34"; x.stroke(); for (const [a, b] of [[-.12, -.1], [.13, -.06], [0, .14]]) { x.beginPath(); x.arc(a, b, .075, 0, 7); x.fillStyle = "#c8161d"; x.fill(); } },
    strips() { x.beginPath(); x.arc(-.04, .04, .24, 0, 7); x.lineWidth = .1; x.strokeStyle = "#f3eeec"; x.stroke(); x.save(); x.translate(.13, -.14); x.rotate(.75); rr(-.13, -.11, .26, .22, .04, "#f3eeec"); rr(-.05, -.04, .1, .08, .01, "#6d5f5f"); x.restore(); x.beginPath(); x.moveTo(.2, -.2); x.lineTo(.38, -.38); x.lineWidth = .08; x.stroke(); },
    eske() { rr(-.43, -.38, .86, .84, .06, "#6b4526"); rr(-.43, -.43, .86, .82, .06, "#c99a63"); x.beginPath(); x.arc(0, -.02, .26, 0, 7); x.lineWidth = .05; x.strokeStyle = "#8f3a22"; x.stroke(); x.fillStyle = "#8f3a22"; x.font = "400 .2px 'Archivo Black',sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("PIZZA", 0, -.01, .44); },
    botte() { x.beginPath(); x.arc(0, -.16, .33, Math.PI, 0); x.lineWidth = .05; x.strokeStyle = "#cfd8e2"; x.stroke(); x.beginPath(); x.moveTo(-.38, -.16); x.lineTo(.38, -.16); x.lineTo(.28, .42); x.lineTo(-.28, .42); x.closePath(); x.fillStyle = "#3f7fc4"; x.fill(); x.beginPath(); x.ellipse(0, -.16, .38, .12, 0, 0, 7); x.fillStyle = "#8ccbf2"; x.fill(); for (const [a, b, r] of [[-.16, -.22, .1], [.02, -.26, .13], [.19, -.2, .09]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = "#fff"; x.fill(); } }
  };
  function sett(type, p, fodt, vipp = 0) {
    const a = Math.min(1, (klokke - fodt) / 220), s = a * (1 + .25 * Math.sin(a * Math.PI));
    x.save(); x.translate(p[0] + .5, p[1] + .5 + vipp); x.scale(s * 1.12, s * 1.12); TEGN[type](klokke); x.restore();
  }
  function tegnKabel(t) {
    // Rett ut kabelen, så den ikke hopper over brettet når den går ut på den ene siden og inn på den andre
    const celler = g.hale ? [...g.k, g.hale] : g.k, p = [[...g.k[0]]], delta = d => d > 1 ? d - N : d < -1 ? d + N : d;
    for (let i = 1; i < celler.length; i++) p.push([0, 1].map(j => p[i - 1][j] + delta(celler[i][j] - celler[i - 1][j])));
    const mell = (a, b) => [0, 1].map(j => a[j] + (b[j] - a[j]) * t), n = p.length - 1;
    const hode = mell(p[1], p[0]); if (g.hale) p[n] = mell(p[n], p[n - 1]); p[0] = hode;
    const grense = j => { const l = p.map(q => q[j]); return [Math.floor((Math.min(...l) - 1) / N), Math.ceil((Math.max(...l) + 1) / N)]; };
    const [x0, x1] = grense(0), [y0, y1] = grense(1);
    x.lineJoin = x.lineCap = "round";
    const strek = (f, b, dy = 0) => { x.beginPath(); p.forEach((q, i) => x[i ? "lineTo" : "moveTo"](q[0] + .5, q[1] + .5 + dy)); x.lineWidth = b; x.strokeStyle = f; x.stroke(); };
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      x.save(); x.translate(-i * N, -j * N);
      strek("rgba(0,0,0,.35)", .5, .12); strek("#7d0f14", .5); strek("#dc2a2c", .36); strek("rgba(255,255,255,.22)", .08, -.08);
      if (modus !== "slutt" || g.nett === PER_DAG * DAGER.length) { x.setLineDash([.01, 1.6]); x.lineDashOffset = rolig.matches ? 0 : klokke / 160 % 1.61; strek("#ffe9c9", .15); x.setLineDash([]); }
      x.translate(hode[0] + .5, hode[1] + .5); x.rotate(Math.atan2(g.r[1], g.r[0]));
      rr(-.42, -.3, .3, .6, .08, "#7d0f14"); rr(-.24, -.35, .66, .7, .09, "#f3eeec"); rr(-.2, -.13, .34, .26, .05, "#cbbfbc");
      x.fillStyle = "#e0a63a"; for (let k = 0; k < 5; k++) x.fillRect(.2, -.27 + k * .122, .18, .055);
      x.restore();
    }
  }
  function tegn(t) {
    const d = DAGER[g ? g.dag : 0]; x.setTransform(C, 0, 0, C, 0, 0);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { x.fillStyle = d.gulv[(i + j) % 2]; x.fillRect(i, j, 1.02, 1.02); }
    if (!g) return;
    if (g.rist > 0 && !rolig.matches) x.translate(Math.sin(klokke / 18) * .16 * g.rist, Math.cos(klokke / 14) * .12 * g.rist);
    g.hinder.forEach(h => sett(h.type, h.p, h.fodt));
    g.ting.forEach(o => { if (o.liv < 12 && klokke % 300 < 110) return; sett(o.type, o.p, o.fodt, rolig.matches ? 0 : Math.sin(klokke / 260 + o.p[0]) * .05); });
    tegnKabel(t);
    for (const s of g.gnist) { x.globalAlpha = Math.max(0, 1 - s.t / .7); x.fillStyle = s.farge; x.fillRect(s.x - .07, s.y - .07, .14, .14); }
    x.globalAlpha = 1; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 .62px Inter,sans-serif"; x.lineWidth = .16; x.lineJoin = "round";
    for (const o of g.opp) {
      const b = x.measureText(o.tekst).width / 2 + .2, a = Math.min(N - b, Math.max(b, o.p[0])), y = Math.max(.6, o.p[1] - .9 - o.t * .9);
      x.globalAlpha = Math.min(1, (1.3 - o.t) * 3); x.strokeStyle = "rgba(0,0,0,.75)"; x.strokeText(o.tekst, a, y); x.fillStyle = "#fff"; x.fillText(o.tekst, a, y);
    }
    x.globalAlpha = 1;
  }
  function kjor(naa) {
    ramme = requestAnimationFrame(kjor);
    const dt = Math.min(50, naa - sist || 0); sist = naa;
    if (modus !== "pause") klokke += dt;
    let t = 1;
    if (g && modus !== "pause") {
      const s = dt / 1000; g.rist = Math.max(0, g.rist - s * 2.5);
      g.gnist = g.gnist.filter(p => (p.t += s) < .7); for (const p of g.gnist) { p.x += p.vx * s; p.y += p.vy * s; }
      g.opp = g.opp.filter(o => (o.t += s) < 1.3).slice(-2);
      if (modus === "dag" && (g.vent -= dt) <= 0) { modus = "spiller"; skjul(); }
      if (modus === "spiller") { g.tid += dt; const ms = DAGER[g.dag].ms; if (g.tid >= ms) { g.tid -= ms; steg(); } }
    }
    if (g) t = Math.min(1, g.tid / DAGER[g.dag].ms);
    tegn(t);
  }
  addEventListener("resize", mal); mal(); tall();
  const touch = matchMedia("(pointer:coarse)").matches;
  kort("<h3>Kabelkaos</h3><p>Du er nettverkskabelen. Koble alle 30 skjermene på nett før LANet er over, og ikke snubl i deg selv.</p>" +
    "<p>" + (touch ? "Sveip på brettet eller bruk knappene." : "Styr med piltastene eller WASD. Mellomrom gir pause.") + ' Pizza gir ekstra poeng, og strips gjør kabelen kortere.</p><div class="actions"><button type="button" class="red" data-ny>Koble til</button>' + (medArk() ? TOPP : "") + '<button type="button" data-losning>Løsningen</button>' + (husk.ryddet ? '<button type="button" data-tilbake>Legg kablene tilbake</button>' : "") + "</div>");
  ramme = requestAnimationFrame(kjor);
}
/* ---------- Oversikten for redaktøren, i fanen «Nettsiden» ---------- */
const STEG = ["", "Fant første kabel", "Fikk frem kabel 2", "Leste lapp 2", "Fikk frem kabel 3", "Har alle tre lappene", "Kom til spillet"];
$("t-side").insertAdjacentHTML("beforeend", '<div class="panel"><h3>Kabelkaos</h3><p class="muted">Påskeegget i admin: hvem som har funnet det, og hvor langt de andre har kommet. Bare du som redaktør ser denne oversikten.</p><div id="sp-oversikt"></div></div>');
async function oversikt() {
  if (!S.adm || !erRed()) return;
  const n = $("sp-oversikt"), dato = t => t ? new Date(t).toLocaleDateString("no-NO", { day: "numeric", month: "short" }) : "–";
  if (!medArk()) { n.innerHTML = '<p class="muted">Kommer når Apps Script er oppdatert.</p>'; return; }
  try {
    const l = (await api("spillOversikt", { kode: S.kode })).spillere.sort((a, b) => b.steg - a.steg || b.best - a.best || b.sist - a.sist);
    n.innerHTML = l.length ? '<table class="stack"><thead><tr><th>Spillernavn</th><th>Fremgang</th><th>Kom til spillet</th><th>Rekord</th><th>Sist aktiv</th></tr></thead><tbody>' + l.map(p => "<tr><td><b>" + esc(p.navn) + "</b></td><td>" + p.steg + " av 6: " + STEG[p.steg] + "</td><td>" + dato(p.kom) + "</td><td>" + (p.best ? p.best + " poeng" + (p.nett ? ", " + p.nett + " på nett" : "") : "–") + "</td><td>" + dato(p.sist) + "</td></tr>").join("") + "</tbody></table>" : '<p class="muted">Ingen har funnet noe ennå.</p>';
  } catch (err) { n.innerHTML = '<p class="muted">' + esc(err.message) + "</p>"; }
}
document.querySelector('.admin-nav [data-t="side"]').addEventListener("click", oversikt);
if (S.tab === "side") oversikt();
if (husk.usendt) send();

// Lappene lukkes også med Escape
addEventListener("keydown", e => { if (e.key === "Escape" && lukk) lukk(); });
})();
