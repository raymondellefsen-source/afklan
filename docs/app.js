(() => {
// Testsiden (?test=1) snakker aldri med Apps Script. Den bruker eksempeldataene under, og husker endringene i denne nettleseren.
const TEST = new URLSearchParams(location.search).get("test") === "1";
const API = TEST ? "" : (window.AFK_API_URL || "").trim();
const FRA_ADMIN = TEST ? "afk-test-fra-admin" : "afk-fra-admin";
const KODE = TEST ? "afk-test-kode" : "afk-kode"; // egen nøkkel, så den ekte koden aldri brukes på testsiden
const DEMO = !API;
const SERVER = 4; // VERSJON i apps-script/Code.gs som nettsiden trenger
const NYESTE = 13; // VERSJON i Code.gs med alt nettsiden kan bruke. Testsiden og demomodus later som de har den
const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const S = { tur: [], ev: null, status: "stengt", lan: [], pub: [], antall: 0, fullt: false, adm: null, kode: "", tab: "neste", filter: "alle", done: false, loaded: false, versjon: 0, tx: {}, rolle: "" };

/* ---------- Dato og status ---------- */
const M = ["januar","februar","mars","april","mai","juni","juli","august","september","oktober","november","desember"];
const dp = s => { const [y,m,d] = String(s||"").split("-").map(Number); return { y, m, d } };
// Alltid norsk tid, også på en enhet som står på en annen tidssone
const oslo = ms => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "medium" }).format(ms);
const today = () => oslo(Date.now()).slice(0, 10);
// Klokken nå i Norge, til å sammenligne med tidene i programmet (timeline() i docs/tools.js)
const naa = () => new Date(oslo(Date.now() + (S.skew || 0)).replace(" ", "T"));
const fd = (s, year) => { if (!s) return "–"; const x = dp(s); if (!x.m) return s; return x.d+". "+M[x.m-1]+(year || x.y !== dp(today()).y ? " "+x.y : "") };
function span(fra, til, periode) {
  if (!fra) return periode || "Dato kommer";
  const a = dp(fra), b = dp(til || fra), y = a.y !== dp(today()).y ? " " + b.y : "";
  if (a.y === b.y && a.m === b.m) return (a.d === b.d ? a.d : a.d + ".–" + b.d) + ". " + M[b.m-1] + y;
  if (a.y === b.y) return a.d + ". " + M[a.m-1] + " – " + fd(til);
  return fd(fra, 1) + " – " + fd(til, 1);
}
const varLan = () => S.ev?.fra ? dp(S.ev.fra).m <= 6 : !/høst/i.test(S.ev?.navn || "");
// BUK-alder: på høsten de som fyller 13 det året og eldre. På våren må de fylle minst 14 det året. Uten dato er året ukjent.
const fodt = () => S.ev?.fra ? dp(S.ev.fra).y - (varLan() ? 14 : 13) : 0;
const hvemKan = () => fodt() ? "De i BUK-alder: du må være født i " + fodt() + " eller tidligere." : TEKSTER.find(t => t[0] === "hvem")[2];
const range = () => S.ev ? span(S.ev.fra, S.ev.til) : "–";
// Lokal midnatt for en dato (ÅÅÅÅ-MM-DD), pluss dager
const at = (s, addDays) => { const x = dp(s); return new Date(x.y, x.m-1, x.d + (addDays||0)).getTime() };
// «pagar» mens LANet varer, «ingen» når neste LAN ikke har fått dato ennå, ellers «kommer»
function phase() {
  const e = S.ev, d = today();
  if (!e || !e.fra || d > (e.til || e.fra)) return "ingen";
  return d >= e.fra ? "pagar" : "kommer";
}
const daysTo = s => Math.round((at(s) - at(today())) / 864e5);
// LANet som er over, i tre uker, like lenge som det går an å gi tilbakemelding (TILBAKE_DAGER i Code.gs). Neste LAN kan ha fått dato imens.
// Før en admin avslutter LANet, ligger det i S.ev, og etterpå i «Tidligere LAN»
function ferdigLan() {
  if (!S.ev || phase() === "pagar") return null;
  const l = [phase() === "ingen" && S.ev, ...S.lan.filter(l => l.status === "tidligere")].filter(l => l && l.fra && (l.til || l.fra) < today());
  return l.sort((a, b) => a.fra < b.fra ? 1 : -1).find(l => daysTo(l.til || l.fra) >= -21) || null;
}
// Når neste LAN er, enten det er satt opp som neste LAN eller bare står i «Kommende LAN»
const nesteDato = () => { const l = [phase() === "kommer" && S.ev, ...S.lan.filter(l => l.status === "kommende" && !l.plan?.skjult)].filter(l => l && l.fra > today()).sort((a, b) => a.fra < b.fra ? -1 : 1)[0]; return l ? span(l.fra, l.til) : ""; };

// Ikke påmeldt før en admin har krysset av «Betalt». Samme regel som erPameldt() i Code.gs
const erPameldt = p => !!p.betalt || !(+S.ev?.pris > 0);
function calcStatus(ev, fullt) {
  const d = today();
  if (!ev.open || ev.fra && d > (ev.til || ev.fra)) return "stengt";
  if (ev.apner && d < ev.apner) return "snart";
  if (ev.frist && d > ev.frist) return "stengt";
  if (fullt) return "fullt";
  return "apen";
}
function statusInfo() {
  const e = S.ev, st = S.status;
  if (!e) return { st: "stengt", title: "Laster …", text: "" };
  if (st === "apen") {
    const n = e.frist ? daysTo(e.frist) : null;
    // Den siste uken blir fristen tydeligere (haster 1), fra tre dager før kommer linjen øverst (2), og siste dag er alt rødt (3)
    const haster = n === null || n > 7 ? 0 : n > 3 ? 1 : n > 0 ? 2 : 3;
    const when = n === null ? "" : n === 0 ? "Påmeldingen stenger i kveld ved midnatt." : n === 1 ? "Fristen er i morgen, " + fd(e.frist) + "." : "Frist " + fd(e.frist) + ".";
    const title = haster === 3 ? "Siste dag for påmelding!" : n === 1 ? "Påmeldingen stenger i morgen" : haster ? "Bare " + n + " dager til fristen" : "Påmeldingen er åpen";
    return { st, haster, title, text: when, target: e.frist ? at(e.frist, 1) : null, tlabel: "Påmeldingen stenger om" };
  }
  if (st === "fullt") return { st, title: "LANet er fullt", text: "Alle plassene er tatt. Ta kontakt med " + (lanKontakt().navn || genKontakt().navn || "de ansvarlige for LANet") + " hvis du lurer på noe." };
  if (st === "snart") return { st, title: "Påmeldingen åpner " + fd(e.apner), text: "", target: at(e.apner), tlabel: "Påmeldingen åpner om" };
  if (e.fra && today() > (e.til || e.fra)) return { st, title: "Påmeldingen er stengt", text: "LANet er over. Neste LAN kommer her på siden." };
  // Slått av, men har ikke vært åpen: si når den åpner. «Stengt» er bare for når fristen er ute, eller admin har stengt den underveis.
  const past = e.frist && today() > e.frist, senere = e.apner && today() < e.apner;
  if (!past && senere) return { st: "snart", title: "Påmeldingen åpner " + fd(e.apner), text: "" };
  if (!past && !e.apner && !S.antall) return { st: "venter", title: "Påmeldingen er ikke åpnet ennå", text: "Datoen for når den åpner, kommer her." };
  return { st, title: "Påmeldingen er stengt", text: (past ? "Fristen var " + fd(e.frist) + ". " : "") + "Vil du fortsatt være med? Ta kontakt med " + (lanKontakt().navn || genKontakt().navn || "de ansvarlige for LANet") + "." };
}

