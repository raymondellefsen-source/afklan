'use strict';
// Serveren til afklan.no. Svarer på de samme kallene som apps-script/Code.gs gjorde, med de samme reglene og svarene (test/likt.test.js).
// T er hele databasen, se lager.js. LES-funksjonene får en kopi. SKRIV-funksjonene endrer T, og lager.js lagrer det de endret, samlet.
const crypto = require('node:crypto');
const { oslo, idag } = require('./tid');
const { lagKopi, pakkUt: pakkUtKopi, leggTilbake, excel, KOPI_DAGER } = require('./kopi');

// Nettsiden sier fra i admin når denne er lavere enn den trenger (SERVER i docs/app.js). 14 er den første på Firebase.
const VERSJON = 14;

/** En feil med en tekst brukeren skal se. Alt annet er en feil i koden, og da får brukeren en vanlig beskjed. */
class Feil extends Error {}
const feil = t => { throw new Feil(t); };

const hex = n => crypto.randomBytes(n / 2).toString('hex');
const nyId = () => 'i' + hex(8);

/** Fjerner mellomrom rundt og korter ned. Ingenting her blir til formler, så = foran er bare tekst. Excel-filen lagrer alt som tekst. */
const rens = (v, maks) => tekst(v).slice(0, maks || 200);
const tekst = v => String(v == null ? '' : v).trim();
const rensTlf = v => rens(v, 30);

/* ---------- Tellere i minnet ----------
   Det er bare én server om gangen (maxInstances i index.js), så de gjelder alle. Starter serveren på nytt, begynner de på null. */

const tellere = new Map();
/** Teller i ti minutter. Med leggTil = 0 leses bare tallet. */
function tell(k, leggTil = 1) {
  const naa = Date.now(), x = tellere.get(k), n = x && x.til > naa ? x.n : 0;
  if (leggTil) {
    if (tellere.size > 5000) for (const [i, y] of tellere) if (y.til <= naa) tellere.delete(i);
    tellere.set(k, { n: n + leggTil, til: x && x.til > naa ? x.til : naa + 6e5 });
  }
  return n + leggTil;
}

/** Teller forsøk i ti minutter, og stopper når det blir for mange. Med «bareSjekk» telles ikke forsøket. */
function brems(nokkel, maks, melding, bareSjekk) {
  if (tell(nokkel, 0) >= maks) feil(melding || 'For mange forsøk. Prøv igjen om ti minutter.');
  if (!bareSjekk) tell(nokkel);
}

/* ---------- Innstillinger ---------- */

function lesInnstillinger(T) {
  const ev = {};
  Object.keys(T.innstillinger).forEach(k => { ev[k] = tekst(T.innstillinger[k]); });
  return {
    navn: ev.navn || 'AFK LAN',
    sted: ev.sted || '',
    fra: ev.fra || '',
    til: ev.til || '',
    frist: ev.frist || '',
    apner: ev.apner || '',
    maks: Number(ev.maks) || 0,
    pris: ev.pris === '' || ev.pris == null ? 300 : Number(ev.pris) || 0,
    dep: Number(ev.dep) || 0,
    vipps: ev.vipps || '',
    agenda: ev.agenda || '',
    pakkeliste: ev.pakkeliste || '',
    info: ev.info || '',
    kontaktnavn: ev.kontaktnavn || '',
    kontakttlf: ev.kontakttlf || '',
    kontaktepost: ev.kontaktepost || '',
    gruppe: /^https:\/\//i.test(ev.gruppe || '') ? ev.gruppe : '',
    ansvarlige: ev.ansvarlige || '',
    open: /^(ja|true|1)$/i.test(ev.open || ''),
    _kode: ev.admin_kode || '',
    _redaktor: ev.redaktor_kode || ''
  };
}

/** Innstillingene uten kodene. Bare for admin: navnene på de ansvarlige er med. */
function adminInnstillinger(T) {
  const ev = lesInnstillinger(T);
  delete ev._kode;
  delete ev._redaktor;
  return ev;
}

function offentligeInnstillinger(T) {
  const ev = adminInnstillinger(T);
  delete ev.ansvarlige;
  return ev;
}

// Innstillinger bare redaktøren kan endre
const REDAKTOR_FELT = ['vipps', 'kontaktepost', 'gruppe'];
const FELT = ['navn', 'sted', 'fra', 'til', 'frist', 'apner', 'maks', 'pris', 'dep', 'vipps', 'open', 'agenda', 'pakkeliste',
  'info', 'kontaktnavn', 'kontakttlf', 'kontaktepost', 'gruppe', 'ansvarlige'];

function lagreInnstillinger(T, ny, rolle) {
  if (rolle !== 'redaktor' && REDAKTOR_FELT.some(k => k in ny)) krevRedaktor(rolle);
  FELT.forEach(k => {
    if (!(k in ny)) return;
    let v = ny[k];
    if (k === 'open') v = v ? 'JA' : 'NEI';
    else if (['maks', 'pris', 'dep'].includes(k)) v = Number(v) || 0;
    else if (k === 'agenda' || k === 'pakkeliste') v = rens(v, 3000);
    else if (k === 'info') v = rens(v, 600);
    else if (k === 'kontakttlf') v = rensTlf(v);
    else v = rens(v, 300);
    T.innstillinger[k] = v;
  });
  return { ok: true, ev: adminInnstillinger(T) };
}

function krevRedaktor(rolle) {
  if (rolle !== 'redaktor') feil('Bare redaktøren har tilgang til dette.');
}

/* ---------- Deltakere ---------- */

/** En deltaker er ikke påmeldt før en admin har krysset av «Betalt». Er LANet gratis, er alle påmeldt med en gang. */
function erPameldt(p, ev) {
  return p.betalt || !ev.pris;
}

/** Lagrer bare «Under 18» eller «18+». Gamle tall gjøres om. */
function tilAlder(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/under|u18/i.test(s)) return 'Under 18';
  if (/18\+|over|o18|voksen/i.test(s)) return '18+';
  const n = Number(s);
  return n ? (n < 18 ? 'Under 18' : '18+') : '';
}

function kortNavn(navn) {
  const d = navn.split(/\s+/).filter(Boolean);
  if (d.length < 2) return d[0] || '';
  return d[0] + ' ' + d[d.length - 1][0] + '.';
}

/** Påmeldingsstatus: 'apen', 'snart', 'stengt' eller 'fullt'. */
function status(ev, antall) {
  const d = idag();
  if (!ev.open || (ev.fra && d > (ev.til || ev.fra))) return 'stengt';
  if (ev.apner && d < ev.apner) return 'snart';
  if (ev.frist && d > ev.frist) return 'stengt';
  if (ev.maks && antall >= ev.maks) return 'fullt';
  return 'apen';
}

/* ---------- Det siden viser ---------- */

/**
 * Tar bort det bare påmeldte skal se: program, turneringer, premier, deltakerliste, det praktiske og Telegram-gruppa for LANet.
 * Storskjermen har ingen innlogging, men en kode i lenken (skjermKode), og trenger program, turneringer og premier.
 */
function filtrer(d, skjerm) {
  const ut = Object.assign({}, d, { inne: false, harProgram: !!d.ev.agenda, harTur: !!(d.turneringer.length || d.turpam.length), deltakere: [], turpam: [] });
  delete ut.praktisk;
  if (ut.tilbake) ut.tilbake = { navn: ut.tilbake.navn }; // koden til tilbakemeldingen er bare for dem som var med
  ut.ev = Object.assign({}, d.ev, { info: d.ev.info.split(/\r?\n/).filter(l => !/^\s*Telegram-gruppe:/i.test(l)).join('\n').trim() });
  if (!skjerm) { ut.ev.agenda = ''; ut.turneringer = []; ut.premier = { liste: [], trekning: null, melding: '' }; }
  return ut;
}

/**
 * Hele svaret til admin (kode), til den som er påmeldt (ider fra nettleseren), og til foresatte til en påmeldt (navn og tlf som i «Se ditt barn»).
 * Alle andre får det samme som uten tilgang, ikke en feil, så siden virker for dem også.
 */
function medTilgang(T, b) {
  const alt = offentlig(T), full = Object.assign({}, alt, { inne: true });
  if (b.kode) return full; // koden er sjekket i behandle()
  const ider = (Array.isArray(b.ider) ? b.ider : []).slice(0, 10).map(String);
  if (ider.length && T.deltakere.some(p => ider.includes(p.id) && erPameldt(p, alt.ev))) return full;
  if (b.navn && b.tlf) {
    try { if (erPameldt(finnMedNavn(T, 'ftlf', b.navn, b.tlf, 'Mangler'), alt.ev)) return full; } catch (e) { if (!(e instanceof Feil)) throw e; /* ikke funnet, eller for mange forsøk */ }
  }
  const ut = filtrer(alt);
  // Etter at LANet er avsluttet, er deltakerlista tom. De som var med, får fortsatt koden til tilbakemeldingen
  if (alt.tilbake && ider.length) {
    const t = tilbakeLan(T, lesInnstillinger(T)), r = t && (T.egenskaper.tilbake || {})[t.id];
    if (r && (r.ider || []).some(id => ider.includes(id))) ut.tilbake = alt.tilbake;
  }
  return ut;
}