/* ---------- Demo-data ---------- */
const plus = n => { const x = dp(today()), d = new Date(x.y, x.m-1, x.d+n); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0") };
const AG_KORT = "Fredag\n18:00 Opprigg\n18:30 Oppstart\n\nLørdag\n10:00 Frokost\n18:00 Middag\n\nSøndag\n10:00 Frokost\n16:00 Vask";
const demoEv = { agenda: AG_KORT, navn: "AFK LAN Vår 2027", sted: "Dal Gård", fra: plus(40), til: plus(42), apner: "", frist: plus(30), pris: 300, vipps: "https://qr.vipps.no/box/47bf0e97-e51d-4305-9a24-9f7ddb8983e3/pay-in", open: true, info: "", kontaktnavn: "", kontakttlf: "", kontaktepost: "post@example.no", gruppe: "" };
let demoLan = [{id:"t1",status:"tidligere",navn:"LAN Vår 2024",periode:"Vår 2024",fra:"",til:"",sted:"Dal Gård",deltakere:"",notat:""},{id:"t4",status:"tidligere",navn:"LAN Høst 2025",periode:"",fra:"2025-11-21",til:"2025-11-23",sted:"Dal Gård",deltakere:35,notat:""},{id:"k1",status:"kommende",navn:"LAN Høst 2027",periode:"Høst 2027",fra:"",til:"",sted:"Dal Gård",deltakere:"",notat:""}];
const demoData = { planer: {}, tekster: null, bordoppsett: null, turneringer: [], premier: null, sjekkliste: null, budsjett: null, erfaringer: null, meldinger: null,
  spill: [{ id: "sx1", navn: "Lagg-Lars", steg: 6, best: 610, nett: 30, kom: Date.now() - 3 * 864e5, sist: Date.now() - 864e5 }, { id: "sx2", navn: "PotetPC", steg: 6, best: 240, nett: 17, kom: Date.now() - 2 * 864e5, sist: Date.now() - 2 * 864e5 }, { id: "sx3", navn: "Pinglatt", steg: 3, best: 0, nett: 0, kom: 0, sist: Date.now() - 36e5 }] };
const demoKode = { admin: "demo", redaktor: "redaktor" };
let demoKopier = [{ id:"k1", navn:"AFK LAN – Påmeldinger (nettside) – 2026-12-20 18.30", url:"#admin", tid:Date.now() - 5 * 864e5 }];
let demoP = [["Ola Nordmann",16,"Kari Nordmann",1],["Sara Hansen",15,"Per Hansen",1],["Jonas Berg",19,"",1],["Emil Johansen",14,"Tone Johansen",0],["Nora Larsen",16,"Geir Larsen",0]]
  .map((a,i) => ({ id:"d"+i, navn:a[0], alder:a[1] < 18 ? "Under 18" : "18+", tlf:"900 00 00"+i, utstyr:"PC", fnavn:a[2], ftlf:"911 00 00"+i, info:i === 1 ? "Nøtter" : "", betalt:!!a[3], sagt:i === 4 ? plus(0) + " 17:42" : "", vask:false, mott:false }));
const kort = n => { const d = n.split(/\s+/).filter(Boolean); return d.length < 2 ? (d[0]||"") : d[0]+" "+d[d.length-1][0]+"." };
function demoPrem() {
  const p = demoData.premier || {}, t = p.trekning;
  const lag = x => x.kilde?.startsWith("t:") && !demoP.some(d => d.navn === x.vinner); // som offentligePremier() i Code.gs
  return { liste: (p.liste || []).filter(x => x.vist && x.vinner).map(x => ({ navn: x.navn, vinner: lag(x) ? x.vinner : kort(x.vinner) })), melding: p.melding || "",
    trekning: t ? { id: t.id, premie: t.premie, tid: t.tid, widx: t.widx, vinner: kort(t.vinner), kandidater: t.kandidater.map(kort) } : null };
}
// Testsiden: les før og skriv etter hvert kall, så storskjermen i en annen fane følger med
const TESTLAGER = "afk-test-v1";
function lesTest() {
  try {
    const t = JSON.parse(localStorage.getItem(TESTLAGER)); if (!t) return;
    Object.assign(demoEv, t.ev); Object.assign(demoData, t.data); Object.assign(demoKode, t.kode);
    demoLan = t.lan; demoP = t.P; demoKopier = t.kopier;
  } catch {}
}
function lagreTest() { try { localStorage.setItem(TESTLAGER, JSON.stringify({ ev: demoEv, data: demoData, kode: demoKode, lan: demoLan, P: demoP, kopier: demoKopier })); } catch {} }
// Det samme som «Jeg er påmeldt», Hall of fame og tilbakemelding i Code.gs, for testsiden og demomodus
Object.assign(demoData, {
  avstemning: { apen: true, spill: ["CS 2", "Minecraft", "Rocket League", "Fortnite", "Battlefield 2", "Brawlhalla"].map((navn, i) => ({ id: "g" + i, navn })) },
  stemmer: { d0: { s: ["g0", "g1"], t: ["g0"], f: "" }, d1: { s: ["g1", "g2"], t: ["g2"], f: "Lethal Company" }, d2: { s: ["g0", "g4"], t: ["g0", "g2"], f: "" }, d3: { s: ["g3", "g0"], t: [], f: "" } },
  turpam: [{ id: "tp1", navn: "CS 2", str: 2, apen: true }, { id: "tp2", navn: "Rocket League", str: 1, apen: true }],
  turSvar: { tp1: { lag: [{ id: "l1", navn: "Fiberfolket", m: ["d0", "d2"] }, { id: "l2", navn: "Lagg AS", m: ["d3"] }], leter: ["d1"] }, tp2: { lag: [], leter: ["d1", "d2"] } },
  romliste: { vis: true, ekstra: [], sov: { rom: [["r1", "AK-avdeling", "Jonas B."], ["r2", "BUK-rommet", ""], ["r3", "Festsalen", ""], ["r4", "Trapperommet", ""]].map(([id, navn, ansv]) => ({ id, navn, ansv })), hvem: { d0: "r1", d1: "r2", d2: "r1" } },
    vask: { rom: [["v1", "Kjøkken"], ["v2", "Gymsalen"], ["v3", "Foajeen"], ["v4", "WC"]].map(([id, navn]) => ({ id, navn, ansv: "" })), hvem: { d0: "v1", d1: "v2" } } },
  hall: { t4: [{ hva: "Counter-Strike", hvem: "Lag Eksempel" }, { hva: "Beste outfit", hvem: "Ola N." }] }, ansvar: null, ansvarMal: null, forrigeAnsvar: [],
  svar: [{ navn: "LAN Høst 2025", lan: "t4", karakter: 5, bra: "Turneringene og pizzaen", bedre: "Mer tid til vask" }, { navn: "LAN Høst 2025", lan: "t4", karakter: 4, bra: "God stemning", bedre: "" }]
});
const demoLever = t => { const s = demoData.turSvar?.[t] || {}, er = id => demoP.some(p => p.id === id && demoInne(p)); return { lag: (s.lag || []).map(l => ({ ...l, m: l.m.filter(er) })).filter(l => l.m.length), leter: (s.leter || []).filter(er) }; };
const demoTilbake = () => { const apen = l => l.fra && (l.til || l.fra) <= today() && daysTo(l.til || l.fra) >= -21; return apen(demoEv) ? { id: "naa", navn: demoEv.navn } : demoLan.find(l => l.status === "tidligere" && apen(l)) || null; };
const demoInne = p => p.betalt || !(+demoEv.pris > 0), demoFullt = () => +demoEv.maks > 0 && demoP.length >= +demoEv.maks;
function demoMeg(id) {
  const p = demoP.find(x => x.id === id); if (!p) throw new Error("Fant ikke påmeldingen din. Finn den igjen med navn og mobilnummer.");
  const st = demoData.stemmer?.[id] || {}, tur = {}, ut = { ok: true, id, navn: kort(p.navn), pameldt: demoInne(p), sagt: !!p.sagt, s: st.s || [], t: st.t || [], f: st.f || "", tur };
  for (const t of demoData.turpam || []) { const s = demoLever(t.id), l = s.lag.find(x => x.m.includes(id)); if (l) tur[t.id] = l.id; else if (s.leter.includes(id)) tur[t.id] = "leter"; }
  if (ut.pameldt) Object.assign(ut, demoRom(id));
  return ut;
}
const demoRom = id => { const r = demoData.romliste, ut = {}; if (r?.vis) for (const k of ["sov", "vask"]) { const x = r[k].rom.find(y => y.id === r[k].hvem[id]); if (x) ut[k] = { navn: x.navn, ansv: x.ansv }; } return ut; };
// Eksempeltekster. De ekte ligger i Code.gs (PRAKTISK), så de ikke kan leses her
const DEMO_PRAKTISK = { foStart: "Eksempel: når dere kan komme.", foSov: "Eksempel: hvor alle sover, og hva de må ha med.", foMat: "Eksempel: om mat og allergier.", foSlutt: "Eksempel: om vasken, og når dere kan hente." };
const demoPraktisk = () => ({ ...DEMO_PRAKTISK, ...demoData.praktisk });
// Små skrivefeil i fornavnet godtas, som navnAvstand() i Code.gs (den tåler også doble fornavn og aksenter)
function demoFinn(felt, navn, tlf) {
  const s = v => String(v).replace(/\D/g, ""), f = v => v.trim().toLowerCase().split(/\s+/)[0], n = f(navn);
  const feil = (a, b) => { let r = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(r[j] + 1, q[j - 1] + 1, r[j - 1] + (a[i - 1] !== b[j - 1])); r = q; } return r[b.length]; };
  return demoP.filter(p => p[felt] && s(p[felt]) === s(tlf)).map(p => ({ p, d: feil(n, f(p.navn)) })).filter(x => x.d <= (Math.min(n.length, f(x.p.navn).length) < 6 ? 1 : 2)).sort((a, b) => a.d - b.d)[0]?.p;
}
function demoBarn(b) {
  const p = demoFinn("ftlf", b.navn, b.tlf);
  if (!p) throw new Error("Fant ingen påmelding med det navnet og nummeret." + (TEST ? " Prøv «Ola» og 911 00 000, eller «Emil» og 911 00 003." : ""));
  if (!demoInne(p)) return { ok: true, navn: kort(p.navn), pameldt: false, sagt: !!p.sagt };
  const tur = (demoData.turpam || []).flatMap(t => { const s = demoLever(t.id), l = s.lag.find(x => x.m.includes(p.id)); return l || s.leter.includes(p.id) ? [{ navn: t.navn, str: t.str, lag: l?.navn || "" }] : []; });
  return { ok: true, navn: kort(p.navn), pameldt: true, tur, ...demoRom(p.id) };
}
function demoMer(a, b) {
  const navn = id => kort(demoP.find(p => p.id === id).navn);
  if (a === "offentlig") {
    const av = demoData.avstemning, st = Object.entries(demoData.stemmer || {}).filter(([id]) => demoP.some(p => p.id === id && demoInne(p))).map(x => x[1]), n = (k, id) => st.filter(x => x[k].includes(id)).length, t = demoTilbake();
    return { avstemning: av?.apen ? { spill: av.spill.map(x => ({ ...x, s: n("s", x.id), t: n("t", x.id) })) } : null, hall: demoData.hall || {}, romVis: !!demoData.romliste?.vis, tilbake: t && { navn: t.navn, kode: "eksempel" },
      turpam: (demoData.turpam || []).map(t => { const s = demoLever(t.id); return { ...t, lag: s.lag.map(l => ({ ...l, m: l.m.map(navn) })), leter: s.leter.map(navn) }; }) };
  }
  if (a === "meg") return demoMeg(b.id);
  if (a === "sagtBetalt") { const ider = b.navn ? [demoFinn("ftlf", b.navn, b.tlf)?.id] : b.ider; for (const p of demoP) if (ider.includes(p.id) && !demoInne(p) && !p.sagt) p.sagt = oslo(Date.now()).slice(0, 16); return { ok: true }; }
  if (a === "barn") return demoBarn(b);
  if (a === "finnMeg") {
    const p = demoFinn("tlf", b.navn, b.tlf);
    if (!p) throw new Error("Fant ingen påmelding med det navnet og nummeret." + (TEST ? " Prøv «Ola» og 900 00 000." : "")); return demoMeg(p.id);
  }
  if ((a === "stem" || a === "turMeld" && b.gjor !== "av") && !demoMeg(b.id).pameldt) throw new Error("Du kan være med på dette når betalingen er bekreftet.");
  if (a === "stem") { demoMeg(b.id); (demoData.stemmer = demoData.stemmer || {})[b.id] = { s: b.s, t: b.t, f: b.f }; return demoMeg(b.id); }
  if (a === "turMeld") {
    demoMeg(b.id); const t = demoData.turpam.find(x => x.id === b.tur), s = demoLever(b.tur), full = s.lag.find(l => l.id === b.lag);
    if (!t.apen) throw new Error("Påmeldingen til turneringen er stengt. Ta kontakt med de ansvarlige for LANet.");
    if (b.gjor === "bli" && full.m.length >= t.str) throw new Error("Laget er fullt.");
    for (const l of s.lag) l.m = l.m.filter(x => x !== b.id); s.leter = s.leter.filter(x => x !== b.id);
    if (b.gjor === "bli") full.m.push(b.id); else if (b.gjor === "nytt") s.lag.push({ id: "l" + Date.now(), navn: b.navn, m: [b.id] }); else if (b.gjor !== "av") s.leter.push(b.id);
    (demoData.turSvar = demoData.turSvar || {})[b.tur] = s; return demoMeg(b.id);
  }
  if (a === "tilbake") { const t = demoTilbake(); demoData.svar.push({ navn: t.navn, lan: t.id, karakter: b.karakter, bra: b.bra, bedre: b.bedre }); return { ok: true }; }
}
demoData.skjerm = "eksempel";
// Testsiden sender aldri noe til Telegram. Den later som koblingen gikk bra
demoData.varsel = { bot: "eksempel_bot", hoved: null, pamelding: { navn: "Kari Eksempel", pa: true }, kontakt: null, gruppe: { navn: "LAN-Masters", pa: true } };
function demoVarsel(b, rolle) {
  const v = demoData.varsel, ut = {};
  if (b.gjor === "bot") { if (rolle !== "redaktor") throw new Error("Bare redaktøren har tilgang til dette."); demoData.varsel = { bot: b.nokkel ? "eksempel_bot" : "", hoved: null, pamelding: null, kontakt: null, gruppe: null }; }
  if (b.gjor === "kobling") ut.lenke = "https://t.me/";
  if (b.gjor === "sjekk") { v[b.hvem] = { navn: b.hvem === "gruppe" ? "LAN-Masters" : "Ola Eksempel", pa: true }; ut.funnet = true; }
  if (b.gjor === "slaa") v[b.hvem].pa = b.pa;
  if (b.gjor === "fjern") v[b.hvem] = null;
  if (b.gjor === "prove") ut.sendt = ["hoved", "pamelding", "kontakt", "gruppe"].filter(k => v[k]?.pa).length;
  return { ok: true, ...ut, varsel: demoData.varsel };
}
function demoTurRett(b) {
  const t = demoData.turpam.find(x => x.id === b.tur), s = demoLever(b.tur), l = s.lag.find(x => x.id === b.lag);
  if (l) { s.lag = s.lag.filter(x => x !== l); s.leter.push(...l.m); }
  else { for (const x of s.lag) while (x.m.length < t.str && s.leter.length) x.m.push(s.leter.shift()); while (s.leter.length) { const m = s.leter.splice(0, t.str); s.lag.push({ id: "l" + Date.now() + s.leter.length, navn: "Laget til " + kort(demoP.find(p => p.id === m[0]).navn), m }); } }
  (demoData.turSvar = demoData.turSvar || {})[b.tur] = s; return { ok: true };
}
function demoMerSlutt(id, vinnere) {
  if (vinnere?.length) demoData.hall = { ...demoData.hall, [id]: vinnere };
  for (const x of demoData.svar) if (x.lan === "naa") x.lan = id;
  const a = demoData.ansvar || [], ren = l => l.map(x => ({ ...x, ok: false })), r = demoData.romliste;
  demoData.forrigeAnsvar = a.filter(x => x.hvem).map(x => x.navn + ": " + x.hvem);
  if (demoData.ansvar) demoData.ansvarMal = a.map(x => ({ ...x, hvem: "", opp: ren(x.opp), vite: ren(x.vite) }));
  if (r) { r.vis = false; r.ekstra = []; for (const k of ["sov", "vask"]) { r[k].hvem = {}; r[k].rom.forEach(x => { x.ansv = ""; }); } }
  if (demoData.avstemning) demoData.avstemning.apen = false;
  Object.assign(demoData, { ansvar: null, stemmer: null, turpam: [], turSvar: null });
}
const testRolle = () => { try { return localStorage.getItem("afk-test-rolle") === "redaktor" ? "redaktor" : "admin"; } catch { return "admin"; } };
// Flytter datoene, så admin kan se siden slik den er på ulike tidspunkt
const FASER = { for: [9, 30, 40], apen: [null, 30, 40], siste: [null, 0, 10], stengt: [null, -2, 7], pagar: [null, -7, -1], etter: [null, -9, -4],
  // Som en som er påmeldt. Siste tall er klokkeslettet siden later som det er
  mfor: [null, 30, 40], mdag: [null, -7, -1, "17:30"], mvask: [null, -7, -2, "14:30"], metter: [null, -9, -4],
  // LANet er avsluttet av en admin, og neste LAN er satt opp
  neste: [20, 60, 80], nesteapen: [null, 60, 80], lenge: [null, -35, -25] };
function testFase(f) {
  lesTest(); const [apner, frist, fra, kl] = FASER[f];
  demoData.skew = kl ? new Date(today() + "T" + kl) - new Date(oslo(Date.now()).replace(" ", "T")) : 0;
  Object.assign(demoEv, { navn: demoEv.navn || "AFK LAN Vår 2027", open: true, apner: apner == null ? "" : plus(apner), frist: plus(frist), fra: plus(fra), til: plus(fra + 2) });
  demoLan = demoLan.filter(l => l.id !== "sist"); demoData.varMed = null;
  if (f.startsWith("neste")) {
    demoLan.push({ id: "sist", status: "tidligere", navn: "AFK LAN Høst 2026", periode: "", fra: plus(-4), til: plus(-2), sted: "Dal Gård", deltakere: 32, notat: "" }); demoData.varMed = ["gammel"];
    lagreMine([{ navn: "Ola Nordmann", id: "gammel", lan: "AFK LAN Høst 2026", fra: plus(-4), pameldt: true }]);
  }
  if (!demoEv.agenda || (f[0] === "m" && demoEv.agenda === AG_KORT)) demoEv.agenda = AG_STD;
  if (f[0] === "m") {
    const p = demoP.find(demoInne); if (p) lagreMine([{ navn: p.navn, id: p.id, lan: demoEv.navn, fra: demoEv.fra, pameldt: true }]);
    if (f === "mdag" || f === "mvask") for (const t of demoData.turpam || []) t.apen = false;
    if (demoData.avstemning) demoData.avstemning.apen = f === "mfor";
    location.hash = "#min";
  }
  lagreTest();
}
// Det samme som offentlig() og filtrer() i Code.gs
const demoAlt = base => ({ ...base(), ...demoMer("offentlig"), lan: demoLan.filter(l => !demoData.planer[l.id]?.skjult), tekster: demoData.tekster || {}, turneringer: (demoData.turneringer || []).filter(t => t.publisert), premier: demoPrem(), naa: Date.now() + (demoData.skew || 0), antall: demoP.filter(demoInne).length, fullt: demoFullt(), deltakere: demoP.filter(demoInne).map(p => ({ navn: kort(p.navn) })), praktisk: demoPraktisk() });
const demoFilter = (d, skjerm) => { const { praktisk, ...ut } = d; return { ...ut, inne: false, tilbake: d.tilbake && { navn: d.tilbake.navn }, harProgram: !!d.ev.agenda, harTur: !!(d.turneringer.length || d.turpam.length), deltakere: [], turpam: [], ev: { ...d.ev, info: d.ev.info.replace(TG_LINJE, ""), ...(skjerm ? {} : { agenda: "" }) }, ...(skjerm ? {} : { turneringer: [], premier: { liste: [], trekning: null, melding: "" } }) }; };
async function demo(a, b) {
  await new Promise(r => setTimeout(r, 150));
  if (TEST) lesTest();
  if (a === "besok") return { ok: true };
  const base = () => ({ versjon: NYESTE, ev: demoEv, status: calcStatus(demoEv, demoFullt()), lan: demoLan });
  const m = demoMer(a, b); if (m) return m;
  if (a === "public") return demoFilter(demoAlt(base));
  if (a === "skjerm") return b.k === demoData.skjerm ? demoFilter(demoAlt(base), true) : { ...demoFilter(demoAlt(base)), sperret: true };
  if (a === "alt") {
    let ok = !!b.kode || (b.ider || []).some(id => demoP.some(p => p.id === id && demoInne(p)));
    if (!ok && b.navn) try { ok = demoBarn(b).pameldt; } catch {}
    const d = demoAlt(base); if (ok) return { ...d, inne: true };
    // Etter at LANet er avsluttet, får de som var med, fortsatt koden til tilbakemeldingen, som i Code.gs
    return { ...demoFilter(d), ...((b.ider || []).some(id => demoData.varMed?.includes(id)) ? { tilbake: d.tilbake } : {}) };
  }
  if (a === "register") { const d = b.data, id = "d"+Date.now(); demoP.push({ id, ...d, betalt:false, vask:false, mott:false }); return { ok:true, id, navn:d.navn }; }
  const rolle = { [demoKode.admin]: "admin", [demoKode.redaktor]: "redaktor" }[b.kode], lanPlan = () => demoLan.map(l => ({ ...l, plan: demoData.planer[l.id] || null }));
  if (!rolle) throw new Error("Feil kode. I demomodus er kodene «demo» (admin) og «redaktor».");
  if (rolle !== "redaktor" && ["koder","kopier","kopiSlett","slettPrivat","besokTall","spillOversikt"].includes(a)) throw new Error("Bare redaktøren har tilgang til dette.");
  if (a === "koder") { for (const k of ["admin","redaktor"]) if (b[k]) demoKode[k] = b[k]; return { ok:true }; }
  if (a === "kopier" || a === "kopiSlett") { if (b.id) demoKopier = demoKopier.filter(k => k.id !== b.id); return { ok:true, kopier: demoKopier }; }
  if (a === "slettPrivat") { demoP.forEach(p => { p.fnavn = p.ftlf = p.info = p.kommentar = ""; }); return { ok:true }; }
  if (a === "spillOversikt") return { ok:true, spillere: demoData.spill };
  if (a === "spill") {
    let p = demoData.spill.find(x => x.id === b.id); if (!p) demoData.spill.push(p = { id: b.id, steg: 0, best: 0, nett: 0, kom: 0 });
    p.navn = b.navn; p.sist = Date.now(); for (const k of ["steg", "best", "nett"]) p[k] = Math.max(p[k], b[k]); if (p.steg === 6) p.kom = p.kom || p.sist;
    return p.steg < 6 ? { ok:true } : { ok:true, toppliste: demoData.spill.filter(x => x.steg === 6 && x.best).sort((x, y) => y.best - x.best).map(x => ({ navn: x.navn, best: x.best, nett: x.nett, meg: x === p })) };
  }
  if (a === "besokTall") return { ok:true, idag: today(), dager: Object.fromEntries([...Array(14)].map((_, i) => [plus(-i), [3 + (i * 7) % 11, 9 + (i * 13) % 29]])) };
  if (a === "deltaker") { Object.assign(demoP.find(p => p.id === b.id), b.data); return { ok:true }; }
  if (a === "lanStart") {
    const l = demoLan.find(x => x.id === b.id), p = demoData.planer[b.id] || {};
    if (!l.fra) throw new Error("Legg inn datoen først.");
    if (demoP.length || demoEv.til >= today()) throw new Error("«" + demoEv.navn + "» ligger allerede som neste LAN. Avslutt det først.");
    Object.assign(demoEv, { navn:l.navn, sted:l.sted, fra:l.fra, til:l.til || l.fra, apner:p.apner || "", frist:p.frist || "", agenda:p.agenda || "", info:p.info || "", ansvarlige:p.ansvarlige || "", open:!!p.apner }, p.pris ? { pris:p.pris } : {});
    demoLan = demoLan.filter(x => x !== l); return { ok:true };
  }
  if (a === "adminRegister") { demoP.push({ id:"d"+Date.now(), ...b.data, vask:false, mott:false }); return { ok:true }; }
  if (a === "backup") { const k = { id:"k"+Date.now(), navn:"AFK LAN – Påmeldinger (kopi)", url:"#admin", tid:Date.now() }; demoKopier.unshift(k); return { ok:true, navn:k.navn }; }
  if (a === "admin") return { ok:true, rolle, ...(rolle === "redaktor" ? { adminKode: demoKode.admin } : {}), ...base(), lan: lanPlan(), deltakere: demoP, praktisk: demoPraktisk(), praktiskStd: DEMO_PRAKTISK, varsel: demoData.varsel, skjermKode: demoData.skjerm };
  if (a === "update") { demoP.find(p => p.id === b.id)[b.felt] = b.verdi; return { ok:true }; }
  if (a === "delete") { demoP = demoP.filter(p => p.id !== b.id); return { ok:true }; }
  if (a === "settings") { Object.assign(demoEv, b.ev); return { ok:true, ev: demoEv }; }
  if (a === "lanSave") { const { plan, ...l } = b.lan; if (l.id) Object.assign(demoLan.find(x => x.id === l.id), l); else demoLan.push(Object.assign(l, { id:"n"+Date.now() })); demoData.planer[l.id] = plan; return { ok:true, lan: lanPlan() }; }
  if (a === "lanDelete") { demoLan = demoLan.filter(x => x.id !== b.id); return { ok:true, lan: lanPlan() }; }
  if (a === "dataGet") return { ok:true, verdi: demoData[b.key] ?? null };
  if (a === "dataSet") { const v = JSON.parse(JSON.stringify(b.verdi)); if (v && v.trekning && v.trekning.ny) { v.trekning.tid = Date.now(); delete v.trekning.ny; } demoData[b.key] = v; return { ok:true }; }
  if (a === "tilbakeSvar") return { ok:true, svar: demoData.svar };
  if (a === "turRett") return demoTurRett(b);
  if (a === "varsel") return demoVarsel(b, rolle);
  if (a === "skjermNy") return { ok: true, skjermKode: demoData.skjerm = "eksempel" + Date.now() };
  if (a === "avslutt") { for (const k of ["hoved", "pamelding", "kontakt"]) demoData.varsel[k] = null; const id = "a"+Date.now(), g = demoData.budsjett || {}; demoMerSlutt(id, b.vinnere); demoData.erfaringer = { ...demoData.erfaringer, [id]: { fakta: { pameldt: demoP.filter(demoInne).length, venter: demoP.filter(p => !demoInne(p)).length, mott: demoP.filter(p => p.mott).length, betalt: demoP.filter(p => p.betalt).length, u18: demoP.filter(p => p.alder === "Under 18").length, pris: demoEv.pris, frist: demoEv.frist, mat: g.mat || 0, premieutgift: g.premier || 0, annet: g.annet || 0, agenda: demoEv.agenda, pakkeliste: demoEv.pakkeliste || "", premier: (demoData.premier?.liste || []).map(p => p.navn), turneringer: demoData.turneringer.map(t => t.navn), sjekkliste: (demoData.sjekkliste || []).map(x => (x.ok ? "✓ " : "○ ") + x.t), ansvar: demoData.forrigeAnsvar } } }; demoLan.push({ id, status:"tidligere", navn:demoEv.navn, fra:demoEv.fra, til:demoEv.til, sted:demoEv.sted, deltakere:demoP.filter(p => demoInne(p) || p.mott).length, periode:"", notat:"" }); const n = demoP.length; demoData.varMed = demoP.filter(p => demoInne(p) || p.mott).map(p => p.id); demoP = []; Object.assign(demoEv, { open:false, fra:"", til:"", apner:"", frist:"", agenda:"", info:"" }); Object.assign(demoData, { turneringer: [], premier: null, budsjett: null, sjekkliste: demoData.sjekkliste && demoData.sjekkliste.map(x => ({ t: x.t, ok: false })) }); return { ok:true, arkivert:n }; }
}

/* ---------- API ---------- */
// Telegram-gruppa for LANet ligger som siste linje i «info» i arket. Da tømmes den når LANet avsluttes, og Code.gs trenger ikke et eget felt.
const TG = /^https:\/\/(t|telegram)\.me\/\S+$/i, TG_LINJE = /(?:^|\r?\n)Telegram-gruppe: *(\S*)[ \t]*$/i;
// Telegram-navnet til kontaktpersonen for LANet ligger på linjen over. Den er synlig for alle, for Code.gs tar bare bort linjen med gruppa for dem som ikke er påmeldt.
// «ring» betyr at nummeret skal ringes i stedet for å åpne Telegram.
const TGK_LINJE = /(?:^|\r?\n)Telegram-kontakt:( ring)?(?: @(\w+))?[ \t]*$/i;
const delInfo = ev => {
  let info = ev.info || ""; const ta = re => { const m = info.match(re); if (m) info = info.slice(0, m.index).trimEnd(); return m; };
  const g = ta(TG_LINJE), k = ta(TGK_LINJE);
  return { ...ev, info, telegram: g && TG.test(g[1]) ? g[1] : "", kontakttg: k?.[2] || "", kontaktring: !!k?.[1] };
};
const samleInfo = ({ telegram, kontakttg, kontaktring, ...ev }) => telegram == null ? ev : { ...ev, info: [ev.info, (kontakttg || kontaktring) && "Telegram-kontakt:" + (kontaktring ? " ring" : "") + (kontakttg ? " @" + kontakttg : ""), telegram && "Telegram-gruppe: " + telegram].filter(Boolean).join("\n") };
async function api(a, body) {
  const j = await kall(a, body?.ev ? { ...body, ev: samleInfo(body.ev) } : body);
  return j.ev ? { ...j, ev: delInfo(j.ev) } : j;
}
// En tilfeldig ID for denne nettleseren. Har den vært logget inn før, kan ingen stenge den ute ved å gjette koder (sjekkKode() i Code.gs).
let enhet = "";
function minEnhet() {
  if (enhet) return enhet;
  try { enhet = localStorage.getItem("afk-enhet") || ""; } catch {}
  if (!enhet) { enhet = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join(""); try { localStorage.setItem("afk-enhet", enhet); } catch {} }
  return enhet;
}
async function kall(a, body) {
  if (DEMO) { const j = await demo(a, body || {}); if (TEST) lagreTest(); return j; }
  if (body?.kode) body = { ...body, enhet: minEnhet(), v: NYESTE };
  let j;
  // Uten nett gir nettleseren en feil på engelsk, og Google svarer av og til med en feilside i stedet for data
  try {
    const r = await (a === "public" || a === "skjerm" ? fetch(API + "?a=" + a + (body?.k ? "&k=" + encodeURIComponent(body.k) : "")) : fetch(API, { method:"POST", headers:{ "Content-Type":"text/plain;charset=utf-8" }, body: JSON.stringify({ a, ...body }) }));
    if (!r.ok) throw 0;
    j = await r.json();
  } catch { throw new Error("Fikk ikke kontakt med serveren. Sjekk nettet og prøv igjen."); }
  // Code.gs som ligger ute, kan skrive «LAN-Masters» i feilmeldingene, og det navnet kjenner ikke deltakerne
  if (j.feil) throw new Error(String(j.feil).replace(/(kontakt med|meldingen fra) LAN-Masters/g, "$1 de ansvarlige for LANet"));
  return j;
}
let toastT;
function toast(t) { const el = $("toast"); el.textContent = t; el.classList.remove("hide"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add("hide"), 3000); }

/* ---------- Statisk innhold ---------- */
const RULES = ["Hør på mentorers beskjeder.","Rydd opp etter deg.","Lager du mat, vask alt etter deg.","Legg deg til tida.","Følg romfordelingene (grunnet brannsikkerhet).","Ikke last ned unødvendig. Last ned alt du trenger første kvelden.","Ikke «lån» andres PC uten å spørre.","Ikke løp ved PC-ene.","Alle deltakere skal betale full pris for LAN. Ingen unntak.","Ikke ta stoler utenom de som er tildelt, eller hvis du har med egen.","Alle må bli med å rydde og vaske før man drar.","Alle må ha eget liggeunderlag eller madrass. Ikke bruk det på Dal."];
const PACK = ["PC eller konsoll","Skjerm, mus, tastatur, headset","Skjøteledning med nok uttak","Nettverkskabel (minst 5 m)","Mobillader","Deodorant","Dusjsåpe","Håndkle","Boxer og sokker","Toalettsaker","Liggeunderlag eller madrass","Dyne eller sovepose","Pute","Snacks","Pynt","LAN-outfit","Klær til søndagsmøtet"];
const AG_STD = "Fredag\n18:00 Opprigg\n18:30 Oppstart\n02:00 Leggetid\n\nLørdag\n10:00 Frokost\n16:00 Turnering\n18:00 Middag\n18:15 Premieutdeling\n20:00 Counter-Strike\n02:00 Leggetid\n\nSøndag\n10:00 Frokost\n16:00 Vask starter\n18:00 Slutt og henting";
// «Fredag» på egen linje, så «18:00 Opprigg» under
function parseAgenda(t) {
  const days = [];
  for (const raw of String(t || "").split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    const m = l.match(/^(\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)\s*[-–:]?\s*(.*)$/);
    if (m) { if (!days.length) days.push([" ", []]); days[days.length-1][1].push([m[1].replace(".", ":"), m[2]]); }
    else days.push([l, []]);
  }
  return days;
}
// Faste tekster redaktøren kan endre (fanen Nettsiden). [nøkkel, hva det er, standardtekst]. Et tomt felt gir standardteksten.
const TEKSTER = [
  ["tittel", "Overskrift på forsiden", "Klar for neste LAN?"],
  ["ingress", "Under overskriften", "Gaming, turneringer og god stemning hele helgen."],
  ["ingen", "Under overskriften når neste LAN ikke har dato", "Neste LAN har ikke fått dato ennå. Følg med her på siden."],
  ["ferdigt", "Overskrift når LANet er over", "LANet er ferdig!"],
  ["ferdig", "Under overskriften når LANet er over", "Takk til alle som var med!"],
  ["pagar", "Under overskriften mens LANet pågår", "Velkommen! Her finner du program og turneringer."],
  ...[["stegt", "Overskrift over de tre stegene"], ["steg1t", "Steg 1, overskrift"], ["steg1", "Steg 1"], ["steg2t", "Steg 2, overskrift"], ["steg2", "Steg 2"], ["steg3t", "Steg 3, overskrift"], ["steg3", "Steg 3"], ["hvem", "Hvem kan bli med? (tomt felt: siden regner ut fødselsåret for neste LAN)"], ["vask", "Vask søndag"],
    ["foNy", "Jeg er foresatt: hva er LAN?"], ["foStart", "Jeg er foresatt: oppmøte"], ["foSov", "Jeg er foresatt: soving"], ["foMat", "Jeg er foresatt: mat"], ["foSlutt", "Jeg er foresatt: vask og henting"]]
    .map(([k, l]) => [k, l, document.querySelector('[data-text="' + k + '"]').textContent])
];
// Standardteksten til alt som har data-text i index.html. Redaktøren endrer dem der de står (docs/rediger.js), og alt lagres under «tekster».
const STD = { ...Object.fromEntries([...document.querySelectorAll("[data-text]")].map(n => [n.dataset.text, n.textContent])), ...Object.fromEntries(TEKSTER.map(t => [t[0], t[2]])) };
// Det praktiske bare påmeldte får se (PRAKTISK i Code.gs). S.praktisk kommer fra serveren når den som ser på, har tilgang (nokkel())
const PRAKTISK = ["foStart", "foSov", "foMat", "foSlutt"];
const std = k => PRAKTISK.includes(k) ? S.praktiskStd?.[k] || "" : k === "regler" ? RULES.join("\n") : k === "hvem" ? hvemKan() : STD[k];
const tx = k => (PRAKTISK.includes(k) ? S.praktisk?.[k] : S.tx[k]) || std(k);
// Det redaktøren har skrevet selv. Tomt når standardteksten brukes
const egen = k => PRAKTISK.includes(k) ? tx(k) === std(k) ? "" : tx(k) : S.tx[k] || "";
// Det som kan stå i klammer i en tekst, og byttes ut med det som gjelder for neste LAN
const FYLL = { pris: () => (S.ev?.pris ?? 300) + " kr", frist: () => fd(S.ev?.frist), lan: () => S.ev?.navn || "neste LAN", dato: () => range(), sted: () => S.ev?.sted || "Dal Gård" };
const fyll = t => esc(t).replace(/\{(\w+)\}/g, (h, k) => Object.hasOwn(FYLL, k) ? '<span class="fylt">' + esc(FYLL[k]()) + "</span>" : h);
const rules = () => { const l = String(S.tx.regler || "").split(/\r?\n/).map(r => r.trim()).filter(Boolean); return l.length ? l : RULES; };
function renderTexts() {
  document.querySelectorAll("[data-text]").forEach(n => { n.innerHTML = fyll(tx(n.dataset.text)); });
  $("rules").innerHTML = $("rules-decl").innerHTML = rules().map(r => "<li>" + esc(r) + "</li>").join("");
}
$("year").textContent = new Date().getFullYear();
// Merker det som vises utenfor admin: strek i kanten og en linje om hvem som ser det. Uten merke ser bare admin det.
const SEEN = {
  alle: ["Synlig for alle", '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'],
  skjerm: ["Storskjermen", '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'],
  inne: ["Bare påmeldte", '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 4 1.5M15 19l2 2 5-5"/>'],
  redaktor: ["Bare redaktøren", '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3"/>']
};
const seenTag = (kind, html) => '<span class="seen-tag seen-' + kind + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SEEN[kind][1] + "</svg><span>" + html + "</span></span>";
document.querySelectorAll("[data-seen]").forEach(n => {
  const k = n.dataset.seen; n.classList.add("seen", "seen-" + k);
  if (n.tagName === "P") n.innerHTML = seenTag(k, n.innerHTML);
  else { // i en del som er lagt sammen, står det under overskriften når den åpnes
    const t = seenTag(k, "<b>" + SEEN[k][0] + "</b> " + n.dataset.where), o = n.querySelector(":scope>summary");
    if (o) o.insertAdjacentHTML("afterend", t); else n.insertAdjacentHTML("afterbegin", t);
  }
});
$("seen-key").insertAdjacentHTML("beforeend", Object.keys(SEEN).map(k => seenTag(k, "<b>" + SEEN[k][0] + "</b>")).join("") +
  '<span class="seen-tag seen-uten"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z"/></svg><span><b>Uten merke: bare admin</b></span></span>');