/** Hele svaret, også det bare påmeldte skal se. Send det aldri ut uten filtrer() eller medTilgang(). */
function offentlig(T) {
  const liste = T.deltakere;
  const ev = offentligeInnstillinger(T);
  // Bare de påmeldte vises og telles. De som venter på betaling, holder av plassen når det er en grense (fullt)
  const inne = liste.filter(p => erPameldt(p, ev));
  const planer = lesData(T, 'planer') || {};
  return {
    versjon: VERSJON,
    ev: ev,
    status: status(ev, liste.length),
    idag: idag(),
    lan: T.lan.filter(l => !planer[l.id] || !planer[l.id].skjult),
    tekster: lesData(T, 'tekster') || {},
    turneringer: (lesData(T, 'turneringer') || []).filter(t => t && t.publisert),
    premier: offentligePremier(T, liste),
    ...merOffentlig(T, inne),
    praktisk: praktisk(lesData(T, 'praktisk')),
    naa: Date.now(),
    antall: inne.length,
    fullt: !!ev.maks && liste.length >= ev.maks,
    deltakere: inne.map(p => ({ navn: kortNavn(p.navn) }))
  };
}

/** Samme nummer med og uten landkode: +47 900 00 000, 0047 90000000 og 90000000 er like. */
function tlfNokkel(v) {
  const t = String(v).replace(/\D/g, '').replace(/^00/, '');
  return t.length === 10 && t.startsWith('47') ? t.slice(2) : t;
}

/** 8 siffer, eller + og landkode. Samme regel som tlfOk() i docs/app.js. */
function tlfOk(v) {
  const t = String(v == null ? '' : v).replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^(\+47)?\d{8}$/.test(t) || /^\+(?!47)\d{8,15}$/.test(t);
}

// Grenser mot spam. Høye nok til at et helt LAN kan melde seg på med en gang det åpner.
const MAKS_PER_TI_MIN = 40, MAKS_PER_NUMMER = 6, MAKS_UTEN_GRENSE = 200;

/** Stopper masseutfylling av skjemaet. */
function sjekkSpam(ev, liste, tlf) {
  if (!ev.maks && liste.length >= MAKS_UTEN_GRENSE) feil('Påmeldingen tar ikke imot flere nå. Ta kontakt med de ansvarlige for LANet.');
  if (liste.filter(p => tlfNokkel(p.tlf) === tlfNokkel(tlf)).length >= MAKS_PER_NUMMER) feil('Mange er allerede påmeldt med dette nummeret. Ta kontakt med de ansvarlige for LANet.');
  brems('pameldt', MAKS_PER_TI_MIN, 'Det er veldig mange som melder seg på akkurat nå. Prøv igjen om ti minutter.', true);
}

function registrer(T, d, admin) {
  // Honningkrukke mot spam-roboter. Et menneske som har fått feltet fylt ut av nettleseren, må få vite at det ikke gikk.
  if (d.nettside) feil('Påmeldingen ble stoppet av spamfilteret. Last siden på nytt og prøv igjen.');
  const ev = lesInnstillinger(T);
  const st = status(ev, T.deltakere.length);
  if (!admin && st === 'snart') feil('Påmeldingen har ikke åpnet ennå.');
  if (!admin && st === 'stengt') feil('Påmeldingen er stengt.');
  const alder = tilAlder(d.alder);
  const u18 = alder === 'Under 18';
  const navn = rens(d.navn, 80), tlf = rensTlf(d.tlf);
  const fnavn = u18 ? rens(d.fnavn, 80) : '', ftlf = u18 ? rensTlf(d.ftlf) : '';
  if (!navn || !tlf || !alder) feil('Fyll ut navn, mobilnummer og alder.');
  if (u18 && (!fnavn || !ftlf)) feil('Under 18 år: fyll ut navn og mobil til en foresatt.');
  if (!admin && (!tlfOk(d.tlf) || (u18 && !tlfOk(d.ftlf)))) feil('Mobilnummeret må ha 8 siffer. Utenlandske numre må begynne med + og landkoden.');
  if (!admin && (!d.camp || !d.regler || !d.vask)) feil('Du må krysse av for alle tre punktene.');

  const liste = T.deltakere;
  if (!admin && ev.maks && liste.length >= ev.maks) feil('LANet er dessverre fullt.');
  if (liste.some(p => p.navn.toLowerCase() === navn.toLowerCase() && tlfNokkel(p.tlf) === tlfNokkel(tlf))) feil('Dette navnet er allerede meldt på.');
  if (!admin) sjekkSpam(ev, liste, tlf);
  const id = nyId();
  liste.push({ id, registrert: oslo(), navn, alder, tlf, utstyr: rens(d.utstyr, 30), fnavn, ftlf, info: rens(d.info, 500),
    betalt: !!(admin && d.betalt), vask: false, kommentar: '', mott: false, sagt: '' });
  return { ok: true, id: id, navn: navn };
}

/* ---------- Admin ---------- */

const likKode = (a, b) => { const h = x => crypto.createHash('sha256').update(x).digest(); return !!b && crypto.timingSafeEqual(h(a), h(b)); };

/**
 * Det finnes to koder i lan/innstillinger: admin_kode (LAN-Masters) og redaktor_kode (bare redaktøren).
 * Svarer med rollen koden gir, eller stopper.
 * Feil forsøk telles. Enheter som har vært logget inn før, har sin egen teller, så ingen kan stenge LAN-Masters ute ved å gjette.
 */
function sjekkKode(T, kode, enhet) {
  const ev = lesInnstillinger(T), k = String(kode || '');
  const id = /^[a-z0-9]{16,40}$/.test(String(enhet || '')) ? String(enhet) : '';
  const kjent = !!id && (T.egenskaper.enheter || []).includes(id);
  const teller = kjent ? 'feil-' + id : 'feilkoder', maks = kjent ? 20 : 60;
  const rolle = !k ? '' : likKode(k, ev._kode) ? 'admin' : likKode(k, ev._redaktor) ? 'redaktor' : '';
  // En tilfeldig redaktørkode er for lang til å gjettes og virker alltid. En selvvalgt kode kan være lett å gjette, så den må være minst 20 tegn.
  const sterk = rolle === 'redaktor' && (/^r[0-9a-f]{11}$/.test(k) || k.length >= 20);
  if (!sterk && tell(teller, 0) >= maks) feil('For mange feil forsøk. Prøv igjen om 10 minutter.');
  if (rolle) return { rolle, nyEnhet: id && !kjent ? id : '' };
  tell(teller);
  feil('Feil kode.');
}

/** Tilfeldige ID-er fra nettleserne som har logget inn. Ingenting om hvem de tilhører. */
function huskEnhet(T, id) {
  T.egenskaper.enheter = (T.egenskaper.enheter || []).filter(x => x !== id).concat(id).slice(-60);
}

/** Lager det som må finnes: en tilfeldig redaktørkode, koden til storskjermen og koden til tilbakemeldingen. Svarer med om noe ble laget. */
function klargjor(T) {
  let ny = false;
  if (!T.innstillinger.redaktor_kode) { T.innstillinger.redaktor_kode = 'r' + hex(12).slice(0, 11); ny = true; }
  if (!T.egenskaper.skjerm) { T.egenskaper.skjerm = hex(16); ny = true; }
  const t = tilbakeLan(T, lesInnstillinger(T));
  if (t && !tilbakeKode(T, t.id)) { nyTilbakeKode(T, t.id); ny = true; }
  return ny;
}

/** Bytter én eller begge kodene. Tomt felt = behold den som er. */
function byttKoder(T, admin, redaktor) {
  const ev = lesInnstillinger(T), a = tekst(admin), r = tekst(redaktor);
  if (!a && !r) feil('Skriv inn en ny kode.');
  [a, r].filter(Boolean).forEach(k => {
    if (!/^[A-Za-z0-9ÆØÅæøå!?._-]{6,40}$/.test(k) || /^[-.]/.test(k)) feil('Koden må ha 6–40 tegn, bare bokstaver, tall og ! ? . _ -');
  });
  if ((a || ev._kode) === (r || ev._redaktor)) feil('Admin-koden og redaktørkoden må være forskjellige.');
  if (a) T.innstillinger.admin_kode = a;
  if (r) T.innstillinger.redaktor_kode = r;
  delete T.egenskaper.enheter; // de som bare kan den gamle koden, er ikke lenger kjent
  return { ok: true };
}

function adminData(T, rolle) {
  const ev = adminInnstillinger(T);
  const ut = { ok: true, versjon: VERSJON, rolle: rolle, ev: ev, status: status(ev, T.deltakere.length), idag: idag(), lan: lanMedPlan(T), deltakere: T.deltakere,
    praktisk: praktisk(lesData(T, 'praktisk')), praktiskStd: PRAKTISK, varsel: varselStatus(T), skjermKode: T.egenskaper.skjerm };
  // Bare redaktøren får se admin-koden, så den kan deles med LAN-Masters fra fanen Tilgang.
  if (rolle === 'redaktor') ut.adminKode = lesInnstillinger(T)._kode;
  return ut;
}