$("s-pakkeliste").placeholder = "Tomt = standardlista:\n" + PACK.join("\n");

/* ---------- Påmeldinger som er gjort på denne enheten ----------
   Så Vipps-lenken er lett å finne igjen. Bare navnet lagres, og bare her. */
const MINE = TEST ? "afk-test-mine" : "afk-mine";
const lesMine = () => { try { const l = JSON.parse(localStorage.getItem(MINE)); return Array.isArray(l) ? l : []; } catch { return []; } };
const lagreMine = l => { try { l.length ? localStorage.setItem(MINE, JSON.stringify(l)) : localStorage.removeItem(MINE); } catch {} };
// Navnet eller datoen på LANet kan bli endret etter påmeldingen, så det holder at én av dem er lik
const mine = () => phase() === "ingen" ? [] : lesMine().filter(x => x.lan === S.ev.navn || x.fra === S.ev.fra);
// «betalt» er at de selv har trykket «Jeg har betalt», og «sendt» at serveren har fått vite det (VERSJON 12). «pameldt» er at en admin har bekreftet det (Code.gs VERSJON 10)
function huskPamelding(navn, id, pameldt) { const l = mine(), x = l.find(x => x.navn === navn); lagreMine([...l.filter(y => y !== x), { ...x, navn, lan: S.ev.navn, fra: S.ev.fra, ...(id ? { id } : {}), ...(pameldt == null ? {} : { pameldt }) }]); }
const navneliste = l => { const n = l.map(x => "<b>" + esc(x.navn) + "</b>"); return n.length > 1 ? n.slice(0, -1).join(", ") + " og " + n[n.length - 1] : n[0]; };
let nyligId = "";
// Hvem som er meldt på fra denne enheten: alle er «inne» (påmeldt), noen «venter» på å betale, eller «sagt» at de har betalt. Tomt for andre besøkende
function minStatus() {
  const rest = +S.ev?.pris > 0 ? mine().filter(x => !x.pameldt) : [];
  return !mine().length || S.versjon < 10 ? "" : !rest.length ? "inne" : rest.some(x => !x.betalt) ? "venter" : "sagt";
}
// Når LANet starter: første punkt i programmet, eller midnatt når det ikke er noe program
const lanStart = () => window.AFK_T?.timeline()[0]?.at.getTime() || at(S.ev.fra);
const fristTekst = () => { const e = S.ev, n = e.frist ? daysTo(e.frist) : null; return n === null ? "" : n < 0 ? "Fristen var " + fd(e.frist) + "." : n === 0 ? "Fristen er i kveld ved midnatt." : n === 1 ? "Fristen er i morgen, " + fd(e.frist) + "." : "Fristen er " + fd(e.frist) + "."; };
function renderBetal() {
  const e = S.ev, gratis = !(+e.pris > 0), ny = S.versjon >= 10, alle = mine();
  const inne = alle.filter(x => gratis || x.pameldt), rest = alle.filter(x => !inne.includes(x)), venter = rest.filter(x => !x.betalt), sagt = ny ? rest.filter(x => x.betalt) : [];
  const vipps = (txt, kl) => /^https:/i.test(e.vipps || "") ? '<a class="btn ' + kl + '" data-vipps href="' + esc(e.vipps) + '" target="_blank" rel="noopener">' + txt + "</a>" : "";
  const merke = (k, t) => '<span class="pill p-' + k + '"><span class="dot"></span>' + t + "</span>";
  const h = [
    venter.length && merke("snart", "Venter på betaling") + "<p>Nesten i mål! " + navneliste(venter) + " er ikke påmeldt før " + (venter.length > 1 ? "dere" : "du") + " har betalt " + esc(e.pris) + " kr" + (venter.length > 1 ? " for hver" : "") + ". Skriv navnet i meldingen.</p>" + vipps("Betal med Vipps", "vipps block") + '<button type="button" class="sm" data-betalt>Jeg har betalt</button>',
    sagt.length && merke("snart", "Venter på at vi bekrefter") + "<p>" + navneliste(sagt) + " blir påmeldt når vi har sett betalingen i Vipps.</p>" + vipps("Åpne Vipps igjen", "sm"),
    inne.length && merke("apen", "Påmeldt") + "<p>" + navneliste(inne) + " er påmeldt" + (gratis ? "." : ", og betalingen er bekreftet.") + "</p>"
  ].filter(Boolean).map(x => "<div>" + x + "</div>").join("");
  document.querySelectorAll(".betal").forEach(n => { n.classList.toggle("hide", !h || S.done); n.innerHTML = h; });
  // Kvitteringen etter skjemaet følger den som nettopp ble meldt på
  const x = alle.find(x => x.id && x.id === nyligId) || alle.at(-1), st = gratis || x?.pameldt ? "ok" : x?.betalt ? "sagt" : "betal";
  for (const k of ["betal", "sagt", "ok"]) $("d-" + k).classList.toggle("hide", k !== st);
}
// Det serveren vet, gjelder. Fant ikke admin betalingen, kan man trykke «Jeg har betalt» en gang til. Et trykk som ikke er sendt ennå, beholdes
const medSvar = (x, j) => ({ ...x, pameldt: !!j.pameldt, ...(j.sagt == null || x.betalt && !x.sendt && !j.sagt ? {} : { betalt: j.sagt, sendt: j.sagt }) });
// Sier fra til serveren om dem som har trykket. Går det ikke, prøver siden igjen neste gang den åpnes
async function sendBetalt() {
  const ider = S.versjon < 12 ? [] : mine().filter(x => x.id && x.betalt && !x.sendt && !x.pameldt).map(x => x.id).slice(0, 10);
  if (!ider.length) return;
  try { await api("sagtBetalt", { ider }); } catch { return; }
  lagreMine(lesMine().map(x => ider.includes(x.id) ? { ...x, sendt: true } : x));
}
const sporBetalt = () => ask("Har du betalt?", S.versjon < 12 ? "Du blir påmeldt når de ansvarlige for LANet har sett betalingen i Vipps." : "De ansvarlige for LANet får beskjed. Du blir påmeldt når de har sett betalingen i Vipps.");
// Spør serveren om betalingen er bekreftet, for dem som venter på denne enheten. Høyst en gang i minuttet.
let sjekket = 0;
async function sjekkMine() {
  const l = mine().filter(x => x.id && (!x.pameldt || S.inne === false)); // har siden ikke tilgang, kan en admin ha tatt bort «Betalt»
  if (S.versjon < 10 || !l.length || !DEMO && Date.now() - sjekket < 6e4) return;
  sjekket = Date.now();
  for (const { id } of l) {
    let j; try { j = await api("meg", { id }); } catch (err) { if (!/Fant ikke påmeldingen/.test(err.message)) return; } // uten svar: fjernet av admin
    lagreMine(lesMine().flatMap(x => x.id !== id ? [x] : j ? [medSvar(x, j)] : []));
  }
  await sendBetalt(); renderEv();
}
document.addEventListener("click", async e => {
  if (e.target.closest("[data-betalt]") && await sporBetalt()) { const l = mine(); lagreMine(lesMine().map(x => l.some(y => y.navn === x.navn && y.lan === x.lan) ? { ...x, betalt: true } : x)); renderEv(); sendBetalt(); }
  if (e.target.closest("[data-igjen]")) { laster("Laster …"); klar = loadPublic(); }
});

/* ---------- Visning ---------- */
const set = (c, v) => document.querySelectorAll(c).forEach(e => e.textContent = v);
const pill = (id, st) => { $(id).className = "pill p-" + st; };

function countdown(el, target) {
  const ms = Math.max(0, target - Date.now());
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  el.innerHTML = [[d, d === 1 ? "dag" : "dager"],[h, h === 1 ? "time" : "timer"],[m,"min"]].slice(d ? 0 : 1).map(([n,l]) => "<div><b>" + n + "</b><small>" + l + "</small></div>").join("");
}
let sistTick = "";
function tick() {
  // Åpner, stenger eller skifter det dag mens siden står åpen, tegnes den på nytt
  if (S.ev && S.loaded) {
    S.status = calcStatus(S.ev, S.fullt);
    const n = S.status + today(), ny = sistTick && n !== sistTick; sistTick = n;
    if (ny) { renderEv(); renderContact(); return; }
    if (phase() === "pagar") renderNow();
  }
  const i = statusInfo();
  // Den som er påmeldt, venter på LANet og ikke på fristen. Den som mangler betaling, får fristen som tekst
  const min = minStatus(); if (min) { i.target = min === "inne" ? lanStart() : null; i.tlabel = "LANet starter om"; }
  const show = !!i.target && S.loaded && phase() === "kommer";
  if (phase() === "kommer" && S.loaded) countdown(document.querySelector("#mi-start .count"), lanStart());
  $("h-count-wrap").classList.toggle("hide", !show);
  if (show) { countdown($("h-count"), i.target); $("h-count-label").textContent = i.tlabel || ""; $("h-count-label").classList.toggle("hide", !i.tlabel); }
  if (min) i.target = statusInfo().target;
  const rc = $("rc-count"); rc.classList.toggle("hide", i.st !== "snart" || !i.target);
  $("rc-label").classList.toggle("hide", rc.classList.contains("hide"));
  if (i.st === "snart" && i.target) countdown(rc, i.target);
}
setInterval(tick, 10000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

function renderEv() {
  const e = S.ev; if (!e) return;
  const i = statusInfo(), open = i.st === "apen";
  set(".e-navn", e.navn); set(".e-sted", e.sted || "Dal Gård"); set(".e-dato", range()); set(".e-frist", fd(e.frist)); set(".e-apner", e.apner ? fd(e.apner) : "Nå");
  set(".e-pris", e.pris ?? 300);
  document.querySelectorAll("#h-card .kal,#mi-kal").forEach(n => n.classList.toggle("hide", phase() !== "kommer"));
  renderHome();
  const pk = String(e.pakkeliste || "").split(/\r?\n/).map(x => x.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  $("pack").innerHTML = (pk.length ? pk : PACK).map(r => "<li>" + esc(r) + "</li>").join("");
  const ag = parseAgenda(e.agenda);
  document.querySelectorAll(".laas").forEach(n => n.classList.toggle("hide", S.inne || !!n.closest("#v-lan") && !S.harProgram));
  $("n-agenda-wrap").classList.toggle("hide", !ag.length || !S.inne); $("d-liste").classList.toggle("hide", !S.inne);
  $("agenda").innerHTML = ag.map(([d,l]) => '<div class="card"><h3>' + esc(d) + '</h3><div class="t">' + l.map(([t,x]) => "<b>" + esc(t) + "</b><span>" + esc(x) + "</span>").join("") + "</div></div>").join("");
  if (/^https:/i.test(e.vipps || "")) $("vipps-link").href = e.vipps; else $("vipps-link").removeAttribute("href");
  // Statusindikatorer
  for (const [p, t] of [["h-pill","h-status"],["p-pill","p-status"]]) { pill(p, i.haster === 3 ? "siste" : i.haster || i.st === "venter" ? "snart" : i.st); $(t).textContent = i.title; }
  $("h-card").dataset.haster = $("p-kort").dataset.haster = i.haster || 0;
  $("siste-t").textContent = i.haster === 3 ? "Siste dag for påmelding! Stenger ved midnatt." : i.title + ". " + (i.haster ? "Husk å melde deg på." : "");
  $("siste").dataset.haster = i.haster || 0; visning();
  $("n-info").textContent = e.info || ""; $("n-info-wrap").classList.toggle("hide", !e.info);
  $("n-text").textContent = i.text; $("h-antall").textContent = S.antall;
  for (const id of ["h-cta","n-cta"]) { const b = $(id); b.textContent = open ? (i.haster === 3 ? "Meld deg på i dag" : "Meld deg på") : i.st === "snart" ? "Åpner " + fd(e.apner) : i.title; b.classList.toggle("red", open); b.classList.toggle("hide", i.st === "venter" || id === "h-cta" && !open); }
  // Er man meldt på fra denne enheten, handler kortet om det, og ikke om å melde seg på
  const min = minStatus();
  $("h-pill").classList.toggle("hide", !!min); if (min) for (const id of ["h-cta", "n-cta"]) $(id).classList.add("hide");
  if (min) $("n-text").textContent = min === "venter" ? fristTekst() : "";
  $("h-card").classList.toggle("haster-betal", min === "venter" && !!e.frist && daysTo(e.frist) <= 3);
  if (min) $("h-card").dataset.haster = 0;
  $("h-flere").classList.toggle("hide", !min || !open);
  // Datoen og nedtellingen skal stå ett sted: på forsiden i kortet, og på påmeldingssiden i boksen der skjemaet kommer
  $("p-pill").classList.toggle("hide", !open);
  $("r-camp-t").textContent = "Jeg er i BUK-alder" + (fodt() ? " (født i " + fodt() + " eller tidligere)" : "");
  renderBetal();
  // Påmeldingsskjema
  $("reg-closed").classList.toggle("hide", open || S.done);
  $("reg-form-wrap").classList.toggle("hide", !open || S.done);
  $("reg-done").classList.toggle("hide", !S.done);
  $("rc-title").textContent = i.title; $("rc-text").textContent = i.text;
  tick(); window.AFK_N?.renderFerdig();
}
// Forsiden har fire utgaver: neste LAN med påmelding, LANet som pågår, LANet som er over (renderFerdig() i mer.js), og velkomst når ingenting er planlagt
function renderHome() {
  const e = S.ev, ph = phase(), live = ph === "pagar";
  document.body.classList.toggle("live", live); const over = !!ferdigLan();
  $("h-live").classList.toggle("hide", !live);
  $("h-title").innerHTML = live ? esc(e.navn) : fyll(tx("tittel")); $("h-title").dataset.rt = live ? "" : "tittel";
  const lead = $("h-lead").dataset.rt = live ? "pagar" : ph === "ingen" ? "ingen" : "ingress"; $("h-lead").innerHTML = fyll(tx(lead));
  // Datoen for neste LAN når det ikke har sitt eget kort: når LANet er over, og når det bare står i «Kommende LAN»
  const neste = nesteDato(), apen = over && statusInfo().st === "apen" && !minStatus();
  $("h-lead").classList.toggle("hide", ph === "ingen" && !over && !!neste);
  $("h-neste").textContent = neste ? "Neste LAN blir " + neste + "." : "Neste LAN har ikke fått dato ennå."; $("h-neste").classList.toggle("hide", !over && !(ph === "ingen" && neste));
  $("h-neste-cta").classList.toggle("hide", !apen);
  $("h-card").classList.toggle("hide", ph === "ingen"); $("h-card").classList.remove("ferdig"); $("h-cta").href = "#pamelding";
  $("h-steps").classList.toggle("hide", live || minStatus() === "inne");
  if (ph === "ingen") return;
  $("h-tile").innerHTML = dateTile(e.fra); $("h-navn").textContent = e.navn;
  $("h-info").textContent = e.info || ""; $("h-info").classList.toggle("hide", !e.info);
  $("h-status-wrap").classList.toggle("hide", live && (S.status !== "apen" || !!minStatus()));
  $("h-now").classList.toggle("hide", !live);
  if (live) renderNow();
}
// «Nå» og «Neste» på forsiden. tick() kaller den også, så linjene følger klokken mens siden står åpen
let sistNow = "";
function renderNow() {
  const now = naa(), tl = window.AFK_T?.timeline() || [];
  let c = -1; tl.forEach((x, i) => { if (x.at <= now) c = i; });
  const row = (l, x) => x ? '<div><small>' + l + "</small><b>" + esc(x.txt) + '</b><span class="muted">' + esc(x.tid) + "</span></div>" : "";
  const h = (tl.length && S.inne ? '<div class="now-next">' + row("Nå", tl[c]) + row("Neste", tl[c + 1]) + "</div>" : "") + '<div class="actions"><a class="btn red" href="#lan">Se programmet</a>' + (S.tur.length ? '<a class="btn" href="#turneringer">Turneringer</a>' : "") + "</div>";
  if (h !== sistNow) $("h-now").innerHTML = sistNow = h;
}
const MND = M.map(m => m.slice(0, 3));
const dateTile = fra => { const x = dp(fra); return "<b>" + x.d + "</b><span>" + MND[x.m-1] + "</span>"; };
// Kontakten for ett LAN (Innstillinger, tømmes når LANet avsluttes) og den generelle, som står hele året.
// Det generelle navnet og nummeret ligger sammen med tekstene på siden (gnavn, gtlf), for det er bare redaktøren som endrer dem.
// LAN-kontakten er også den ansvarlige. «ansvarlige» i arket får samme navn når det lagres (admin.js), for det er det som følger med til Erfaringer.
const lanKontakt = () => ({ navn: S.ev?.kontaktnavn || "", tlf: S.ev?.kontakttlf || "", tg: S.ev?.kontakttg || "", ring: !!S.ev?.kontaktring });
const genKontakt = () => ({ navn: S.tx.gnavn || "", tlf: S.tx.gtlf || "", tg: S.tx.gtg || "", ring: !!S.tx.gring, epost: S.ev?.kontaktepost || "", gruppe: /^https:\/\//i.test(S.ev?.gruppe || "") ? S.ev.gruppe : "" });
// Lenken til en person på Telegram. Brukernavnet virker alltid. t.me/+nummer virker bare når personen lar seg finne med nummeret (telegram.org/faq).
const tgPerson = k => {
  if (k.ring) return "";
  if (k.tg) return "https://t.me/" + k.tg;
  const t = String(k.tlf || "").replace(/[^\d+]/g, "").replace(/^00/, "+"), n = /^\d{8}$/.test(t) ? "+47" + t : /^47\d{8}$/.test(t) ? "+" + t : t;
  return /^\+(47\d{8}|(?!47)\d{8,15})$/.test(n) ? "https://t.me/" + n : "";
};
// Alle knapper som åpner kontaktboksen, har det som skal stå i den i data-k
const kontaktData = k => {
  const ring = k.tlf ? "tel:" + String(k.tlf).replace(/[^\d+]/g, "") : "";
  return { navn: k.navn || "", rolle: k.rolle || "", tlf: k.tlf || "", ring, tg: tgPerson(k), epost: k.epost || "", gruppe: k.gruppe || "" };
};
// Nummeret til deltakere og foresatte i admin. Kan det bare ringes, ringer det med en gang
function kontaktTlf(k) {
  const d = kontaktData(k);
  if (!d.tg) return d.ring ? '<a href="' + esc(d.ring) + '">' + esc(k.tlf) + "</a>" : "";
  return d.ring ? '<button type="button" class="ktlf" aria-haspopup="dialog" data-k="' + esc(JSON.stringify(d)) + '">' + esc(k.tlf) + "</button>"
    : '<a href="' + esc(d.tg) + '" target="_blank" rel="noopener">Skriv på Telegram</a>';
}
// Én tydelig knapp per kontakt. Finnes det ingen måte å nå personen på, står bare navnet
function kontaktKnapp(k) {
  const d = kontaktData(k);
  if (!(d.ring || d.tg || d.epost || d.gruppe)) return d.navn ? "<span>" + esc(d.navn) + "</span>" : "";
  return '<button type="button" class="kknapp" aria-haspopup="dialog" data-k="' + esc(JSON.stringify(d)) + '">' + esc(d.navn ? "Kontakt " + d.navn : "Ta kontakt") + "</button>";
}
document.addEventListener("click", e => {
  const n = e.target.closest("[data-k]"); if (!n) return;
  const d = JSON.parse(n.dataset.k), vis = (id, href, txt) => { $(id).classList.toggle("hide", !href); if (href) $(id).href = href; if (txt) $(id).querySelector("span").textContent = txt; };
  $("kv-navn").textContent = d.navn || "Ta kontakt"; $("kv-rolle").textContent = d.rolle; $("kv-rolle").classList.toggle("hide", !d.rolle);
  vis("kv-ring", d.ring, "Ring " + d.tlf); vis("kv-tg", d.tg); vis("kv-epost", d.epost && "mailto:" + d.epost, d.epost); vis("kv-gruppe", d.gruppe);
  $("kv").showModal();
});
// Lukkes av knappen, et valg eller et trykk utenfor. Escape og fokus tar <dialog> seg av
$("kv").addEventListener("click", e => { if (e.target === $("kv") || e.target.closest("a,button")) $("kv").close(); });
/* ---------- Legg i kalenderen ---------- */
// Hele dager, uten klokkeslett: programmet vises bare for dem som er påmeldt. Sluttdatoen er dagen etter den siste, slik kalendere vil ha den.
function kalender(e) {
  const dag = (s, n) => { const x = dp(s), d = new Date(Date.UTC(x.y, x.m-1, x.d + n)); return d.toISOString().slice(0, 10).replace(/-/g, ""); };
  const navn = e.navn || "AFK LAN", sted = e.sted || "Dal Gård", fra = dag(e.fra, 0), til = dag(e.til || e.fra, 1), side = "https://afklan.no/", info = "Program og info: " + side;
  const t = x => String(x).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n"), enc = new TextEncoder();
  // En linje kan være høyst 75 byte, og fortsetter med et mellomrom på neste
  const brett = l => { let ut = "", n = 0; for (const c of l) { const b = enc.encode(c).length; if (n + b > 74) { ut += "\r\n "; n = 1; } ut += c; n += b; } return ut; };
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AFK LAN//afklan.no//NO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT", "UID:lan-" + fra + "@afklan.no",
    "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d+/g, ""), "DTSTART;VALUE=DATE:" + fra, "DTEND;VALUE=DATE:" + til, "SUMMARY:" + t(navn), "LOCATION:" + t(sted), "DESCRIPTION:" + t(info), "URL:" + side,
    "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR", ""].map(brett).join("\r\n");
  return { ics, google: "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: navn, dates: fra + "/" + til, location: sted, details: info }) };
}
const kalKnapp = id => '<div class="kal"><button type="button" class="sm kal-knapp" aria-haspopup="dialog" data-kal="' + esc(id) + '">' + document.querySelector(".kal-knapp svg").outerHTML + '<span data-text="kalKnapp">' + fyll(tx("kalKnapp")) + "</span></button></div>";
let kalUrl = "";
document.addEventListener("click", e => {
  // Uten id er det neste LAN, ellers et av LANene under «Kommende LAN»
  const n = e.target.closest("[data-kal]"), lan = n && (n.dataset.kal ? S.lan.find(l => l.id === n.dataset.kal) : S.ev); if (!lan?.fra) return;
  $("kal-navn").textContent = lan.navn; $("kal-nar").textContent = span(lan.fra, lan.til) + " · " + (lan.sted || "Dal Gård");
  const k = kalender(lan), ua = navigator.userAgent, fil = $("kal-fil");
  // iPad sier at den er en Mac. Bare Safari (og appen på hjemskjermen) kan åpne filen rett i kalenderen, andre nettlesere på iPhone kan ikke
  const ios = /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1, safari = navigator.standalone === true || /Version\/[\d.]+.*Safari/.test(ua);
  if (kalUrl) URL.revokeObjectURL(kalUrl);
  fil.href = kalUrl = URL.createObjectURL(new Blob([k.ics], { type: "text/calendar;charset=utf-8" }));
  // Med «download» havner filen bare i Filer på iPhone. Uten spør telefonen om LANet skal legges i kalenderen
  if (ios) fil.removeAttribute("download"); else fil.download = "afk-lan.ics";
  fil.textContent = ios ? "Kalenderen på " + (/iPhone|iPod/.test(ua) ? "iPhone" : "iPad") : /Android/.test(ua) ? "Annen kalender" : "Outlook eller annen kalender";
  fil.classList.toggle("hide", ios && !safari); $("kal-safari").classList.toggle("hide", !ios || safari);
  $("kal-google").href = k.google;
  // Det de fleste bruker på enheten, står øverst
  if (ios) $("kal-google").before(fil); else $("kal-google").after(fil);
  $("kal").showModal();
});
$("kal").addEventListener("click", e => { if (e.target === $("kal") || e.target.closest("a,button")) $("kal").close(); });
function renderContact() {
  const gen = genKontakt(), lan = lanKontakt(), hvem = kontaktKnapp({ ...lan, rolle: "Ansvarlig for LANet" }) || kontaktKnapp({ ...gen, gruppe: "" });
  // Sammen med infoen om LANet: kontakten for LANet, eller den generelle når LANet ikke har noen
  document.querySelectorAll(".sporsmal").forEach(n => { n.classList.toggle("hide", !hvem); n.querySelector(".kontakt").innerHTML = hvem; });
  S.kontaktHtml = hvem;
  // Er påmeldingen stengt, står kontakten der skjemaet ellers er, og ikke en gang til i kortet ved siden av
  const stengt = ["stengt", "fullt"].includes(statusInfo().st) && phase() !== "ingen";
  if (stengt) $("p-kort").querySelector(".sporsmal").classList.add("hide");
  $("rc-kontakt").innerHTML = stengt ? hvem : "";
  const tg = S.ev?.telegram || "";
  document.querySelectorAll(".tg").forEach(n => { n.classList.toggle("hide", !tg); if (tg) n.querySelector("a").href = tg; });
  // Nederst på siden: den generelle kontakten hele året
  const d = kontaktData(gen), har = !!(d.ring || d.tg || d.epost || d.gruppe);
  $("fot-kontakt").classList.toggle("hide", !har); $("fot-tom").classList.toggle("hide", har);
  $("fot-kontakt").dataset.k = JSON.stringify({ ...d, navn: d.navn || "Generell kontakt", rolle: d.navn && "Generell kontakt" });
}
function comingCard(l) {
  const p = [l.sted, l.fra ? "" : l.periode ? "dato kommer" : ""].filter(Boolean).join(" · ");
  return '<article class="comp"><div class="comp-head"><div class="comp-date">' + (l.fra ? dateTile(l.fra) : "<b>?</b><span>" + (esc((l.periode.match(/\d{4}/) || [""])[0]) || "dato") + "</span>") + "</div><div><h3>" + esc(l.navn) + "</h3><p>" + esc(span(l.fra, l.til, l.periode)) + "</p>" + (p ? "<p>" + esc(p) + "</p>" : "") + "</div></div>" + (l.id && l.fra > today() ? kalKnapp(l.id) : "") + (l.notat ? '<p class="comp-text">' + esc(l.notat) + "</p>" : "") + "</article>";
}
const pastItem = l => "<li><b>" + esc(l.navn) + "</b><span>" + esc(span(l.fra, l.til, l.periode)) + (l.deltakere ? " · " + esc(l.deltakere) + " deltakere" : "") + "</span>" + (l.notat ? "<p>" + esc(l.notat) + "</p>" : "") + "</li>";
const sortKey = l => l.fra || (l.periode || "").replace(/.*?(\d{4}).*/, "$1") + (/høst/i.test(l.periode) ? "-09" : "-03");
function renderLan() {
  const k = S.lan.filter(l => l.status === "kommende" && !l.plan?.skjult).sort((a,b) => sortKey(a) < sortKey(b) ? -1 : 1);
  const t = S.lan.filter(l => l.status === "tidligere").sort((a,b) => sortKey(a) > sortKey(b) ? -1 : 1);
  $("lan-kommende").innerHTML = k.map(comingCard).join(""); $("kommende-boks").classList.toggle("hide", !k.length);
  $("lan-tidligere").innerHTML = t.length ? t.map(pastItem).join("") : '<li class="muted">Ingen tidligere LAN registrert.</li>';
}
function renderList() {
  $("dl-count").textContent = S.antall; $("dl-list").classList.toggle("hide", !S.inne);
  $("dl-list").innerHTML = S.pub.length ? S.pub.map(p => "<li><span>" + esc(p.navn) + "</span></li>").join("") : '<li class="muted">Ingen påmeldte ennå.</li>';
}

function foresattMelding(p) {
  const e = S.ev, lan = e.navn + " (" + range() + ", " + (e.sted || "Dal Gård") + ")", fornavn = p.navn.split(/\s+/)[0],
    info = "\n\n" + (erPameldt(p) ? "Her finner du rommet, turneringene, oppmøte, mat, soving og henting" : "Her ser du når " + fornavn + " er påmeldt") + ". Skriv «" + fornavn + "» og mobilnummeret ditt under «Se ditt barn»:\n" + AFK_RUTE.url("foreldre");
  return erPameldt(p) ? "Hei! " + (+e.pris > 0 ? "Vi har fått betalingen, og " + p.navn + " er nå påmeldt til " : p.navn + " er påmeldt til ") + lan + "." + info + "\n\nTa kontakt hvis du lurer på noe."
    : "Hei! Vi har fått skjemaet for " + p.navn + " til " + lan + ", men " + fornavn + " er ikke påmeldt før vi har fått betalingen.\n\nBetal " + e.pris + " kr med Vipps, og skriv «" + p.navn + "» i meldingen:\n" + (e.vipps || "[Vipps-lenke]") + "\n\nHar du nettopp betalt, trenger du ikke gjøre noe mer. Vi bekrefter så snart vi har sett betalingen." + info;
}
// Har trykket «Jeg har betalt», men er ikke bekreftet av en admin
const sierBetalt = () => S.adm.deltakere.filter(p => p.sagt && !erPameldt(p));
const FANER = ["neste","prep","pam","meld","rom","mat","bord","print","del","turn","prem","slutt","erf","lan","side","tilg","kopi"];
const erRed = () => S.rolle === "redaktor";
function renderAdmin() {
  const A = S.adm;
  document.body.classList.toggle("redaktor", !!A && erRed());
  if (!erRed() && ["side","tilg","kopi"].includes(S.tab)) S.tab = "neste";
  document.querySelector('.admin-nav [data-t="del"]').dataset.tall = A && sierBetalt().length || "";
  $("a-login").classList.toggle("hide", !!A); $("a-panel").classList.toggle("hide", !A);
  if (!A) return;
  const gr = document.querySelector('.nav-group:has([data-t="' + S.tab + '"])')?.className.match(/ng-(\w+)/)[1] || "neste";
  if (gr !== "neste") sistFane[gr] = S.tab;
  document.querySelectorAll(".nav-group").forEach(n => n.classList.toggle("vis", n.classList.contains("ng-" + gr)));
  document.querySelectorAll(".nav-valg [data-g]").forEach(b => b.classList.toggle("on", b.dataset.g === gr)); svevVis("");
  document.querySelectorAll(".admin-nav [data-t]").forEach(b => { b.classList.toggle("on", b.dataset.t === S.tab); b.setAttribute("aria-pressed", b.dataset.t === S.tab); });
  $("a-role").textContent = S.versjon < SERVER ? "" : erRed() ? "Redaktør" : "LAN-Masters";
  FANER.forEach(t => $("t-" + t).classList.toggle("hide", t !== S.tab));
  const P = A.deltakere, e = S.ev, b = P.filter(p => p.betalt).length, I = P.filter(erPameldt), V = P.length - I.length;
  const pc = I.filter(p => /pc|begge/i.test(p.utstyr)).length, ko = I.filter(p => /konsoll|begge/i.test(p.utstyr)).length, u = I.filter(p => p.alder === "Under 18").length;
  const G = sierBetalt().length, ny = S.versjon >= 12;
  $("sagt-boks").classList.toggle("hide", !G); $("sagt-n").textContent = G; $("sagt-t").textContent = "sier at de har betalt, men er ikke bekreftet ennå.";
  document.querySelector('.chips [data-f="sagt"]').classList.toggle("hide", !ny);
  $("stats").innerHTML = [["Påmeldt",I.length],["Venter på betaling",V],...(ny ? [["Sier de har betalt",G]] : []),["Har møtt",P.filter(p => p.mott).length],["Innbetalt",b*e.pris+" kr"],["Under 18 / 18+",u+" / "+(I.length-u)],["PC / konsoll",pc+" / "+ko]].map(([l,x]) => "<div><b>" + x + "</b><small>" + l + "</small></div>").join("");
  const q = $("a-sok").value.toLowerCase();
  document.querySelectorAll(".chips button").forEach(c => c.classList.toggle("on", c.dataset.f === S.filter));
  const rows = P.filter(p => p.navn.toLowerCase().includes(q) && ({ alle: true, betalt: erPameldt(p), ikke: !erPameldt(p), sagt: p.sagt && !erPameldt(p), mott: p.mott, ikkemott: !p.mott, u18: p.alder === "Under 18" })[S.filter]);
  // Én linje per påmeldt. Resten av opplysningene åpnes ved å trykke på navnet.
  const boks = (p, k, l) => '<td><label class="kryss"><input type="checkbox" aria-label="' + l + ": " + esc(p.navn) + '" data-id="' + esc(p.id) + '" data-k="' + k + '"' + (p[k] ? " checked" : "") + "></label></td>";
  // Det som gir merket «Info» i lista, står i en gul boks øverst når raden åpnes.
  const viktig = p => { const l = [["Info", p.info], ["Kommentar", p.kommentar]].filter(x => x[1]); return l.length ? '<dl class="info-boks">' + l.map(([n, v]) => "<div><dt>" + n + "</dt><dd>" + esc(v) + "</dd></div>").join("") + "</dl>" : ""; };
  const mer = p => '<tr class="mer"><td colspan="6">' + viktig(p) + '<dl>' + [["Alder", p.alder], ["Utstyr", p.utstyr], ["Mobil", kontaktTlf(p), 1], ["Foresatt", [esc(p.fnavn), kontaktTlf({ navn: [p.fnavn, "foresatt til " + p.navn].filter(Boolean).join(", "), tlf: p.ftlf })].filter(Boolean).join(" "), 1]].filter(x => x[1]).map(([l, v, html]) => "<div><dt>" + l + "</dt><dd>" + (html ? v : esc(v)) + "</dd></div>").join("") + "</dl>" + sagt(p) + foresatt(p) + '<div class="actions"><button type="button" class="sm" data-endre="' + esc(p.id) + '">Endre</button><button type="button" class="sm" data-del="' + esc(p.id) + '" data-navn="' + esc(p.navn) + '">Fjern</button></div></td></tr>';
  // Ferdig melding til foresatte, som admin selv kopierer. Teksten følger «Betalt»
  const foresatt = p => p.fnavn || p.ftlf ? '<div class="til-foresatt"><h4>Melding til foresatt: ' + (erPameldt(p) ? "påmeldt" : "venter på betaling") + '</h4><textarea rows="8" readonly aria-label="Melding til foresatt">' + esc(foresattMelding(p)) + '</textarea><button type="button" class="sm" data-fomeld="' + esc(p.id) + '">Kopier meldingen</button></div>' : "";
  const sagt = p => p.sagt && !erPameldt(p) ? '<div class="sagt-rad"><p>«Jeg har betalt» ble trykket ' + esc(fd(p.sagt.slice(0, 10)) + " kl. " + p.sagt.slice(11).replace(":", ".")) + '. Ser du pengene i Vipps, krysser du av «Betalt».</p><button type="button" class="sm" data-ikkefunnet="' + esc(p.id) + '">Fant ikke betalingen</button></div>' : "";
  const rad = p => { const pa = p.id === S.apenDelt; return '<tr class="' + (erPameldt(p) ? "" : "unpaid") + (pa ? " apen" : "") + '"><td><button type="button" class="navn" data-apne="' + esc(p.id) + '" aria-expanded="' + pa + '">' + esc(p.navn) + (p.info || p.kommentar ? ' <span class="har-info">Info</span>' : "") + '</button></td><td class="bred">' + esc(p.alder) + '</td><td class="bred">' + kontaktTlf(p) + "</td>" + boks(p, "mott", "Har møtt") + boks(p, "betalt", "Betalt") + boks(p, "vask", "Vask godkjent") + "</tr>" + (pa ? mer(p) : ""); };
  // To grupper: de som venter på betaling øverst, så de påmeldte
  const gruppe = (navn, k, l) => l.length ? '<tr class="gruppe g-' + k + '"><th colspan="6" scope="rowgroup"><span>' + navn + " (" + l.length + ")</span></th></tr>" + l.map(rad).join("") : "";
  $("a-rows").innerHTML = rows.length ? gruppe("Sier at de har betalt", "sagt", rows.filter(p => p.sagt && !erPameldt(p))) + gruppe(ny ? "Venter på betaling, har ikke sagt fra" : "Venter på betaling", "venter", rows.filter(p => !p.sagt && !erPameldt(p))) + gruppe("Påmeldt", "inne", rows.filter(erPameldt)) : '<tr><td colspan="6" class="muted">Ingen her.</td></tr>';
  $("del-gammel").classList.toggle("hide", S.versjon >= 10);
  const al = P.filter(p => p.info);
  $("allergier").innerHTML = al.length ? al.map(p => "<li><b>" + esc(p.navn) + ":</b> " + esc(p.info) + "</li>").join("") : '<li class="muted">Ingen har skrevet noe.</li>';
  const F = P.filter(p => p.fnavn || p.ftlf);
  $("foresatte").innerHTML = F.length ? F.map(p => "<li>" + esc(p.fnavn) + " (" + kontaktTlf({ navn: [p.fnavn, "foresatt til " + p.navn].filter(Boolean).join(", "), tlf: p.ftlf }) + ") – " + esc(p.navn) + "</li>").join("") : '<li class="muted">Ingen under 18 påmeldt.</li>';
  $("s-link").value = AFK_RUTE.url("pamelding");
  // Neste LAN
  $("now-state").textContent = phase() === "pagar" ? "Pågår nå" : phase() === "ingen" ? "Ikke planlagt" : statusInfo().title;
  // Kortversjon til knappen på mobil. Før påmeldingen har åpnet, står det aldri «Stengt»
  const st = statusInfo().st;
  $("now-kort").textContent = phase() === "pagar" ? "Pågår" : phase() === "ingen" ? "Uten dato" : st === "apen" ? "Åpen" : st === "fullt" ? "Fullt" : st === "snart" ? "Åpner " + dp(S.ev.apner).d + "." + dp(S.ev.apner).m + "." : st === "venter" ? "Ikke åpnet" : "Stengt";
  document.querySelector('.nav-valg [data-g="neste"]').setAttribute("aria-label", "Neste LAN: " + $("now-state").textContent);
  for (const i of ["now-state", "now-kort"]) $(i).classList.toggle("open", phase() === "pagar" || S.status === "apen");
  // LAN-liste
  const TL = S.lan.filter(l => l.status === "tidligere");
  $("l-rows").innerHTML = TL.length ? TL.sort((a,b) => sortKey(a) > sortKey(b) ? -1 : 1).map(l => "<tr><td><b>" + esc(l.navn) + "</b></td><td>" + esc(span(l.fra, l.til, l.periode)) + "</td><td>" + esc(l.sted) + "</td><td>" + esc(l.deltakere) + '</td><td><div class="actions"><button class="sm" data-ledit="' + esc(l.id) + '">Endre</button>' + (erRed() ? '<button class="sm" data-ldel="' + esc(l.id) + '">Slett</button>' : "") + '</div></td></tr>').join("") : '<tr><td colspan="5" class="muted">Ingen LAN lagt inn.</td></tr>';
  window.AFK_A?.render(); window.AFK_M?.render(); window.AFK_MAT?.render();
}
function render() { $("pv-kopi").textContent = (S.versjon >= 8 ? "Da tas det en sikkerhetskopi, som slettes av seg selv innen 60 dager." : "Da tas det en sikkerhetskopi, som ligger til redaktøren sletter den.") + (S.versjon >= 9 ? " Melder du deg på en turnering, vises laget og det korte navnet ditt for alle. Vinnere kan bli stående i Hall of fame." : "") + (S.versjon >= 12 ? " Trykker du «Jeg har betalt», kan de ansvarlige få en melding på Telegram med fornavnet og forbokstaven." : ""); renderTexts(); renderEv(); renderContact(); renderLan(); renderList(); renderAdmin(); visning(); window.AFK_T?.renderPublic(); window.AFK_N?.renderPublic(); }
/** Et minutt etter at topp 3 ble satt i gang, er turneringen ferdig vist, både på storskjermen og for deltakerne. Admin slår av haken på ordentlig (tools.js). */
const turSynlig = t => t.publisert && !(t.topp3 && Date.now() + (S.skew || 0) > t.topp3.tid + 60000);
function apply(j) { if (j.naa) { S.sperret = !!j.sperret; S.inne = j.inne ?? true; S.harProgram = j.harProgram; S.harTur = j.harTur; S.praktisk = j.praktisk; } for (const k of ["avstemning", "turpam", "hall", "romVis", "tilbake"]) if (k in j) S[k] = j[k]; if (j.tekster) S.tx = j.tekster; if (j.turneringer) S.tur = j.turneringer.filter(turSynlig); if (j.premier) S.prem = j.premier; if (!S.adm || j.versjon) S.versjon = j.versjon || 0; if (j.naa) S.skew = j.naa - Date.now(); if (j.ev) S.ev = j.ev; if (j.lan && !(S.adm && j.naa)) S.lan = j.lan; if (S.adm && j.naa && j.ev) S.ev.ansvarlige = S.adm.ev.ansvarlige; if (j.deltakere && !j.ok) S.pub = j.deltakere; if (j.antall != null) { S.antall = j.antall; S.fullt = j.fullt ?? (!!S.ev.maks && j.antall >= S.ev.maks); } S.status = S.ev ? calcStatus(S.ev, S.fullt) : "stengt"; S.loaded = true; }

// Den som er logget inn, kan vise forsiden øverst på adminsiden, og får en linje tilbake til admin på deltakersidene. Andre ser ingen av delene.
// Linjen kommer også når admin har vært åpen i denne fanen, eller koden er husket, så veien tilbake finnes før innloggingen er ferdig, uten nett og etter utlogging.
let side = "", forside = false, fraAdmin = false;
try { fraAdmin = sessionStorage.getItem(FRA_ADMIN) === "ja"; } catch {}
try { forside = localStorage.getItem("afk-forside") === "vis"; } catch {}
function visning() {
  const inne = !!S.adm, admin = side === "admin";
  if (admin && !fraAdmin) { fraAdmin = true; try { sessionStorage.setItem(FRA_ADMIN, "ja"); } catch {} }
  const kode = inne || !!S.kode || !TEST && !!(lagretKode(sessionStorage) || lagretKode(localStorage));
  $("adm-bar").classList.toggle("hide", !(kode || fraAdmin) || admin || side === "skjerm");
  const liste = side === "deltakere";
  $("bar-b").textContent = !kode ? "Du kom fra adminsiden." : liste ? "Dette er alt de påmeldte ser." : "Slik ser deltakerne siden.";
  $("bar-t").textContent = !kode ? "Andre ser ikke denne linjen." : liste ? "Fullt navn, betaling, mobil, foresatte og allergier ser bare admin." : ["lan", "turneringer"].includes(side) ? (side === "lan" ? "Programmet og Telegram-lenken vises" : "Turneringene vises") + " bare for påmeldte." : "Bare admin ser denne linjen.";
  $("bar-a").textContent = kode && liste ? "Se alt i admin" : "Til admin";
  $("siste").classList.toggle("hide", !(+$("siste").dataset.haster >= 2) || S.done || !!minStatus() || !["hjem", "lan", "info", "deltakere", "foreldre"].includes(side) || phase() !== "kommer");
  $("pub-mark").classList.toggle("hide", !inne || !admin || !forside);
  $("adm-mark").classList.toggle("hide", !inne);
  $("vis-forside").classList.toggle("hide", forside);
  $("v-hjem").classList.toggle("hide", !(side === "hjem" || inne && admin && forside));
  $("v-hjem").classList.toggle("i-admin", inne && admin);
  // Bunnen med den generelle kontakten hører til deltakersidene. I admin følger den forsiden, så den ikke står under admindelen.
  const foot = $("foot"), hjem = $("v-hjem"), main = document.querySelector("main");
  if (inne && admin) { if (foot.parentNode !== hjem) hjem.append(foot); } else if (foot.previousElementSibling !== main) main.after(foot);
}
function view() {
  const v = AFK_RUTE.side() || "hjem";
  const ok = ["hjem","lan","pamelding","info","deltakere","admin","turneringer","skjerm","min","foreldre","hall","tilbakemelding"].includes(v) ? v : "hjem";
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("hide", x.id !== "v-" + ok));
  side = ok; visning();
  if (ok !== "skjerm") visSist();
  $("top").classList.toggle("hide", ok === "hjem" || ok === "skjerm");
  document.body.classList.toggle("tvmode", ok === "skjerm");
  if (ok !== "pamelding") S.done = false;
  klar = loadPublic();
  window.scrollTo(0, 0);
  if (ok !== "admin" && ok !== "skjerm") tell();
}
// Anonym telling: bare at en side er åpnet. Admin, storskjermen og en eldre server telles ikke.
let telt = false;
async function tell() {
  await klar; if (S.versjon < SERVER || S.adm || S.kode) return;
  const ny = !telt; telt = true; api("besok", { ny }).catch(() => {});
}
let klar = null;
// Lenken til storskjermen har en kode (?skjerm=…, Code.gs VERSJON 13). Den huskes på PC-en og tas bort fra adressefeltet, så ingen kan lese den av skjermen
const SKJERM = TEST ? "afk-test-skjerm" : "afk-skjerm";
let skjermK = "";
{ const u = new URL(location.href), k = u.searchParams.get("skjerm"); if (k) { skjermK = k.slice(0, 40); try { localStorage.setItem(SKJERM, skjermK); } catch {} u.searchParams.delete("skjerm"); history.replaceState(history.state, "", u.href); } }
const skjermKode = () => { try { return skjermK || localStorage.getItem(SKJERM) || ""; } catch { return skjermK; } };
// Det nettleseren kan vise fram for å få se programmet og resten: admin-koden, ID-er fra påmeldinger gjort her, eller barnet det er slått opp på
function nokkel() {
  if (S.versjon && S.versjon < 11) return null;
  if (S.adm) return { kode: S.kode };
  if (side === "skjerm") return "skjerm";
  const ider = [...new Set([S.megId, ...lesMine().map(x => x.id).reverse()].filter(Boolean))].slice(0, 10);
  return ider.length || S.barn ? { ider, ...S.barn } : null;
}
// Logger noen inn mens svaret er på vei, er det for gammelt. Uten dette kunne et svar uten program ha tømt skjemaet i admin
async function hentAapent() {
  for (;;) {
    const n = nokkel(), j = await (n === "skjerm" ? api("skjerm", { k: skjermKode() }) : n ? api("alt", n) : api("public"))
      // Eldre Code.gs kjenner ikke disse, og der er alt åpent
      .catch(err => { if (n && !n.kode && /^(Feil kode|Ukjent handling)/.test(err.message)) return api("public"); throw err; });
    if (JSON.stringify(n) === JSON.stringify(nokkel())) return j;
  }
}
async function loadPublic(stille) {
  try {
    const j = await hentAapent(); apply(j); ferdigLastet(); render(); sjekkMine();
    // Det foresatte og admin ser, blir ikke liggende i nettleseren
    if (!DEMO && !S.adm && !S.barn && side !== "skjerm") try { localStorage.setItem(SIST, JSON.stringify({ tid: Date.now(), j })); } catch {}
  } catch (err) { if (!S.loaded) laster(err.message, true); else if (side !== "skjerm" && !stille) toast("Fikk ikke hentet det nyeste. Sjekk nettet."); }
}
// Til dataene er hentet, står det «Laster …» i stedet for tomme felt. Feiler det, kommer knappen «Prøv igjen».
function laster(tekst, feil) {
  document.querySelectorAll(".laste-t").forEach(n => { n.textContent = tekst; });
  document.querySelectorAll("[data-igjen]").forEach(n => n.classList.toggle("hide", !feil));
}
const ferdigLastet = () => document.body.classList.remove("laster");
// Det åpne svaret fra forrige besøk vises med en gang, mens det nyeste hentes. Klokken og trekningen må være ferske, så de er ikke med.
const SIST = "afk-sist-11"; // «afk-sist» fra før var uten sperre på programmet
try { localStorage.removeItem("afk-sist"); } catch {}
function visSist() {
  if (DEMO || S.loaded) return;
  try {
    const { tid, j } = JSON.parse(localStorage.getItem(SIST)); if (Date.now() - tid > 14 * 864e5 || !j.ev) return;
    delete j.naa; if (j.premier) j.premier.trekning = null;
    apply(j); ferdigLastet(); render();
  } catch {}
}
async function loadAdmin() { const j = await api("admin", { kode: S.kode }); const ny = !S.adm; S.adm = j; S.inne = true; S.praktisk = j.praktisk; S.praktiskStd = j.praktiskStd; S.rolle = j.rolle || "redaktor"; apply({ versjon: j.versjon, ev: j.ev, lan: j.lan, antall: j.deltakere.filter(p => p.betalt || !(+j.ev.pris > 0)).length, fullt: !!j.ev.maks && j.deltakere.length >= j.ev.maks }); ferdigLastet(); render(); if (ny) klar = loadPublic(); }

/* ---------- Påmelding ---------- */
// Navn og numre en gang til før de sendes. Numrene deles opp, så en feil er lettere å se
function seOver(rader) {
  const nr = v => { const t = v.replace(/[\s().-]/g, ""); return /^\d{8}$/.test(t) ? t.replace(/(\d{3})(\d{2})(\d{3})/, "$1 $2 $3") : v; };
  $("sj-dl").innerHTML = rader.map(([l, v, tlf]) => "<div><dt>" + l + "</dt><dd>" + esc(tlf ? nr(v) : v) + "</dd></div>").join("");
  return new Promise(res => {
    $("sjekk").classList.remove("hide"); $("sj-ok").focus();
    const ferdig = v => { $("sjekk").classList.add("hide"); res(v); if (!v) $("r-navn").focus(); };
    $("sj-ok").onclick = () => ferdig(true); $("sj-rett").onclick = () => ferdig(false);
  });
}
addEventListener("keydown", e => { if (e.key === "Escape" && !$("sjekk").classList.contains("hide")) $("sj-rett").click(); });
const tlfOk = v => { const t = v.replace(/[\s().-]/g, "").replace(/^00/, "+"); return /^(\+47)?\d{8}$/.test(t) || /^\+(?!47)\d{8,15}$/.test(t); };
// Sier hva som mangler. Alder og utstyr står på «Velg» til noen har valgt, så ingen blir registrert med noe de ikke har sett
function mangler(g, utstyr) {
  const M = ["navn","tlf","alder","utstyr"].concat(g("alder") === "Under 18" ? ["fnavn","ftlf"] : []).filter(k => !g(k)), har = k => M.includes(k);
  if (!M.length) return null;
  const valg = [har("alder") && "alder", har("utstyr") && utstyr].filter(Boolean).join(" og ");
  return { felt: M[0], M, tekst: har("navn") || har("tlf") ? "Fyll ut navn, mobilnummer, alder og " + utstyr + "." : valg ? "Velg " + valg + "." : "Under 18 år: fyll ut navn og mobil til en foresatt." };
}
// Beskjeden nederst i skjemaet kan være utenfor skjermen på mobil, så valgene som mangler, får den også rett under seg
function merkValg(p, M, utstyr) {
  for (const [k, hva] of [["alder", "alder"], ["utstyr", utstyr]]) {
    const el = $(p + k); el.parentElement.querySelector(".err")?.remove();
    if (M.includes(k)) el.insertAdjacentHTML("afterend", '<span class="err">Velg ' + hva + ".</span>");
  }
}
for (const id of ["r-alder", "r-utstyr", "m-alder", "m-utstyr"]) $(id).addEventListener("change", e => e.target.parentElement.querySelector(".err")?.remove());
$("reg").addEventListener("submit", async x => {
  x.preventDefault();
  const g = k => $("r-" + k).value.trim();
  const u18 = g("alder") === "Under 18";
  const miss = mangler(g, "hva du tar med"); merkValg("r-", miss?.M || [], "hva du tar med");
  if (miss) { $("r-err").textContent = miss.tekst; $("r-" + miss.felt).focus(); return; }
  const feilTlf = ["tlf"].concat(u18 ? ["ftlf"] : []).find(k => !tlfOk(g(k)));
  if (feilTlf) { $("r-err").textContent = (feilTlf === "tlf" ? "Mobilnummeret" : "Mobilnummeret til foresatt") + " må ha 8 siffer. Utenlandske numre må begynne med + og landkoden."; $("r-" + feilTlf).focus(); return; }
  if (!$("r-camp").checked || !$("r-regler").checked || !$("r-vask").checked) { $("r-err").textContent = "Du må krysse av for alle tre punktene."; return; }
  if (!await seOver([["Navn", g("navn")], ["Mobilnummer", g("tlf"), 1], ...(u18 ? [["Foresatt", g("fnavn")], ["Mobil til foresatt", g("ftlf"), 1]] : [])])) return;
  const btn = $("r-btn"); btn.disabled = true; btn.textContent = "Sender …"; $("r-err").textContent = "";
  try {
    const j = await api("register", { data: { navn:g("navn"), alder:g("alder"), tlf:g("tlf"), utstyr:g("utstyr"), fnavn:u18 ? g("fnavn") : "", ftlf:u18 ? g("ftlf") : "", info:g("info"), camp:true, regler:true, vask:true, nettside:$("r-nettside").value } });
    $("d-navn").textContent = j.navn || g("navn"); huskPamelding(j.navn || g("navn"), j.id); nyligId = j.id;
    $("reg").reset(); S.done = true; renderEv(); window.scrollTo(0, 0); loadPublic();
  } catch (err) {
    // Den som mistet Vipps-lenken og prøver en gang til, skal finne den
    const alt = /allerede (påmeldt|meldt på)/i.test(err.message); let j = null;
    if (alt) { try { j = await api("finnMeg", { navn: g("navn"), tlf: g("tlf") }); } catch {} huskPamelding(g("navn"), j?.id, j?.pameldt); renderBetal(); }
    $("r-err").textContent = !alt ? err.message : j?.pameldt ? g("navn") + " er allerede påmeldt, og betalingen er bekreftet." : "Skjemaet er allerede sendt inn for " + g("navn") + ". Er det ikke betalt ennå, finner du Vipps-lenken over skjemaet.";
  }
  finally { btn.disabled = false; btn.textContent = "Gå videre til betaling"; }
});

/* ---------- Admin ---------- */
// Koden huskes til fanen lukkes, eller til man logger ut når «Husk meg» er krysset av. Uten «fast» blir den liggende der den er.
function huskKode(kode, fast = !!lagretKode(localStorage)) {
  glemKode(); try { (fast ? localStorage : sessionStorage).setItem(KODE, kode); } catch {}
}
function lagretKode(l) { try { return l.getItem(KODE) || ""; } catch { return ""; } }
function glemKode() { try { sessionStorage.removeItem(KODE); localStorage.removeItem(KODE); } catch {} }
$("login").addEventListener("submit", async x => {
  x.preventDefault(); S.kode = $("a-pin").value.trim(); $("a-err").textContent = "Logger inn …";
  try { await loadAdmin(); $("a-pin").value = ""; $("a-err").textContent = ""; huskKode(S.kode, $("a-husk").checked); }
  catch (err) { S.kode = ""; $("a-err").textContent = err.message; }
});
// Siden lastes på nytt, så navn, telefonnumre og allergier ikke blir liggende skjult i den. «afk-ut» sier til de andre filene at ulagret kan glemmes.
$("logout").addEventListener("click", async () => {
  if (!dispatchEvent(new Event("beforeunload", { cancelable: true })) && !await ask("Logge ut uten å lagre?", "Noe du har endret, er ikke lagret ennå. Det forsvinner når du logger ut.")) return;
  glemKode(); S.kode = ""; dispatchEvent(new Event("afk-ut")); location.reload();
});
document.querySelector(".admin-nav").addEventListener("click", x => { const t = x.target.closest("[data-t]")?.dataset.t; if (t) { S.tab = t; const ned = nede(); renderAdmin(); if (ned) tilToppen(); } });
// Knappene øverst: storskjermen åpner fanen med alt om den, og «Testsiden» viser forklaringen og lenken
$("skjerm-topp").addEventListener("click", () => { document.querySelector('.admin-nav [data-t="prem"]').click(); if (navRad.offsetHeight) tilToppen(); });
$("test-topp").addEventListener("click", () => $("test-topp").setAttribute("aria-expanded", !$("test-link").classList.toggle("hide")));
// Mobil, lenger ned på siden: gruppene følger med, og et trykk viser fanene under raden uten å bytte side. Øverst ligger fanene fast.
let testH = 0; // høyden på linjen som ligger fast øverst på testsiden, 0 på den ekte siden
const navRad = document.querySelector(".nav-valg"), nede = () => $("nav-start").getBoundingClientRect().top < testH - 8;
let svev = "";
function svevVis(g) {
  svev = g; const n = $("nav-svev"), kilde = g && document.querySelector(".nav-group.ng-" + g);
  n.className = g ? "ng-" + g : "hide";
  n.innerHTML = g ? [...kilde.querySelectorAll("[data-t]")].map(b => '<button type="button" class="' + b.className + '" data-tall="' + (b.dataset.tall || "") + '" data-til="' + b.dataset.t + '">' + esc(b.textContent) + "</button>").join("") : "";
  const apen = nede() ? g : document.querySelector(".nav-valg .on")?.dataset.g;
  navRad.querySelectorAll('[data-g]:not([data-g="neste"])').forEach(b => b.setAttribute("aria-expanded", b.dataset.g === apen));
}
// Til starten av fanen. På mobil rett under raden, så fanene ikke tar plass igjen
function tilToppen() {
  const mobil = navRad.offsetHeight, n = mobil ? document.querySelector(".admin-main") : $("nav-start");
  scrollTo(0, n.getBoundingClientRect().top + scrollY - testH - (mobil ? mobil + 16 : 0));
}
new IntersectionObserver(() => svevVis(""), { rootMargin: TEST ? "-38px 0px 0px" : "0px" }).observe($("nav-start"));
document.addEventListener("click", e => { if (svev && !e.target.closest(".nav-valg")) svevVis(""); });
document.addEventListener("keydown", e => { if (svev && e.key === "Escape") { navRad.querySelector('[data-g="' + svev + '"]').focus(); svevVis(""); } });
// Mobil: gruppen åpner fanen som sist var i bruk der, ellers den første
const sistFane = {};
document.querySelector(".nav-valg").addEventListener("click", e => {
  const til = e.target.dataset.til, g = e.target.closest("[data-g]")?.dataset.g;
  if (til) { document.querySelector('.admin-nav [data-t="' + til + '"]').click(); return; }
  if (!g) return;
  if (g !== "neste" && nede()) { svevVis(svev === g ? "" : g); return; }
  document.querySelector('.admin-nav [data-t="' + (g === "neste" ? "neste" : sistFane[g] || document.querySelector(".nav-group.ng-" + g + " [data-t]").dataset.t) + '"]').click();
});
$("bar-a").addEventListener("click", () => { if (side === "deltakere") { S.tab = "del"; renderAdmin(); setTimeout(() => document.querySelector(".admin-nav").scrollIntoView(), 80); } });
const visForside = vis => { forside = vis; try { localStorage.setItem("afk-forside", vis ? "vis" : "skjul"); } catch {} visning(); scrollTo(0, 0); };
$("pub-vis").addEventListener("click", () => { visForside(false); $("vis-forside").focus({ preventScroll: true }); });
$("vis-forside").addEventListener("click", () => { visForside(true); $("pub-vis").focus({ preventScroll: true }); });
$("pub-ned").addEventListener("click", () => $("v-admin").scrollIntoView({ behavior: "smooth" }));
$("a-sok").addEventListener("input", renderAdmin);
$("a-rows").addEventListener("change", async x => {
  const c = x.target; if (!c.dataset.id) return;
  const p = S.adm.deltakere.find(p => p.id === c.dataset.id), k = c.dataset.k, old = p[k];
  p[k] = c.checked; renderAdmin();
  try { await api("update", { kode:S.kode, id:p.id, felt:k, verdi:c.checked }); toast(k === "betalt" ? p.navn + (erPameldt(p) ? " er påmeldt." + (p.fnavn || p.ftlf ? " Trykk på navnet for en melding til foresatt." : "") : " venter på betaling") : "Lagret"); if (k === "betalt") loadPublic(); }
  catch (err) { p[k] = old; renderAdmin(); toast(err.message); }
});
// Egen bekreftelsesboks (nettleserens confirm() brukes ikke)
function ask(title, text) {
  return new Promise(res => {
    $("mo-title").textContent = title; $("mo-text").textContent = text || ""; $("modal").classList.remove("hide"); $("mo-yes").focus();
    const done = v => { $("modal").classList.add("hide"); $("mo-yes").onclick = $("mo-no").onclick = null; res(v); };
    $("mo-yes").onclick = () => done(true); $("mo-no").onclick = () => done(false);
  });
}
addEventListener("keydown", e => { if (e.key === "Escape" && !$("modal").classList.contains("hide")) $("mo-no").click(); });
$("a-rows").addEventListener("click", x => {
  const n = x.target.closest("[data-apne]");
  if (n) { const id = n.dataset.apne; S.apenDelt = S.apenDelt === id ? "" : id; renderAdmin(); [...$("a-rows").querySelectorAll("[data-apne]")].find(b => b.dataset.apne === id)?.focus({ preventScroll: true }); return; }
  const fo = S.adm.deltakere.find(p => p.id === x.target.dataset.fomeld); if (fo) { copy(foresattMelding(fo), "Meldingen er kopiert."); return; }
  const uf = S.adm.deltakere.find(p => p.id === x.target.dataset.ikkefunnet);
  if (uf) { ask("Fant du ikke betalingen fra " + uf.navn + "?", "Da står det «Venter på betaling» igjen, og det går an å trykke «Jeg har betalt» på nytt.").then(async ok => { if (!ok) return; try { await api("update", { kode: S.kode, id: uf.id, felt: "sagt", verdi: false }); uf.sagt = ""; renderAdmin(); toast("Venter på betaling igjen"); } catch (err) { toast(err.message); } }); return; }
  const id = x.target.dataset.del; if (!id) return;
  ask("Fjerne " + x.target.dataset.navn + "?", "Påmeldingen slettes fra regnearket.").then(async ok => { if (!ok) return; try { await api("delete", { kode:S.kode, id }); await loadAdmin(); toast("Fjernet"); } catch (err) { toast(err.message); } });
});
const copy = (t, msg, el) => navigator.clipboard?.writeText(t).then(() => { if (el) el.textContent = msg; toast(msg); }, () => toast("Nettleseren stoppet kopieringen."));
// Det folk har skrevet selv, kan begynne med = og bli en formel når det åpnes i Excel eller limes inn i et regneark. Apostrofen gjør det til tekst.
const trygg = v => { const s = String(v ?? ""); return /^[=+\-@\t\r]/.test(s) && !/^\+[\d ]+$/.test(s) ? "'" + s : s; };
const celle = v => trygg(String(v ?? "").replace(/\s+/g, " ").trim());
$("copy-tlf").addEventListener("click", () => copy(S.adm.deltakere.map(p => p.ftlf).filter(Boolean).join(", "), "Mobilnumrene er kopiert."));
// Tidligere og kommende
const LF = ["id","navn","status","fra","til","periode","sted","deltakere","notat"];
const PF = ["ansvarlige","apner","frist","pris","agenda","info","premier","intern"];
const planVis = () => { const k = $("l-status").value === "kommende"; $("l-plan").classList.toggle("hide", !k || S.versjon < SERVER); $("l-hall").classList.toggle("hide", k || !window.AFK_N?.paa()); };
$("l-status").addEventListener("change", planVis);
function lanFormReset() { $("lan-form").reset(); setTimeout(planVis); $("l-id").value = ""; $("lf-title").textContent = "Legg til LAN"; $("l-save").textContent = "Legg til"; $("l-cancel").classList.add("hide"); }
$("l-cancel").addEventListener("click", lanFormReset);
$("lan-form").addEventListener("submit", async x => {
  x.preventDefault(); const lan = {}; for (const k of LF) lan[k] = $("l-" + k).value.trim();
  if (lan.status === "kommende" && S.versjon >= SERVER) { lan.plan = { skjult: !$("l-p-synlig").checked }; for (const k of PF) lan.plan[k] = $("l-p-" + k).value.trim(); }
  if (lan.fra && lan.til && lan.til < lan.fra) { $("l-msg").textContent = "Siste dag må være etter første dag."; return; }
  if (!lan.navn) { $("l-msg").textContent = "Skriv inn et navn."; return; }
  $("l-msg").textContent = "Lagrer …";
  try { const j = await api("lanSave", { kode:S.kode, lan }); S.lan = j.lan; if (lan.status === "tidligere") await window.AFK_N.lagreHall(lan.id || j.lan.filter(l => l.navn === lan.navn).at(-1)?.id, $("l-vinnere").value); lanFormReset(); render(); $("l-msg").textContent = ""; toast("Lagret"); }
  catch (err) { $("l-msg").textContent = err.message; }
});
$("t-lan").addEventListener("click", x => {
  const e = x.target.dataset.ledit, d = x.target.dataset.ldel;
  if (e) { const l = S.lan.find(l => l.id === e); for (const k of LF) $("l-" + k).value = l[k] ?? ""; for (const k of PF) $("l-p-" + k).value = l.plan?.[k] ?? ""; $("l-p-synlig").checked = !l.plan?.skjult; $("l-vinnere").value = window.AFK_N.hallTekst(l.id); planVis(); $("lf-title").textContent = "Endre " + l.navn; $("l-save").textContent = "Lagre"; $("l-cancel").classList.remove("hide"); $("lan-form").scrollIntoView({ behavior: "smooth" }); }
  if (d) ask("Slette dette LANet?", "Det forsvinner fra forsiden, og planen slettes.").then(async ok => { if (!ok) return; try { const j = await api("lanDelete", { kode:S.kode, id:d }); S.lan = j.lan; render(); toast("Slettet"); } catch (err) { toast(err.message); } });
});

$("sagt-vis").addEventListener("click", () => { S.filter = "sagt"; $("a-sok").value = ""; S.tab = "del"; renderAdmin(); $("t-del").scrollIntoView({ behavior: "smooth" }); });
document.querySelector(".chips").addEventListener("click", x => { const f = x.target.dataset.f; if (f) { S.filter = f; renderAdmin(); } });
$("refresh").addEventListener("click", async () => { try { await loadAdmin(); toast("Oppdatert"); } catch (err) { toast(err.message); } });
$("export-csv").addEventListener("click", () => {
  const q = v => '"' + trygg(v).replace(/"/g, '""') + '"';
  const csv = "\ufeff" + [["Navn","Alder","Mobil","Utstyr","Foresatt","Foresatt mobil","Info","Møtt","Betalt","Vasket","Registrert"], ...S.adm.deltakere.map(p => [p.navn,p.alder,p.tlf,p.utstyr,p.fnavn,p.ftlf,p.info,p.mott?"Ja":"Nei",p.betalt?"Ja":"Nei",p.vask?"Ja":"Nei",p.registrert])].map(r => r.map(q).join(";")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "afk-lan-deltakere.csv"; document.body.appendChild(a); a.click(); a.remove();
});
$("copy-allergi").addEventListener("click", () => copy(S.adm.deltakere.filter(p => p.info).map(p => celle(p.navn) + ": " + celle(p.info)).join("\n") || "Ingen allergier.", "Kopiert"));
$("copy-foresatte").addEventListener("click", () => copy(S.adm.deltakere.filter(p => p.fnavn || p.ftlf).map(p => [p.fnavn, p.ftlf, p.navn].map(celle).join("\t")).join("\n"), "Kopiert"));
$("copy-link").addEventListener("click", () => copy($("s-link").value, "Lenken er kopiert."));
const togF = () => { $("r-foresatt").classList.toggle("hide", $("r-alder").value !== "Under 18"); $("m-foresatt").classList.toggle("hide", $("m-alder").value !== "Under 18"); };
$("r-alder").addEventListener("change", togF); $("m-alder").addEventListener("change", togF); $("reg").addEventListener("reset", () => setTimeout(togF)); $("add").addEventListener("reset", () => setTimeout(togF)); togF();
$("pack-std").addEventListener("click", () => { $("s-pakkeliste").value = PACK.join("\n"); $("s-pakkeliste").dispatchEvent(new Event("input", { bubbles: true })); });
$("agenda-std").addEventListener("click", () => { $("s-agenda").value = AG_STD; $("s-agenda").dispatchEvent(new Event("input", { bubbles: true })); });
$("add").addEventListener("submit", async x => {
  x.preventDefault(); const g = k => $("m-" + k).value.trim();
  const miss = mangler(g, "utstyr"); merkValg("m-", miss?.M || [], "utstyr");
  if (miss) { $("m-msg").textContent = miss.tekst; $("m-" + miss.felt).focus(); return; }
  $("m-msg").textContent = "Lagrer …";
  try { await api("adminRegister", { kode:S.kode, data: { navn:g("navn"), alder:g("alder"), tlf:g("tlf"), utstyr:g("utstyr"), fnavn:g("fnavn"), ftlf:g("ftlf"), info:g("info"), betalt:$("m-betalt").checked } }); const inne = $("m-betalt").checked; $("add").reset(); $("m-msg").textContent = ""; await loadAdmin(); toast(inne || !(+S.ev.pris > 0) ? "Påmeldt" : "Lagt til. Venter på betaling."); }
  catch (err) { $("m-msg").textContent = err.message; }
});
$("backup").addEventListener("click", async x => {
  x.target.disabled = true; $("b-msg").textContent = "Lager kopi …";
  try { const j = await api("backup", { kode:S.kode }); $("b-msg").textContent = "Lagret som «" + j.navn + "»."; } catch (err) { $("b-msg").textContent = err.message; }
  finally { x.target.disabled = false; }
});

window.AFK_apply = j => { apply(j); render(); };
const lastScript = src => new Promise((ok, feil) => { if (window.qrcode) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => feil(new Error("Fikk ikke hentet QR-koden. Prøv igjen.")); document.head.append(s); });
window.AFK = { oslo, statusInfo, ferdigLan, pill, fyll, turSynlig, sporBetalt, medSvar, sierBetalt, naa, fristTekst, hentAapent, erPameldt, tx, std, egen, PRAKTISK, FYLL, lesMine, lagreMine, mine, loadPublic, klar: () => klar, celle, huskKode, kort, hvemKan, TG, erRed, lanKontakt, genKontakt, tgPerson, samleInfo, PACK, daysTo, TEKSTER, RULES, rules, sortKey, renderTexts, dateTile, lastScript, at, api, S, $, esc, toast, ask, copy, renderAdmin, parseAgenda, AG_STD, SERVER, DEMO, apply, render, loadAdmin, phase, today, span, range, fd };

/* ---------- Oppstart ---------- */
if (DEMO && !TEST) $("demo").classList.remove("hide");
if (TEST) {
  document.body.classList.add("test"); document.title = "TEST – " + document.title;
  document.head.insertAdjacentHTML("beforeend", '<meta name="robots" content="noindex">');
  $("testbar").classList.remove("hide");
  // Høyden på det som ligger fast øverst: hele linjen på PC, bare teksten på mindre skjermer. Storskjermen viser den ikke
  const maal = () => { testH = $("testbar").offsetHeight || $("test-fast").offsetHeight; document.documentElement.style.setProperty("--test-h", testH + "px"); };
  const ro = new ResizeObserver(maal); ro.observe($("testbar")); ro.observe($("test-fast")); maal();
  $("test-topp").classList.add("hide"); $("logout").classList.add("hide");
  const last = () => location.reload();
  $("test-fase").addEventListener("change", e => { testFase(e.target.value); last(); });
  $("test-ny").addEventListener("click", async () => { if (await ask("Starte testsiden på nytt?", "Alt du har prøvd her, byttes ut med eksempeldata. Den ekte siden endres ikke.")) { try { localStorage.removeItem(TESTLAGER); localStorage.removeItem("afk-test-spill"); localStorage.removeItem(MINE); localStorage.removeItem("afk-test-svart"); sessionStorage.removeItem(KODE); } catch {} last(); } });
  document.addEventListener("click", e => { if (!e.target.closest("#vipps-link,[data-vipps]")) return; e.preventDefault(); toast("Dette er testsiden, så Vipps åpnes ikke."); });
  // Eksempeldataene er ikke hemmelige, så den som åpner admin på testsiden, slipper å skrive en kode
  const inn = () => { if (S.adm || AFK_RUTE.side() !== "admin") return; lesTest(); S.kode = demoKode[testRolle()]; loadAdmin().catch(() => { S.kode = ""; }); };
  addEventListener("hashchange", inn); inn();
} else $("test-link").addEventListener("click", () => { try { localStorage.setItem("afk-test-rolle", S.rolle); } catch {} });
const husket = TEST ? "" : lagretKode(sessionStorage) || lagretKode(localStorage);
if (husket) {
  S.kode = husket; $("a-err").textContent = "Logger inn …";
  // Er koden byttet, glemmes den, så den ikke teller som feil forsøk hver gang siden åpnes
  // Venter til de andre filene er kjørt, ellers kan et raskt svar komme før skjemaene i admin finnes, og de blir stående tomme
  addEventListener("DOMContentLoaded", () => { loadAdmin().then(() => { $("a-err").textContent = ""; }, err => { S.kode = ""; if (/^Feil kode/.test(err.message)) { glemKode(); $("a-err").textContent = "Koden er byttet. Skriv inn den nye."; } else $("a-err").textContent = err.message; }); });
}
addEventListener("hashchange", view);
view();

/* ---------- Som app på hjemskjermen ----------
   Appen kan ligge åpen i dagevis og har ingen oppdater-knapp. Når den hentes fram igjen, hentes ferske data, og er det lagt ut en ny utgave
   av siden, lastes den på nytt. Aldri midt i noe man skriver, og ikke i admin eller på storskjermen. Det finnes ingen service worker, så ingenting mellomlagres utenom nettleserens vanlige lager. */
const somApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const opptatt = () => side === "admin" || side === "skjerm" || S.done || !$("modal").classList.contains("hide") || !$("sjekk").classList.contains("hide")
  || [...$("reg").elements].some(e => e.type === "checkbox" ? e.checked !== e.defaultChecked : e.tagName === "SELECT" ? e.selectedIndex > 0 : e.value !== (e.defaultValue ?? ""))
  || !dispatchEvent(new Event("beforeunload", { cancelable: true }));
async function sjekkUtgave() {
  try {
    const fersk = u => fetch(u, { cache: "no-cache" });
    const r = await fersk(AFK_RUTE.url()), ny = Date.parse(r.headers.get("last-modified"));
    if (!r.ok || !(ny > Date.parse(document.lastModified))) return;
    // GitHub Pages lar nettleseren beholde filene i ti minutter, så de fornyes før siden lastes
    const filer = await Promise.all([...document.querySelectorAll("script[src],link[rel=stylesheet]")].map(n => fersk(n.src || n.href)));
    if (filer.every(f => f.ok) && !opptatt()) location.reload();
  } catch {}
}
let skjultTid = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { skjultTid = Date.now(); return; }
  if (!somApp() || Date.now() - skjultTid < 6e4 || opptatt()) return;
  klar = loadPublic(); sjekkUtgave();
});
})();