/* ---------- Tidligere og kommende LAN ---------- */

function lanRad(l, id) {
  const dato = v => (v ? String(v).slice(0, 10) : '');
  return { id, status: l.status === 'kommende' ? 'kommende' : 'tidligere', navn: rens(l.navn, 80), periode: rens(l.periode, 40),
    fra: dato(l.fra), til: dato(l.til), sted: rens(l.sted, 80), deltakere: Number(l.deltakere) || '', notat: rens(l.notat, 300) };
}

/** For admin: kommende LAN med planen (det som ikke vises på forsiden). */
function lanMedPlan(T) {
  const planer = lesData(T, 'planer') || {};
  return T.lan.map(l => Object.assign({}, l, { plan: planer[l.id] || null }));
}

function rensPlan(p) {
  const dato = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  const tekst = (v, maks) => String(v == null ? '' : v).trim().slice(0, maks);
  return {
    skjult: !!p.skjult, ansvarlige: tekst(p.ansvarlige, 200), apner: dato(p.apner), frist: dato(p.frist),
    pris: p.pris === '' || p.pris == null ? '' : Math.max(0, Number(p.pris) || 0),
    agenda: tekst(p.agenda, 3000), info: tekst(p.info, 600), premier: tekst(p.premier, 1500), intern: tekst(p.intern, 1500)
  };
}

function lagrePlan(T, id, plan) {
  const planer = lesData(T, 'planer') || {};
  if (plan) planer[id] = rensPlan(plan);
  else if (planer[id]) delete planer[id];
  else return;
  skrivData(T, 'planer', planer);
}

function lagreLan(T, l, rolle) {
  if (!tekst(l.navn)) feil('LANet må ha et navn.');
  const plan = l.status === 'kommende' ? l.plan : null;
  if (l.id) {
    const id = String(l.id), i = T.lan.findIndex(x => x.id === id);
    if (i < 0) feil('Fant ikke LANet.');
    // Ellers kunne en admin gjort et tidligere LAN om til kommende og slettet det
    if (T.lan[i].status === 'tidligere' && l.status === 'kommende') krevRedaktor(rolle);
    lagrePlan(T, id, plan);
    T.lan[i] = lanRad(l, id);
  } else {
    const id = nyId();
    lagrePlan(T, id, plan);
    T.lan.push(lanRad(l, id));
  }
  return { ok: true, lan: lanMedPlan(T) };
}

/** Et LAN som har vært, kan bare redaktøren slette. */
function slettLan(T, id, rolle) {
  const f = T.lan.find(x => x.id === String(id));
  if (!f) feil('Fant ikke LANet.');
  if (f.status === 'tidligere') krevRedaktor(rolle);
  T.lan = T.lan.filter(x => x !== f);
  lagrePlan(T, f.id, null);
  const hall = lesData(T, 'hall') || {};
  if (hall[f.id]) { delete hall[f.id]; skrivData(T, 'hall', hall); }
  flyttTilbake(T, f.id, null);
  return { ok: true, lan: lanMedPlan(T) };
}

/** Gjør et kommende LAN til «Neste LAN», med alt som er lagt inn i planen. */
function startLan(T, id) {
  const f = lanMedPlan(T).find(x => x.id === String(id) && x.status === 'kommende');
  if (!f) feil('Fant ikke LANet.');
  if (!f.fra) feil('Legg inn datoen først.');
  const ev = lesInnstillinger(T);
  if (T.deltakere.length || (ev.fra && (ev.til || ev.fra) >= idag())) feil('«' + ev.navn + '» ligger allerede som neste LAN. Avslutt det først.');
  const p = f.plan || {};
  const ny = { navn: f.navn, sted: f.sted, fra: f.fra, til: f.til || f.fra, apner: p.apner || '', frist: p.frist || '',
    agenda: p.agenda || '', info: p.info || '', ansvarlige: p.ansvarlige || '', open: !!p.apner };
  if (p.pris !== '' && p.pris != null) ny.pris = p.pris;
  lagreInnstillinger(T, ny);
  if (p.premier) {
    const pr = lesData(T, 'premier') || {};
    const liste = pr.liste || [];
    p.premier.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 60).forEach(x => {
      const m = x.match(/^(\d{1,2})\s+(.+)$/);
      for (let i = 0; i < Math.min(20, m ? Number(m[1]) || 1 : 1); i++) {
        liste.push({ id: nyId(), navn: (m ? m[2] : x).slice(0, 60), kilde: 'hjul', vinner: '', vist: true });
      }
    });
    skrivData(T, 'premier', Object.assign({ trekning: null, melding: '' }, pr, { liste: liste }));
  }
  T.lan = T.lan.filter(x => x.id !== f.id);
  lagrePlan(T, f.id, null);
  return { ok: true };
}

/* ---------- Bordoppsett, turneringer og annet i «data» (JSON) ---------- */

const DATA_NOKLER = ['bordoppsett', 'turneringer', 'premier', 'sjekkliste', 'budsjett', 'erfaringer', 'planer', 'tekster', 'meldinger',
  'avstemning', 'stemmer', 'turpam', 'turSvar', 'hall', 'romliste', 'ansvar', 'ansvarMal', 'praktisk'];

function lesRad(T, key) {
  if (!DATA_NOKLER.includes(key)) feil('Ukjent nøkkel');
  return T.data[key] || '';
}

function lesData(T, key) {
  return hentData(T, key).verdi;
}

/** Fingeravtrykk av det som er lagret, så skrivData() ser om noen andre har lagret i mellomtiden. */
function revAv(tekst) {
  let h = 5381;
  for (let i = 0; i < tekst.length; i++) h = (h * 33 ^ tekst.charCodeAt(i)) >>> 0;
  return tekst.length + '-' + h;
}

function hentData(T, key) {
  const t = lesRad(T, key);
  let verdi = null;
  try { verdi = t ? JSON.parse(t) : null; } catch (e) { /* ødelagt JSON leses som tomt */ }
  return { ok: true, verdi: verdi, rev: revAv(t) };
}

/** Sendes «rev» med og den ikke stemmer, lagres ingenting. Da svarer den med det som ligger der, så nettsiden kan slå sammen endringene. */
function skrivData(T, key, verdi, rev) {
  if (!DATA_NOKLER.includes(key)) feil('Ukjent nøkkel');
  if (key === 'premier' && verdi && verdi.trekning && verdi.trekning.ny) { verdi.trekning.tid = Date.now(); delete verdi.trekning.ny; }
  const json = JSON.stringify(verdi == null ? null : verdi);
  if (json.length > 200000) feil('For mye data til å lagre.'); // et dokument i Firestore tar 1 MiB
  if (rev != null) {
    const naa = hentData(T, key);
    if (naa.rev !== rev) return { ok: true, konflikt: true, verdi: naa.verdi, rev: naa.rev };
  }
  T.data[key] = json;
  return { ok: true, rev: revAv(json) };
}

/** Premier og storskjerm: bare vinnere som er vist, og siste trekning med korte navn. */
function offentligePremier(T, deltakere) {
  const p = lesData(T, 'premier') || {};
  // Vinnere fra turneringer kan være lag, og «Team Rocket» skal ikke bli «Team R.». Er det en påmeldt, forkortes navnet uansett.
  const fulle = new Set(deltakere.map(d => d.navn));
  const vinner = x => String(x.kilde || '').startsWith('t:') && !fulle.has(String(x.vinner)) ? String(x.vinner) : kortNavn(String(x.vinner));
  const liste = (p.liste || []).filter(x => x && x.vist && x.vinner).map(x => ({ navn: x.navn, vinner: vinner(x) }));
  const t = p.trekning;
  const trekning = t && t.id ? { id: t.id, premie: t.premie || '', tid: t.tid || 0, vinner: kortNavn(String(t.vinner || '')), widx: Number(t.widx) || 0,
    kandidater: (t.kandidater || []).slice(0, 80).map(n => kortNavn(String(n))) } : null;
  return { liste: liste, trekning: trekning, melding: String(p.melding || '').slice(0, 300) };
}

/** Sletter foresatte, allergier og kommentarer når LANet er over, uten å avslutte det. */
function slettPrivat(T) {
  const ev = lesInnstillinger(T);
  if (!ev.fra || (ev.til || ev.fra) >= idag()) feil('LANet er ikke over ennå.');
  T.deltakere.forEach(p => { p.fnavn = p.ftlf = p.info = p.kommentar = ''; });
  return { ok: true };
}

/* ---------- Kabelkaos: påskeegget for admins (docs/spill.js) ---------- */

/** Lagrer hvor langt en spiller har kommet. Fremgang og rekord går aldri nedover. Bare den som har kommet til spillet, får topplisten. */
function lagreSpill(T, b) {
  const id = String(b.id || ''), navn = String(b.navn || '').replace(/[\u0000-\u001f]/g, ' ').replace(/^[\s']+/, '').trim().slice(0, 20);
  if (!/^s[a-z0-9]{8,24}$/.test(id) || !navn) feil('Spillernavnet mangler.');
  const tall = (v, maks) => Math.max(0, Math.min(maks, Math.floor(Number(v)) || 0));
  const alle = T.spill;
  let p = alle.find(x => x.id === id);
  if (!p) {
    if (alle.length >= 200) feil('Listen er full.');
    p = { id: id, steg: 0, best: 0, nett: 0, kom: 0 };
    alle.push(p);
  }
  p.navn = navn;
  p.steg = Math.max(p.steg, tall(b.steg, 6));
  p.best = Math.max(p.best, tall(b.best, 5000));
  p.nett = Math.max(p.nett, tall(b.nett, 30));
  p.sist = Date.now();
  if (p.steg === 6 && !p.kom) p.kom = p.sist;
  if (p.steg < 6) return { ok: true };
  return { ok: true, toppliste: alle.filter(p => p.steg === 6 && p.best).sort((x, y) => y.best - x.best || x.kom - y.kom).map(p => ({ navn: p.navn, best: p.best, nett: p.nett, meg: p.id === id })) };
}

/**
 * Avslutter det aktive LANet: legger det i «Tidligere», flytter deltakerne til arkivet
 * uten telefonnumre, foresatte og allergier, tømmer deltakerlista og stenger påmeldingen.
 * «vinnere» er det admin har godkjent for Hall of fame: [{ hva, hvem }].
 */
function avsluttLan(T, vinnere) {
  const ev = lesInnstillinger(T), liste = T.deltakere;
  // Et nytt forsøk etter en avslutning som gikk bra, skal ikke legge LANet inn en gang til
  if (!ev.fra && !liste.length) feil('Det er ikke noe LAN å avslutte. Det kan være avsluttet allerede.');
  T.nyKopi = lagKopi(T);
  const lanId = nyId();
  lagreErfaring(T, lanId, ev, liste);
  T.lan.push(lanRad({ status: 'tidligere', navn: ev.navn, fra: ev.fra, til: ev.til, sted: ev.sted,
    deltakere: liste.filter(p => erPameldt(p, ev) || p.mott).length }, lanId));
  lagreHall(T, lanId, vinnere, liste);
  flyttTilbake(T, 'naa', lanId);
  // Koden følger LANet, så lenken som er delt, virker fortsatt. ID-ene gir de som var med, koden når deltakerlista er tømt
  T.egenskaper.tilbake = { [lanId]: { kode: tilbakeKode(T, 'naa') || hex(16), ider: liste.filter(p => erPameldt(p, ev) || p.mott).map(p => p.id) } };
  if (liste.length) T.nyttArkiv = { id: lanId, innhold: { navn: ev.navn, arkivert: oslo(),
    liste: liste.map(p => ({ navn: p.navn, alder: p.alder, betalt: p.betalt, vask: p.vask })) } };
  T.deltakere = [];
  lagreInnstillinger(T, { open: false, fra: '', til: '', apner: '', frist: '', agenda: '', info: '',
    ansvarlige: '', kontaktnavn: '', kontakttlf: '' });
  skrivData(T, 'turneringer', []);
  skrivData(T, 'premier', null);
  skrivData(T, 'budsjett', null);
  tomMer(T);
  T.egenskaper.skjerm = hex(16);
  MOTTAKERE.filter(k => k !== 'gruppe').forEach(k => fjernMottaker(T, k)); // neste LAN kan ha andre ansvarlige. Gruppa blir stående
  const sjekk = lesData(T, 'sjekkliste');
  if (Array.isArray(sjekk)) skrivData(T, 'sjekkliste', sjekk.map(x => ({ t: x.t, ok: false })));
  return { ok: true, arkivert: liste.length };
}

/** Husker hvordan LANet var, til fanen Erfaringer. Aldri navn på deltakere eller vinnere. */
function lagreErfaring(T, id, ev, liste) {
  const alle = lesData(T, 'erfaringer') || {};
  const penger = lesData(T, 'budsjett') || {};
  alle[id] = { fakta: {
    pameldt: liste.filter(p => erPameldt(p, ev)).length, venter: liste.filter(p => !erPameldt(p, ev)).length, mott: liste.filter(p => p.mott).length, betalt: liste.filter(p => p.betalt).length,
    u18: liste.filter(p => p.alder === 'Under 18').length, pris: ev.pris, frist: ev.frist,
    mat: Number(penger.mat) || 0, premieutgift: Number(penger.premier) || 0, annet: Number(penger.annet) || 0,
    agenda: ev.agenda, pakkeliste: ev.pakkeliste, ansvarlige: ev.ansvarlige,
    premier: ((lesData(T, 'premier') || {}).liste || []).map(p => p.navn),
    turneringer: (lesData(T, 'turneringer') || []).map(t => t.navn),
    sjekkliste: (lesData(T, 'sjekkliste') || []).map(x => (x.ok ? '✓ ' : '○ ') + x.t),
    ansvar: (lesData(T, 'ansvar') || []).filter(x => x.hvem).map(x => x.navn + ': ' + x.hvem)
  } };
  // Notatene beholdes, men detaljene fra de eldste LANene fjernes først.
  for (const gammel of Object.keys(alle)) {
    if (JSON.stringify(alle).length < 150000) break;
    if (gammel !== id) delete alle[gammel].fakta;
  }
  skrivData(T, 'erfaringer', alle);
}

function oppdater(T, id, felt, verdi) {
  if (!['betalt', 'vask', 'kommentar', 'mott', 'sagt'].includes(felt)) feil('Ukjent felt');
  // «Sier betalt» settes bare av deltakeren selv. Admin kan ta det bort når betalingen ikke finnes i Vipps
  if (felt === 'sagt' && verdi) feil('Ukjent verdi');
  finnRad(T, id)[felt] = felt === 'kommentar' ? rens(verdi, 300) : felt === 'sagt' ? '' : !!verdi;
  return { ok: true };
}

const finnRad = (T, id) => T.deltakere.find(x => x.id === String(id)) || feil('Fant ikke deltakeren.');

/** Retter opplysningene om en påmeldt. */
function endreDeltaker(T, id, d) {
  const alder = tilAlder(d.alder), u18 = alder === 'Under 18';
  const navn = rens(d.navn, 80), tlf = rensTlf(d.tlf);
  if (!navn || !tlf || !alder) feil('Fyll ut navn, mobilnummer og alder.');
  Object.assign(finnRad(T, id), { navn, alder, tlf, utstyr: rens(d.utstyr, 30), fnavn: u18 ? rens(d.fnavn, 80) : '', ftlf: u18 ? rensTlf(d.ftlf) : '',
    info: rens(d.info, 500), kommentar: rens(d.kommentar, 300) });
  return { ok: true };
}

function slett(T, id) {
  const p = finnRad(T, id);
  T.deltakere = T.deltakere.filter(x => x !== p);
  return { ok: true };
}

/* ---------- Min side: stemmer, turneringspåmelding og eget rom ----------
   Ingen innlogging. Påmeldings-ID-en er nøkkelen, og den ligger bare i nettleseren til den som meldte seg på.
   Det admin setter opp (avstemning, turpam, romliste) og det deltakerne svarer (stemmer, turSvar) ligger hver for seg,
   så en admin som lagrer, aldri skriver over et svar. */

function lesAlt(T) {
  return Object.fromEntries(DATA_NOKLER.map(k => [k, lesData(T, k)]));
}

function merOffentlig(T, liste) {
  const d = lesAlt(T), navn = {};
  liste.forEach(p => { navn[p.id] = kortNavn(p.navn); });
  const av = d.avstemning || {}, st = Object.keys(d.stemmer || {}).filter(id => navn[id]).map(id => d.stemmer[id]);
  const antall = (felt, id) => st.filter(x => (x[felt] || []).includes(id)).length;
  const t = tilbakeLan(T, lesInnstillinger(T));
  return {
    avstemning: av.apen ? { spill: (av.spill || []).map(x => ({ id: x.id, navn: x.navn, s: antall('s', x.id), t: antall('t', x.id) })) } : null,
    turpam: (d.turpam || []).map(t => {
      const s = turLevende((d.turSvar || {})[t.id], navn);
      return { id: t.id, navn: t.navn, str: Number(t.str) || 1, apen: !!t.apen,
        lag: s.lag.map(l => ({ id: l.id, navn: l.navn, m: l.m.map(id => navn[id]) })), leter: s.leter.map(id => navn[id]) };
    }),
    hall: d.hall || {},
    romVis: !!(d.romliste && d.romliste.vis),
    tilbake: t ? { navn: t.navn, kode: tilbakeKode(T, t.id) } : null
  };
}

/** Svarene uten dem som er fjernet fra deltakerlista. Tomme lag forsvinner. */
function turLevende(s, finnes) {
  return {
    lag: ((s && s.lag) || []).map(l => ({ id: l.id, navn: l.navn, m: l.m.filter(id => finnes[id]) })).filter(l => l.m.length),
    leter: ((s && s.leter) || []).filter(id => finnes[id])
  };
}

/**
 * Finner en påmelding med navn og mobilnummer. «felt» er tlf (deltakeren) eller ftlf (foresatte).
 * Nummeret må stemme helt. I fornavnet godtas små skrivefeil (navnAvstand).
 * Feil forsøk telles likt for begge. Bremsen sjekkes før oppslaget, ellers ville riktig svar sluppet gjennom etter mange gjett.
 */
function finnMedNavn(T, felt, navn, tlf, mangler) {
  const n = String(navn || '').trim(), t = tlfNokkel(tlf || '');
  if (!n || t.length < 8) feil(mangler);
  const prov = bareSjekk => { brems('finnalle', 150, '', bareSjekk); brems('finn' + t.slice(0, 20), 10, '', bareSjekk); };
  prov(true);
  const like = T.deltakere.filter(p => tlfNokkel(p[felt]) === t).map(p => ({ p: p, d: navnAvstand(n, p.navn) }))
    .filter(x => x.d < 9).sort((a, b) => a.d - b.d);
  // To søsken som ligner like mye på det som er skrevet: heller ingen enn feil barn. Er fornavnet helt likt, vises den første
  const p = like.length && !(like[1] && like[1].d === like[0].d && like[0].d > 0.5) ? like[0].p : null;
  if (!p) {
    prov(false);
    feil('Fant ingen påmelding med det navnet og nummeret.');
  }
  return p;
}

/** Navnet delt i ord, uten store bokstaver, aksenter og bindestreker. */
function navnOrd(v) {
  return String(v).toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ');
}

/**
 * 0 = hele navnet er likt, 0,5 = fornavnet er likt, 1,5 og 2,5 = én eller to skrivefeil i fornavnet, 9 = et annet navn.
 * To feil godtas bare i fornavn på minst seks bokstaver, og ingen i dem på én eller to.
 */
function navnAvstand(skrevet, pameldt) {
  const a = navnOrd(skrevet), b = navnOrd(pameldt);
  if (!a[0] || !b[0]) return 9;
  if (a.join('') === b.join('')) return 0;
  // Doble fornavn: «Per Ole» og «Perole» er samme navn
  const par = [[a[0], b[0]], [a.join(''), b.slice(0, 2).join('')], [a.slice(0, 2).join(''), b[0]]];
  const best = Math.min.apply(null, par.map(([x, y]) => {
    const f = skrivefeil(x, y), n = Math.min(x.length, y.length);
    return f <= (n < 3 ? 0 : n < 6 ? 1 : 2) ? f : 9;
  }));
  return best === 9 ? 9 : best + 0.5;
}

/** Antall bokstaver som er feil, mangler, er for mye eller har byttet plass. */
function skrivefeil(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** For den som bytter mobil eller meldte seg på før siden husket ID-en: fornavn og mobilnummer. */
function finnMeg(T, navn, tlf) {
  return minSide(T, finnMedNavn(T, 'tlf', navn, tlf, 'Skriv navnet og mobilnummeret du meldte deg på med.').id);
}

/**
 * «Se ditt barn» på foreldresiden: barnets fornavn og mobilnummeret til den foresatte i påmeldingen.
 * Bare til å se på. ID-en sendes aldri med, for med den kunne man stemt og meldt på turneringer for barnet.
 */
function seBarn(T, navn, tlf) {
  const p = finnMedNavn(T, 'ftlf', navn, tlf, 'Skriv fornavnet til barnet og ditt eget mobilnummer.');
  const ut = { ok: true, navn: kortNavn(p.navn), pameldt: erPameldt(p, lesInnstillinger(T)) };
  if (!ut.pameldt) { ut.sagt = !!p.sagt; return ut; }
  const d = lesAlt(T);
  ut.tur = (d.turpam || []).map(t => {
    const s = (d.turSvar || {})[t.id] || {}, l = (s.lag || []).find(x => x.m.includes(p.id));
    return l || (s.leter || []).includes(p.id) ? { navn: t.navn, str: Number(t.str) || 1, lag: l ? l.navn : '' } : null;
  }).filter(Boolean);
  return Object.assign(ut, egneRom(d, p.id));
}

/** Det praktiske som bare påmeldte og foresatte til påmeldte får se. Dette er standardtekstene, og det redaktøren har endret, ligger under «praktisk» i «Data». */
const PRAKTISK = {
  foStart: 'Kom når programmet starter, ikke før.',
  foSov: 'Alle sover i rommet de har fått, på grunn av brannsikkerheten. Ta med eget liggeunderlag eller madrass, og dyne eller sovepose.',
  foMat: 'Vi tar hensyn til allergiene som står i påmeldingen. Er noe endret, så si fra til oss.',
  foSlutt: 'Alle er med på vasken før de drar. Vent med å hente til vi sier fra at vasken er ferdig. Må noen dra tidligere, så gi beskjed på forhånd.'
};

function praktisk(endret) {
  const ut = {};
  Object.keys(PRAKTISK).forEach(k => { ut[k] = (endret && endret[k]) || PRAKTISK[k]; });
  return ut;
}

/** Rommene til én deltaker, når admin har slått på visningen. */
function egneRom(d, id) {
  const r = d.romliste, ut = {};
  if (r && r.vis) ['sov', 'vask'].forEach(k => {
    const rom = r[k] && (r[k].rom || []).find(x => x.id === (r[k].hvem || {})[id]);
    if (rom) ut[k] = { navn: rom.navn, ansv: rom.ansv || '' };
  });
  return ut;
}

function finnDeltaker(T, id) {
  const p = /^i[0-9a-f]{8}$/.test(String(id || '')) && T.deltakere.find(x => x.id === id);
  if (!p) { brems('ukjentid', 200); feil('Fant ikke påmeldingen din. Finn den igjen med navn og mobilnummer.'); }
  return p;
}

/** Det bare denne deltakeren får se: egne svar. Eget rom kommer først når deltakeren er påmeldt. */
function minSide(T, id) {
  const p = finnDeltaker(T, id), d = lesAlt(T), st = (d.stemmer || {})[p.id] || {}, tur = {};
  (d.turpam || []).forEach(t => {
    const s = (d.turSvar || {})[t.id]; if (!s) return;
    const l = s.lag.find(x => x.m.includes(p.id));
    if (l) tur[t.id] = l.id; else if (s.leter.includes(p.id)) tur[t.id] = 'leter';
  });
  const ut = { ok: true, id: p.id, navn: kortNavn(p.navn), pameldt: erPameldt(p, lesInnstillinger(T)), sagt: !!p.sagt, s: st.s || [], t: st.t || [], f: st.f || '', tur: tur };
  if (ut.pameldt) Object.assign(ut, egneRom(d, p.id));
  return ut;
}

function krevPameldt(T, p) {
  if (!erPameldt(p, lesInnstillinger(T))) feil('Du kan være med på dette når betalingen er bekreftet.');
}

function stem(T, b) {
  const p = finnDeltaker(T, b.id), av = lesData(T, 'avstemning') || {};
  if (!av.apen) feil('Avstemningen er stengt.');
  krevPameldt(T, p);
  const gyldig = (av.spill || []).map(x => x.id), velg = l => gyldig.filter(id => Array.isArray(l) && l.includes(id));
  const alle = lesData(T, 'stemmer') || {};
  alle[p.id] = { s: velg(b.s), t: velg(b.t), f: String(b.f || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) };
  skrivData(T, 'stemmer', alle);
  return minSide(T, p.id);
}

/** gjor: «alene», «leter», «nytt» (lagnavn i navn), «bli» (lag) eller «av». Man er bare med én gang i hver turnering. */
function turMeld(T, b) {
  const p = finnDeltaker(T, b.id), t = (lesData(T, 'turpam') || []).find(x => x.id === b.tur);
  if (!t) feil('Fant ikke turneringen.');
  if (!t.apen) feil('Påmeldingen til turneringen er stengt. Ta kontakt med de ansvarlige for LANet.');
  if (b.gjor !== 'av') krevPameldt(T, p);
  const finnes = {}; T.deltakere.forEach(x => { finnes[x.id] = true; });
  const alle = lesData(T, 'turSvar') || {}, s = turLevende(alle[t.id], finnes), str = Number(t.str) || 1;
  s.lag.forEach(l => { l.m = l.m.filter(id => id !== p.id); });
  s.leter = s.leter.filter(id => id !== p.id);
  if (b.gjor === 'alene' && str === 1 || b.gjor === 'leter' && str > 1) s.leter.push(p.id);
  else if (b.gjor === 'bli') {
    const l = s.lag.find(x => x.id === b.lag);
    if (!l || !l.m.length) feil('Laget finnes ikke lenger.');
    if (l.m.length >= str) feil('Laget er fullt.');
    l.m.push(p.id);
  } else if (b.gjor === 'nytt' && str > 1) {
    const navn = String(b.navn || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30);
    if (!navn) feil('Skriv navnet på laget.');
    if (s.lag.some(l => l.m.length && l.navn.toLowerCase() === navn.toLowerCase())) feil('Det finnes allerede et lag med det navnet.');
    s.lag.push({ id: nyId(), navn: navn, m: [p.id] });
  } else if (b.gjor !== 'av') feil('Ukjent valg.');
  s.lag = s.lag.filter(l => l.m.length);
  alle[t.id] = s;
  skrivData(T, 'turSvar', alle);
  return minSide(T, p.id);
}

/** For admin: fjern et lag (de som var på det, står igjen uten lag), eller fordel dem uten lag. */
function turRett(T, b) {
  const t = (lesData(T, 'turpam') || []).find(x => x.id === b.tur);
  if (!t) feil('Fant ikke turneringen. Prøv igjen om litt.');
  const navn = {}; T.deltakere.forEach(x => { navn[x.id] = kortNavn(x.navn); });
  const alle = lesData(T, 'turSvar') || {}, s = turLevende(alle[t.id], navn), str = Number(t.str) || 1;
  if (b.gjor === 'fjernLag') {
    const l = s.lag.find(x => x.id === b.lag);
    if (l) { s.lag = s.lag.filter(x => x !== l); s.leter = s.leter.concat(l.m); }
  } else if (b.gjor === 'fordel' && str > 1) {
    s.lag.forEach(l => { while (l.m.length < str && s.leter.length) l.m.push(s.leter.shift()); });
    while (s.leter.length) {
      const m = s.leter.splice(0, str); let n = 'Laget til ' + navn[m[0]];
      for (let i = 2; s.lag.some(l => l.navn === n); i++) n = 'Laget til ' + navn[m[0]] + ' ' + i;
      s.lag.push({ id: nyId(), navn: n, m: m });
    }
  } else feil('Ukjent valg.');
  alle[t.id] = s;
  skrivData(T, 'turSvar', alle);
  return { ok: true };
}

/* ---------- «Jeg har betalt» og varsel på Telegram ----------
   Vipps-kassa kan ikke si fra til siden. Derfor er det deltakeren eller den foresatte som sier fra, og en admin som bekrefter med «Betalt».
   Nøkkelen til boten og hvem som får varsel, ligger i lan/egenskaper. De er ikke med i sikkerhetskopiene og sendes aldri til nettsiden. */

const MAKS_VARSLER = 10; // på ti minutter, så falske påmeldinger ikke kan fylle Telegram. Alle telles likevel på adminsiden
const ADMIN_LENKE = 'https://afklan.no/admin';

/**
 * «ider» fra nettleseren til den påmeldte, eller navn og foresattes nummer som i «Se ditt barn». Bare det første trykket for hver deltaker gir varsel.
 * Svarer med { nye, antall }, og behandle() sender varselet når alt er lagret.
 */
function sagtBetalt(T, b) {
  const ev = lesInnstillinger(T), liste = T.deltakere;
  const ider = b.navn ? [finnMedNavn(T, 'ftlf', b.navn, b.tlf, 'Skriv fornavnet til barnet og ditt eget mobilnummer.').id]
    : (Array.isArray(b.ider) ? b.ider : []).slice(0, 10).map(String);
  const valgte = liste.filter(p => ider.includes(p.id));
  if (!valgte.length) finnDeltaker(T, ''); // teller forsøket og svarer med en feil
  const nye = valgte.filter(p => !erPameldt(p, ev) && !p.sagt);
  nye.forEach(p => { p.sagt = oslo(); });
  return { nye: nye.map(p => p.navn), antall: liste.filter(p => !erPameldt(p, ev) && p.sagt).length };
}

/** Bare fornavn og forbokstav. Tegn som kan bli til en lenke i Telegram, tas bort. */
function varselTekst(navn, antall) {
  const n = navn.map(x => kortNavn(String(x).replace(/[^\p{L}\p{M}\p{N} '-]/gu, ' ').trim()).slice(0, 40) || 'En deltaker');
  return '💸 ' + (n.length > 1 ? n.slice(0, -1).join(', ') + ' og ' : '') + n[n.length - 1] + ' har trykket «Jeg har betalt».\n\n' +
    'Sjekk at pengene er kommet i Vipps, og kryss av «Betalt» under Deltakere:\n' + ADMIN_LENKE +
    (antall > 1 ? '\n\n' + antall + ' venter på at dere bekrefter.' : '');
}

// Hovedansvarlig, ansvarlig for påmelding, kontaktpersonen for LANet og gruppa LAN-Masters
const MOTTAKERE = ['hoved', 'pamelding', 'kontakt', 'gruppe'];

/** Det admin får se. Aldri nøkkelen eller ID-ene. */
function varselStatus(T) {
  const bot = T.egenskaper.tgBot, m = T.egenskaper.tgMottakere || {};
  const ut = { bot: bot ? bot.navn : '' };
  MOTTAKERE.forEach(k => { ut[k] = m[k] ? { navn: m[k].navn, pa: !!m[k].pa, feil: !!m[k].feil } : null; });
  return ut;
}

function fjernMottaker(T, hvem) {
  if (T.egenskaper.tgMottakere) delete T.egenskaper.tgMottakere[hvem];
  delete T.egenskaper['tgKode-' + hvem];
}

/** Kaller Telegram. Feilen kan ha nøkkelen i seg, så den sendes aldri videre og logges ikke. */
async function telegram(nokkel, metode, data) {
  try {
    const r = await fetch('https://api.telegram.org/bot' + nokkel + '/' + metode,
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data || {}), signal: AbortSignal.timeout(10000) });
    return await r.json();
  } catch (e) { feil('Fikk ikke kontakt med Telegram. Prøv igjen om litt.'); }
}

/** Sender til alle som er slått på. Har samme person flere roller, kommer det bare én melding. Svarer med hvor mange som fikk den, og husker hvem den ikke kom fram til. */
async function sendVarsel(lager, melding) {
  const { tgBot: bot, tgMottakere: m = {} } = (await lager.les()).egenskaper, ut = {};
  if (!bot) return 0;
  for (const k of MOTTAKERE.filter(k => m[k] && m[k].pa)) {
    const lik = Object.keys(ut).find(x => ut[x].fra === m[k].id);
    if (lik) { ut[k] = { ...ut[lik], kopi: true }; continue; }
    const send = chat => telegram(bot.nokkel, 'sendMessage', { chat_id: chat, text: melding, link_preview_options: { is_disabled: true } }).catch(() => ({ ok: false }));
    let id = m[k].id, j = await send(id);
    // En gruppe får ny ID når Telegram gjør den om til en supergruppe
    const ny = !j.ok && j.parameters && j.parameters.migrate_to_chat_id;
    if (ny) { id = ny; j = await send(id); }
    ut[k] = { fra: m[k].id, id: id, feil: !j.ok };
  }
  const endret = Object.keys(ut).filter(k => ut[k].id !== m[k].id || ut[k].feil !== !!m[k].feil);
  if (endret.length) await lager.endre(T => {
    const naa = T.egenskaper.tgMottakere || {};
    endret.forEach(k => { if (naa[k] && naa[k].id === ut[k].fra) { naa[k].id = ut[k].id; naa[k].feil = ut[k].feil; } });
  });
  return Object.keys(ut).filter(k => !ut[k].feil && !ut[k].kopi).length;
}

/**
 * gjor: «bot» (nokkel, tom = fjern boten. Bare redaktøren), «kobling» (lager lenken), «sjekk» (er lenken brukt?), «slaa» (pa), «fjern» eller «prove».
 * «hvem» er en av MOTTAKERE. Alle svar har den nye statusen.
 */
async function endreVarsel(lager, b) {
  const hvem = String(b.hvem || ''), ut = {}, { egenskaper: E } = await lager.les(), bot = E.tgBot;
  if (['kobling', 'sjekk', 'slaa', 'fjern'].includes(b.gjor) && !MOTTAKERE.includes(hvem)) feil('Ukjent mottaker.');
  if (b.gjor === 'bot') {
    const t = tekst(b.nokkel);
    let ny = null;
    if (t) {
      if (!/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(t)) feil('Det ser ikke ut som nøkkelen fra BotFather. Den har tall, et kolon og mange bokstaver.');
      const j = await telegram(t, 'getMe');
      if (!j.ok) feil('Telegram kjenner ikke denne nøkkelen. Kopier den på nytt fra BotFather.');
      await telegram(t, 'deleteWebhook'); // ellers virker ikke getUpdates
      ny = { nokkel: t, navn: j.result.username };
    }
    await lager.endre(T => {
      const for_ = T.egenskaper.tgBot;
      if (ny) T.egenskaper.tgBot = ny; else delete T.egenskaper.tgBot;
      // En annen bot kan ikke skrive til dem som bare har startet den gamle
      if (!ny || !for_ || for_.navn !== ny.navn) MOTTAKERE.forEach(k => fjernMottaker(T, k));
    });
  } else if (b.gjor === 'kobling') {
    if (!bot) feil('Boten er ikke lagt inn ennå.');
    const kode = hex(32);
    await lager.endre(T => { T.egenskaper['tgKode-' + hvem] = { kode: kode, tid: Date.now() }; });
    ut.lenke = 'https://t.me/' + bot.navn + (hvem === 'gruppe' ? '?startgroup=' : '?start=') + kode;
  } else if (b.gjor === 'sjekk') {
    const k = E['tgKode-' + hvem];
    if (!bot || !k || Date.now() - k.tid > 864e5) feil('Lenken er for gammel. Lag en ny.'); // Telegram husker meldingene til boten i ett døgn
    const j = await telegram(bot.nokkel, 'getUpdates', { offset: -100, limit: 100, timeout: 0, allowed_updates: ['message'] });
    if (!j.ok) feil('Telegram svarte ikke som det skulle. Prøv igjen om litt.');
    const treff = (j.result || []).map(u => u.message).filter(x => x && x.chat && (x.chat.type === 'private') === (hvem !== 'gruppe') && x.chat.type !== 'channel'
      && /^\/start(@\w+)?\s/.test(x.text || '') && x.text.trim().split(/\s+/)[1] === k.kode).pop();
    if (treff) {
      const c = treff.chat, navn = String(c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Uten navn').slice(0, 60);
      await lager.endre(T => {
        T.egenskaper.tgMottakere = { ...T.egenskaper.tgMottakere, [hvem]: { id: c.id, navn: navn, pa: true } };
        delete T.egenskaper['tgKode-' + hvem];
      });
      await telegram(bot.nokkel, 'sendMessage', { chat_id: c.id, text: '✅ Klart! Her kommer det en melding når noen på AFK LAN trykker «Jeg har betalt».' }).catch(() => {}); // mottakeren er lagret uansett
    }
    ut.funnet = !!treff;
  } else if (b.gjor === 'slaa') {
    await lager.endre(T => {
      const m = T.egenskaper.tgMottakere || {};
      if (!m[hvem]) feil('Ikke koblet til ennå.');
      m[hvem].pa = !!b.pa;
    });
  } else if (b.gjor === 'fjern') await lager.endre(T => fjernMottaker(T, hvem));
  else if (b.gjor === 'prove') ut.sendt = await sendVarsel(lager, '👋 Dette er en prøve fra AFK LAN. Varslene virker.');
  else feil('Ukjent valg.');
  return Object.assign(ut, { ok: true, varsel: varselStatus(await lager.les()) });
}

/* ---------- Hall of fame ---------- */

/** Vinnerne vises for alle også etter LANet, så påmeldte står alltid med fornavn og forbokstav. */
function lagreHall(T, lanId, vinnere, liste) {
  const fulle = liste.map(p => p.navn), v = (Array.isArray(vinnere) ? vinnere : []).slice(0, 40)
    .map(x => ({ hva: String(x.hva || '').trim().slice(0, 60), hvem: String(x.hvem || '').trim().slice(0, 80) }))
    .filter(x => x.hvem).map(x => ({ hva: x.hva, hvem: fulle.includes(x.hvem) ? kortNavn(x.hvem) : x.hvem }));
  if (!v.length) return;
  const hall = lesData(T, 'hall') || {};
  hall[lanId] = v;
  skrivData(T, 'hall', hall);
}

/** Tømmer det som hører til LANet som er over. Rommene og spillene beholdes, og ansvarsområdene kan hentes fram igjen. */
function tomMer(T) {
  const av = lesData(T, 'avstemning'), r = lesData(T, 'romliste'), a = lesData(T, 'ansvar');
  if (av) skrivData(T, 'avstemning', Object.assign(av, { apen: false }));
  skrivData(T, 'stemmer', null);
  skrivData(T, 'turpam', []);
  skrivData(T, 'turSvar', null);
  if (r) {
    const ren = x => ({ rom: ((x && x.rom) || []).map(y => ({ id: y.id, navn: y.navn, ansv: '' })), hvem: {} });
    skrivData(T, 'romliste', { vis: false, ekstra: [], sov: ren(r.sov), vask: ren(r.vask) });
  }
  if (Array.isArray(a)) {
    const uten = l => (l || []).map(x => ({ id: x.id, t: x.t, ok: false }));
    skrivData(T, 'ansvarMal', a.map(x => ({ id: x.id, navn: x.navn, hvem: '', opp: uten(x.opp), vite: uten(x.vite) })));
    skrivData(T, 'ansvar', null);
  }
}

/* ---------- Anonym tilbakemelding: uten navn og tidspunkt ---------- */

const TILBAKE_DAGER = 21;

/** LANet det kan svares om: fra siste dag og tre uker fram. «naa» er LANet som ikke er avsluttet ennå. */
function tilbakeLan(T, ev) {
  const d = new Date(idag() + 'T12:00:00Z').getTime();
  const apen = (fra, til) => { const s = new Date((til || fra) + 'T12:00:00Z').getTime(); return !!fra && d >= s && d <= s + TILBAKE_DAGER * 864e5; };
  if (apen(ev.fra, ev.til)) return { id: 'naa', navn: ev.navn };
  const l = T.lan.filter(x => x.status === 'tidligere' && apen(x.fra, x.til)).sort((a, b) => (a.fra < b.fra ? 1 : -1))[0];
  return l ? { id: l.id, navn: l.navn } : null;
}

/**
 * Koden som trengs for å svare, så bare de som var med, kan gjøre det. Den er lik for alle, og svaret har aldri med hvem som sendte det.
 * Ligger i egenskaper: tilbake = { LAN-ID: { kode, ider } }. Lages i klargjor() når det kan svares.
 */
const tilbakeKode = (T, lanId) => ((T.egenskaper.tilbake || {})[lanId] || {}).kode;
function nyTilbakeKode(T, lanId) {
  T.egenskaper.tilbake = { ...T.egenskaper.tilbake, [lanId]: { kode: hex(16), ider: [] } };
}

function lagreTilbake(T, b) {
  if (b.nettside) feil('Svaret ble stoppet av spamfilteret. Last siden på nytt og prøv igjen.');
  const k = Math.round(Number(b.karakter));
  if (!(k >= 1 && k <= 5)) feil('Velg en karakter fra 1 til 5.');
  const l = tilbakeLan(T, lesInnstillinger(T));
  if (!l) feil('Det er ikke mulig å svare akkurat nå.');
  if (String(b.kode || '') !== tilbakeKode(T, l.id)) feil('Bare de som var med, kan svare. Bruk lenken i meldingen fra de ansvarlige for LANet.');
  if (T.tilbake.filter(x => x.lan === l.id).length >= 200) feil('Vi har fått nok svar. Takk likevel!');
  brems('tilbake', 60, 'Mange svarer akkurat nå. Prøv igjen om ti minutter.', true);
  T.tilbake.push({ navn: rens(l.navn, 80), lan: l.id, karakter: k, bra: rens(b.bra, 500), bedre: rens(b.bedre, 500) });
  return { ok: true };
}

/** Gir svarene ny LAN-ID når LANet avsluttes. Uten ny ID slettes de. */
function flyttTilbake(T, fra, til) {
  if (til) T.tilbake.forEach(x => { if (x.lan === fra) x.lan = til; });
  else T.tilbake = T.tilbake.filter(x => x.lan !== fra);
}

/* ---------- Flytting fra Google-arket ----------
   firebase/flytt.html henter alt fra den gamle serveren med redaktørkoden, og sender det hit. Det som ligger her fra før, byttes ut, etter at det er tatt en kopi. */

function flyttInn(T, d) {
  const a = d.admin || {}, liste = Array.isArray(a.deltakere) ? a.deltakere : feil('Deltakerlista mangler.');
  if (!a.ev || !Array.isArray(a.lan)) feil('Innstillingene eller LANene mangler.');
  const ider = new Set(liste.map(p => p.id));
  if (ider.size !== liste.length || !liste.every(p => /^i[0-9a-f]{8}$/.test(p.id) && p.navn)) feil('Noe er galt med deltakerlista. Ingenting er flyttet.');
  T.nyKopi = lagKopi(T);
  lagreInnstillinger(T, a.ev, 'redaktor');
  if (a.adminKode && String(a.adminKode) !== T.innstillinger.redaktor_kode) T.innstillinger.admin_kode = String(a.adminKode);
  if (/^[0-9a-f]{16}$/.test(a.skjermKode)) T.egenskaper.skjerm = a.skjermKode;
  T.deltakere = liste.map(p => ({ id: p.id, registrert: rens(p.registrert, 20), navn: rens(p.navn, 80), alder: tilAlder(p.alder), tlf: rensTlf(p.tlf), utstyr: rens(p.utstyr, 30),
    fnavn: rens(p.fnavn, 80), ftlf: rensTlf(p.ftlf), info: rens(p.info, 500), betalt: !!p.betalt, vask: !!p.vask, kommentar: rens(p.kommentar, 300), mott: !!p.mott, sagt: rens(p.sagt, 20) }));
  T.lan = a.lan.map(l => lanRad(l, String(l.id)));
  T.tilbake = (d.svar || []).map(x => ({ navn: rens(x.navn, 80), lan: String(x.lan), karakter: Number(x.karakter) || 0, bra: rens(x.bra, 500), bedre: rens(x.bedre, 500) }));
  T.data = {};
  DATA_NOKLER.forEach(k => { if (d.data && d.data[k] != null) skrivData(T, k, d.data[k]); });
  return { ok: true, deltakere: T.deltakere.length, lan: T.lan.length, svar: T.tilbake.length, data: Object.keys(T.data).length };
}

/* ---------- Kallene ---------- */

// Uten kode. (T, b) => svar
const LES = {
  public: T => filtrer(offentlig(T)),
  skjerm: (T, b) => { const riktig = String(b.k || '') === T.egenskaper.skjerm; return Object.assign(filtrer(offentlig(T), riktig), riktig ? {} : { sperret: true }); },
  alt: medTilgang,
  finnMeg: (T, b) => finnMeg(T, b.navn, b.tlf),
  barn: (T, b) => seBarn(T, b.navn, b.tlf),
  meg: (T, b) => minSide(T, b.id)
};
const SKRIV = {
  register: (T, b) => registrer(T, b.data || {}),
  sagtBetalt, stem, turMeld,
  tilbake: lagreTilbake
};
// Telles når det er lagret, så et forsøk databasen kjører på nytt, ikke telles to ganger
const TELLES = { register: 'pameldt', tilbake: 'tilbake' };

// Krever admin-koden eller redaktørkoden. Redaktøren kan alt en admin kan. (T, b, rolle) => svar
const ADMIN_LES = {
  admin: (T, b, rolle) => adminData(T, rolle),
  tilbakeSvar: T => ({ ok: true, svar: T.tilbake }),
  dataGet: (T, b) => hentData(T, b.key),
  spillOversikt: T => ({ ok: true, spillere: T.spill.map(({ id, ...p }) => p) })
};
const ADMIN_SKRIV = {
  update: (T, b) => oppdater(T, b.id, b.felt, b.verdi),
  deltaker: (T, b) => endreDeltaker(T, b.id, b.data || {}),
  delete: (T, b) => slett(T, b.id),
  settings: (T, b, rolle) => {
    // En side som ble åpnet før VERSJON 11, får ikke programmet og Telegram-lenken lenger, og ville lagret dem som tomme
    if (!(b.v >= 11) && b.ev && ('agenda' in b.ev || 'info' in b.ev)) feil('Siden er oppdatert. Last den på nytt før du lagrer.');
    return lagreInnstillinger(T, b.ev || {}, rolle);
  },
  lanSave: (T, b, rolle) => lagreLan(T, b.lan || {}, rolle),
  lanDelete: (T, b, rolle) => slettLan(T, b.id, rolle),
  lanStart: (T, b) => startLan(T, b.id),
  avslutt: (T, b) => avsluttLan(T, b.vinnere),
  skjermNy: T => ({ ok: true, skjermKode: T.egenskaper.skjerm = hex(16) }),
  turRett,
  adminRegister: (T, b) => registrer(T, b.data || {}, true),
  backup: T => ({ ok: true, navn: (T.nyKopi = lagKopi(T)).navn }),
  dataSet: (T, b, rolle) => {
    if (b.key === 'tekster' || b.key === 'praktisk') krevRedaktor(rolle);
    return skrivData(T, b.key, b.verdi, b.rev);
  },
  spill: lagreSpill,
  koder: (T, b) => byttKoder(T, b.admin, b.redaktor),
  slettPrivat,
  flyttInn: (T, b) => flyttInn(T, b.alt || {})
};
// Bruker databasen utenom T, eller Telegram. (lager, b, rolle) => svar
const ADMIN_ANNET = {
  varsel: (lager, b, rolle) => { if (b.gjor === 'bot') krevRedaktor(rolle); return endreVarsel(lager, b); },
  besokTall: async lager => ({ ok: true, idag: idag(), dager: Object.fromEntries(Object.entries((await lager.lan.doc('besok').get()).data() || {}).map(([d, x]) => [d, [x.b || 0, x.s || 0]])) }),
  kopier: lesKopier,
  kopiSlett: async (lager, b) => { await (await finnKopi(lager, b.id)).ref.delete(); return lesKopier(lager); },
  kopiFil: async (lager, b) => {
    const k = await finnKopi(lager, b.id), arkiv = (await lager.arkiv.get()).docs.map(d => d.data()).sort((x, y) => (x.arkivert < y.arkivert ? -1 : 1));
    return { ok: true, navn: 'AFK LAN kopi ' + oslo(k.get('tid')).replace(':', '.') + '.xlsx', fil: Buffer.from(excel(pakkUtKopi(k.get('innhold')), arkiv)).toString('base64') };
  },
  /** Legger en kopi tilbake. Det som er der nå, blir til en ny kopi først. */
  kopiTilbake: async (lager, b) => {
    const kopi = pakkUtKopi((await finnKopi(lager, b.id)).get('innhold'));
    return lager.endre(T => { T.nyKopi = lagKopi(T); leggTilbake(T, kopi); return { ok: true }; });
  }
};
const BARE_REDAKTOR = ['koder', 'kopier', 'kopiSlett', 'kopiFil', 'kopiTilbake', 'flyttInn', 'slettPrivat', 'besokTall', 'spillOversikt'];

async function lesKopier(lager) {
  const s = await lager.kopier.orderBy('tid', 'desc').select('navn', 'tid').get();
  return { ok: true, kopier: s.docs.map(d => ({ id: d.id, navn: d.get('navn'), tid: d.get('tid') })) };
}

async function finnKopi(lager, id) {
  const d = /^[A-Za-z0-9]{10,40}$/.test(String(id || '')) && await lager.kopier.doc(String(id)).get();
  return d && d.exists ? d : feil('Fant ikke kopien.');
}

/** Anonym besøksteller: bare antall per dag, ingenting om hvem. */
async function tellBesok(lager, ny) {
  const { FieldValue } = require('firebase-admin/firestore');
  // Så ingen kan bruke opp gratisgrensen for lagringer ved å kalle denne i ett sett
  if (tell('besok', 0) < 2000) { tell('besok'); await lager.lan.doc('besok').set({ [idag()]: { b: FieldValue.increment(ny ? 1 : 0), s: FieldValue.increment(1) } }, { merge: true }); }
  return { ok: true };
}

const har = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

/** b: { a, ... } fra nettsiden. Svarer med det nettsiden skal ha, også når noe er feil ({ feil }). */
async function behandle(lager, b) {
  try {
    const a = b && b.a;
    if (a === 'besok') return await tellBesok(lager, b.ny === true);
    if (har(LES, a)) {
      const T = await lager.les(a === 'public' || a === 'skjerm' ? 5000 : 0);
      if (a === 'alt' && b.kode) await innlogget(lager, T, b);
      return LES[a](T, b);
    }
    if (har(SKRIV, a)) {
      const svar = await lager.endre(T => SKRIV[a](T, b));
      if (TELLES[a]) tell(TELLES[a]);
      if (a !== 'sagtBetalt') return svar;
      const nr = svar.nye.length ? tell('varsler') : 0;
      if (nr && nr <= MAKS_VARSLER) {
        try { await sendVarsel(lager, varselTekst(svar.nye, svar.antall) + (nr === MAKS_VARSLER ? '\n\n⚠️ Det kommer mange akkurat nå, så det blir en liten pause i varslene. Alle står på adminsiden.' : '')); } catch (e) { console.error('Varselet ble ikke sendt.'); }
      }
      return { ok: true };
    }
    const rolle = await innlogget(lager, await lager.les(), b);
    if (BARE_REDAKTOR.includes(a)) krevRedaktor(rolle);
    if (har(ADMIN_LES, a)) return ADMIN_LES[a](await lager.les(), b, rolle);
    if (har(ADMIN_SKRIV, a)) return await lager.endre(T => ADMIN_SKRIV[a](T, b, rolle));
    if (har(ADMIN_ANNET, a)) return await ADMIN_ANNET[a](lager, b, rolle);
    return { feil: 'Ukjent handling' };
  } catch (e) {
    if (e instanceof Feil) return { feil: e.message };
    console.error('Feil i', String(b && b.a).slice(0, 20), e); // innholdet i kallet logges aldri
    return { feil: 'Noe gikk galt på serveren. Prøv igjen.' };
  }
}

async function innlogget(lager, T, b) {
  const { rolle, nyEnhet } = sjekkKode(T, b.kode, b.enhet);
  if (nyEnhet) await lager.endre(T => huskEnhet(T, nyEnhet));
  return rolle;
}

/** Én gang i døgnet: en kopi hvis noe er endret, og sletting av det som er gammelt. Kopiene har telefonnumre, foresatte og allergier, så de slettes for godt etter 30 dager. */
async function dagligJobb(lager) {
  const ref = lager.lan.doc('jobb'), jobb = (await ref.get()).data() || {};
  if (jobb.dag === idag()) return;
  const n = (await lager.lan.doc('versjon').get()).get('n') || 0;
  if (n && n !== jobb.n) await lager.endre(T => { T.nyKopi = lagKopi(T); });
  const gamle = await lager.kopier.where('tid', '<', Date.now() - KOPI_DAGER * 864e5).select().get();
  for (const d of gamle.docs) await d.ref.delete();
  const besok = lager.lan.doc('besok'), dager = Object.keys((await besok.get()).data() || {}).sort().slice(0, -120);
  if (dager.length) {
    const { FieldPath, FieldValue } = require('firebase-admin/firestore');
    await besok.update(...dager.flatMap(d => [new FieldPath(d), FieldValue.delete()]));
  }
  await ref.set({ dag: idag(), n });
}

module.exports = { behandle, dagligJobb, klargjor, DATA_NOKLER, VERSJON, tellere };
