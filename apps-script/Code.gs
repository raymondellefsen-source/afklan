/**
 * AFK LAN – API for nettsiden.
 * Lagrer påmeldinger i fanen "Deltakere" og leser oppsett fra fanen "Innstillinger".
 *
 * Oppsett (én gang):
 * 1. Åpne regnearket > Utvidelser > Apps Script, lim inn hele denne filen og lagre.
 * 2. Distribuer > Ny distribusjon > Type: Nettapp.
 *    Kjør som: Meg.  Hvem har tilgang: Alle.
 * 3. Kopier nettapp-URL-en (slutter på /exec) og gi den til Claude.
 *
 * Etter endringer i koden: Distribuer > Administrer distribusjoner > blyanten > Versjon: Ny versjon > Distribuer.
 * Da beholdes samme URL.
 */

const ARK_DELTAKERE = 'Deltakere';
const ARK_INNSTILLINGER = 'Innstillinger';
const ARK_LAN = 'LAN';
const ARK_ARKIV = 'Arkiv';
const ARK_DATA = 'Data';
const ARK_SPILL = 'Kabelkaos';
const KOLONNER = ['ID', 'Registrert', 'Navn', 'Alder', 'Mobil', 'Utstyr', 'Foresatt',
  'Foresatt mobil', 'Info', 'Betalt', 'Vask godkjent', 'Kommentar', 'Møtt'];
const TZ = 'Europe/Oslo';
// Nettsiden sier fra i admin når denne er lavere enn den trenger (SERVER i docs/app.js). Øk begge når nettsiden trenger ny kode her.
const VERSJON = 7;

function doGet(e) {
  const a = (e && e.parameter && e.parameter.a) || 'public';
  try {
    if (a === 'public') return svar(offentlig());
    return svar({ feil: 'Ukjent handling' });
  } catch (err) {
    return svar({ feil: String(err.message || err) });
  }
}

function doPost(e) {
  let b;
  try {
    b = JSON.parse(e.postData.contents);
  } catch (err) {
    return svar({ feil: 'Ugyldig forespørsel' });
  }
  try {
    // Uten kode
    if (b.a === 'register') return svar(registrer(b.data || {}));
    if (b.a === 'besok') return svar(tellBesok(b.ny === true));
    // Resten krever admin-koden eller redaktørkoden. Redaktøren kan alt en admin kan.
    const rolle = sjekkKode(b.kode);
    if (BARE_REDAKTOR.includes(b.a)) krevRedaktor(rolle);
    switch (b.a) {
      case 'admin': return svar(adminData(rolle));
      case 'update': return svar(oppdater(b.id, b.felt, b.verdi));
      case 'deltaker': return svar(endreDeltaker(b.id, b.data || {}));
      case 'delete': return svar(slett(b.id));
      case 'settings': return svar(lagreInnstillinger(b.ev || {}, rolle));
      case 'lanSave': return svar(lagreLan(b.lan || {}, rolle));
      case 'lanDelete': return svar(slettLan(b.id, rolle));
      case 'lanStart': return svar(startLan(b.id));
      case 'avslutt': return svar(avsluttLan());
      case 'adminRegister': return svar(registrer(b.data || {}, true));
      case 'backup': return svar({ ok: true, navn: sikkerhetskopi().navn });
      case 'dataGet': return svar({ ok: true, verdi: lesData(b.key) });
      case 'dataSet':
        if (b.key === 'tekster') krevRedaktor(rolle);
        return svar(skrivData(b.key, b.verdi));
      case 'spill': return svar(lagreSpill(b));
      // Bare redaktøren
      case 'spillOversikt': return svar({ ok: true, spillere: lesSpill().map(({ rad, id, ...p }) => p) });
      case 'koder': return svar(byttKoder(b.admin, b.redaktor));
      case 'kopier': return svar({ ok: true, kopier: lesKopier() });
      case 'kopiSlett': return svar(slettKopi(b.id));
      case 'slettPrivat': return svar(slettPrivat());
      case 'besokTall': return svar({ ok: true, idag: idag(), dager: lesBesok() });
      default: return svar({ feil: 'Ukjent handling' });
    }
  } catch (err) {
    return svar({ feil: String(err.message || err) });
  }
}

const BARE_REDAKTOR = ['koder', 'kopier', 'kopiSlett', 'slettPrivat', 'besokTall', 'spillOversikt'];
// Innstillinger bare redaktøren kan endre
const REDAKTOR_FELT = ['vipps', 'kontaktepost', 'gruppe'];

function krevRedaktor(rolle) {
  if (rolle !== 'redaktor') throw new Error('Bare redaktøren har tilgang til dette.');
}

function svar(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Innstillinger ---------- */

function ark(navn) {
  const s = SpreadsheetApp.getActive().getSheetByName(navn);
  if (!s) throw new Error('Fant ikke fanen ' + navn);
  return s;
}

function tilTekst(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim();
}

function lesInnstillinger() {
  const rader = ark(ARK_INNSTILLINGER).getDataRange().getValues();
  const ev = {};
  rader.slice(1).forEach(r => { if (r[0]) ev[String(r[0]).trim()] = tilTekst(r[1]); });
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
function adminInnstillinger() {
  const ev = lesInnstillinger();
  delete ev._kode;
  delete ev._redaktor;
  return ev;
}

function offentligeInnstillinger() {
  const ev = adminInnstillinger();
  delete ev.ansvarlige;
  return ev;
}

function lagreInnstillinger(ny, rolle) {
  if (rolle !== 'redaktor' && REDAKTOR_FELT.some(k => k in ny)) krevRedaktor(rolle);
  const s = ark(ARK_INNSTILLINGER);
  const rader = s.getDataRange().getValues();
  const tillatt = ['navn', 'sted', 'fra', 'til', 'frist', 'apner', 'maks', 'pris', 'dep', 'vipps', 'open', 'agenda', 'pakkeliste',
    'info', 'kontaktnavn', 'kontakttlf', 'kontaktepost', 'gruppe', 'ansvarlige'];
  tillatt.forEach(k => {
    if (!(k in ny)) return;
    let v = ny[k];
    if (k === 'open') v = v ? 'JA' : 'NEI';
    else if (['maks', 'pris', 'dep'].includes(k)) v = Number(v) || 0;
    else if (k === 'agenda' || k === 'pakkeliste') v = rens(v, 3000);
    else if (k === 'info') v = rens(v, 600);
    else if (k === 'kontakttlf') v = rensTlf(v);
    else v = rens(v, 300);
    if (['fra', 'til', 'frist', 'apner'].includes(k)) v = v ? "'" + v : ''; // hold datoer som tekst
    settInnstilling(s, rader, k, v);
  });
  return { ok: true, ev: adminInnstillinger() };
}

function settInnstilling(s, rader, k, v, forklaring) {
  const i = rader.findIndex(r => String(r[0]).trim() === k);
  if (i >= 0) s.getRange(i + 1, 2).setValue(v);
  else s.appendRow([k, v, forklaring || '']);
}

/* ---------- Deltakere ---------- */

function lesDeltakere() {
  const s = ark(ARK_DELTAKERE);
  const rader = s.getDataRange().getValues();
  return rader.map((r, i) => ({ r, rad: i + 1 })).slice(1).filter(x => x.r[0]).map(({ r, rad }) => ({
    rad: rad,
    id: String(r[0]),
    registrert: r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'yyyy-MM-dd HH:mm') : tilTekst(r[1]),
    navn: tilTekst(r[2]),
    alder: tilAlder(r[3]),
    tlf: tilTekst(r[4]),
    utstyr: tilTekst(r[5]),
    fnavn: tilTekst(r[6]),
    ftlf: tilTekst(r[7]),
    info: tilTekst(r[8]),
    betalt: r[9] === true || /^(ja|true)$/i.test(String(r[9])),
    vask: r[10] === true || /^(ja|true)$/i.test(String(r[10])),
    kommentar: tilTekst(r[11]),
    mott: r[12] === true || /^(ja|true)$/i.test(String(r[12]))
  }));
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

function idag() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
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

function offentlig() {
  sikreRedaktorkode();
  const liste = lesDeltakere();
  const ev = offentligeInnstillinger();
  const planer = lesData('planer') || {};
  return {
    versjon: VERSJON,
    ev: ev,
    status: status(ev, liste.length),
    idag: idag(),
    lan: lesLan().filter(l => !planer[l.id] || !planer[l.id].skjult),
    tekster: lesData('tekster') || {},
    turneringer: (lesData('turneringer') || []).filter(t => t && t.publisert),
    premier: offentligePremier(),
    naa: Date.now(),
    antall: liste.length,
    deltakere: liste.map(p => ({ navn: kortNavn(p.navn) }))
  };
}

function rens(v, maks) {
  // Fjerner tegn som kan tolkes som formler i regnearket.
  let s = String(v == null ? '' : v).trim().slice(0, maks || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

/** Telefonnumre lagres som tekst, ellers gjør regnearket 0046… om til et tall uten nullene. */
function rensTlf(v) {
  const s = rens(v, 30);
  return s && s[0] !== "'" ? "'" + s : s;
}

/** Samme nummer med og uten landkode: +47 900 00 000, 0047 90000000 og 90000000 er like. */
function tlfNokkel(v) {
  const t = String(v).replace(/\D/g, '').replace(/^00/, '');
  return t.length === 10 && t.startsWith('47') ? t.slice(2) : t;
}

/** Kolonnen «Møtt» kom til senere enn de andre, så overskriften legges inn første gang den trengs. */
function mottKolonne(s) {
  const nr = KOLONNER.length;
  if (s.getMaxColumns() < nr) s.insertColumnsAfter(s.getMaxColumns(), nr - s.getMaxColumns());
  const topp = s.getRange(1, nr);
  if (!topp.getValue()) topp.setValue('Møtt');
  return nr;
}

function registrer(d, admin) {
  if (d.nettside) return { ok: true }; // honningkrukke mot spam-roboter
  const ev = lesInnstillinger();
  const st = status(ev, lesDeltakere().length);
  if (!admin && st === 'snart') throw new Error('Påmeldingen har ikke åpnet ennå.');
  if (!admin && st === 'stengt') throw new Error('Påmeldingen er stengt.');
  const alder = tilAlder(d.alder);
  const u18 = alder === 'Under 18';
  const navn = rens(d.navn, 80), tlf = rensTlf(d.tlf);
  const fnavn = u18 ? rens(d.fnavn, 80) : '', ftlf = u18 ? rensTlf(d.ftlf) : '';
  if (!navn || !tlf || !alder) throw new Error('Fyll ut navn, mobilnummer og alder.');
  if (u18 && (!fnavn || !ftlf)) throw new Error('Under 18 år: fyll ut navn og mobil til en foresatt.');
  if (!admin && (!d.camp || !d.regler || !d.vask)) throw new Error('Du må krysse av for alle tre punktene.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const liste = lesDeltakere();
    if (!admin && ev.maks && liste.length >= ev.maks) throw new Error('LANet er dessverre fullt.');
    const finnes = liste.some(p => p.navn.toLowerCase() === navn.toLowerCase() && tlfNokkel(p.tlf) === tlfNokkel(tlf));
    if (finnes) throw new Error('Du er allerede påmeldt.');
    const id = Utilities.getUuid().slice(0, 8);
    const s = ark(ARK_DELTAKERE);
    s.appendRow([id, new Date(), navn, alder, tlf, rens(d.utstyr, 30), fnavn, ftlf,
      rens(d.info, 500), !!(admin && d.betalt), false, '', false]);
    s.getRange(s.getLastRow(), 10, 1, 2).insertCheckboxes();
    s.getRange(s.getLastRow(), mottKolonne(s)).insertCheckboxes();
    return { ok: true, id: id, navn: navn };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Admin ---------- */

/**
 * Det finnes to koder i fanen «Innstillinger»: admin_kode (LAN-Masters) og redaktor_kode (bare redaktøren).
 * Svarer med rollen koden gir, eller stopper.
 */
function sjekkKode(kode) {
  const cache = CacheService.getScriptCache();
  const feil = Number(cache.get('feilkoder') || 0);
  sikreRedaktorkode();
  const ev = lesInnstillinger();
  const k = String(kode || '');
  // En lang redaktørkode virker alltid, så ingen kan stenge redaktøren ute ved å gjette. Den er for lang til å gjettes.
  if (k && k === ev._redaktor && k !== ev._kode && k.length >= 12) return 'redaktor';
  if (feil >= 60) throw new Error('For mange feil forsøk. Prøv igjen om 10 minutter.');
  if (k && k === ev._redaktor && k !== ev._kode) return 'redaktor';
  if (k && k === ev._kode) return 'admin';
  cache.put('feilkoder', String(feil + 1), 600);
  throw new Error('Feil kode.');
}

/** Lager en tilfeldig redaktørkode første gang. Den står bare i regnearket. */
function sikreRedaktorkode() {
  if (lesInnstillinger()._redaktor) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (lesInnstillinger()._redaktor) return;
    const s = ark(ARK_INNSTILLINGER);
    settInnstilling(s, s.getDataRange().getValues(), 'redaktor_kode', 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 11),
      'Koden til redaktøren. Gir tilgang til alt. Ikke del den.');
  } finally {
    lock.releaseLock();
  }
}

/** Bytter én eller begge kodene. Tomt felt = behold den som er. */
function byttKoder(admin, redaktor) {
  const ev = lesInnstillinger();
  const ny = v => String(v == null ? '' : v).trim();
  const a = ny(admin), r = ny(redaktor);
  if (!a && !r) throw new Error('Skriv inn en ny kode.');
  [a, r].filter(Boolean).forEach(k => {
    if (!/^[A-Za-z0-9ÆØÅæøå!?._-]{6,40}$/.test(k) || /^[-.]/.test(k)) throw new Error('Koden må ha 6–40 tegn, bare bokstaver, tall og ! ? . _ -');
  });
  if ((a || ev._kode) === (r || ev._redaktor)) throw new Error('Admin-koden og redaktørkoden må være forskjellige.');
  const s = ark(ARK_INNSTILLINGER);
  const rader = s.getDataRange().getValues();
  if (a) settInnstilling(s, rader, 'admin_kode', "'" + a);
  if (r) settInnstilling(s, rader, 'redaktor_kode', "'" + r);
  return { ok: true };
}

function adminData(rolle) {
  const liste = lesDeltakere();
  const ev = adminInnstillinger();
  const ut = { ok: true, versjon: VERSJON, rolle: rolle, ev: ev, status: status(ev, liste.length), idag: idag(), lan: lanMedPlan(), deltakere: liste };
  // Bare redaktøren får se admin-koden, så den kan deles med LAN-Masters fra fanen Tilgang.
  if (rolle === 'redaktor') ut.adminKode = String(lesInnstillinger()._kode);
  return ut;
}

/* ---------- Tidligere og kommende LAN ---------- */

const LAN_KOL = ['ID', 'Status', 'Navn', 'Periode', 'Fra', 'Til', 'Sted', 'Deltakere', 'Notat'];

function lanArk() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(ARK_LAN);
  if (!s) { s = ss.insertSheet(ARK_LAN); s.appendRow(LAN_KOL); s.setFrozenRows(1); }
  return s;
}

function lesLan() {
  const rader = lanArk().getDataRange().getValues();
  return rader.map((r, i) => ({ r, rad: i + 1 })).slice(1).filter(x => x.r[0]).map(({ r, rad }) => ({
    rad: rad,
    id: String(r[0]),
    status: /komm/i.test(String(r[1])) ? 'kommende' : 'tidligere',
    navn: tilTekst(r[2]),
    periode: tilTekst(r[3]),
    fra: tilTekst(r[4]),
    til: tilTekst(r[5]),
    sted: tilTekst(r[6]),
    deltakere: Number(r[7]) || '',
    notat: tilTekst(r[8])
  }));
}

function lanRad(l, id) {
  const dato = v => (v ? "'" + String(v).slice(0, 10) : '');
  return [id, l.status === 'kommende' ? 'Kommende' : 'Tidligere', rens(l.navn, 80), rens(l.periode, 40),
    dato(l.fra), dato(l.til), rens(l.sted, 80), Number(l.deltakere) || '', rens(l.notat, 300)];
}

/** For admin: kommende LAN med planen (det som ikke vises på forsiden). */
function lanMedPlan() {
  const planer = lesData('planer') || {};
  return lesLan().map(l => Object.assign(l, { plan: planer[l.id] || null }));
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

function lagrePlan(id, plan) {
  const planer = lesData('planer') || {};
  if (plan) planer[id] = rensPlan(plan);
  else if (planer[id]) delete planer[id];
  else return;
  skrivData('planer', planer);
}

function lagreLan(l, rolle) {
  if (!String(l.navn || '').trim()) throw new Error('LANet må ha et navn.');
  const s = lanArk();
  let id = l.id && String(l.id);
  const plan = l.status === 'kommende' ? l.plan : null;
  if (id) {
    const f = lesLan().find(x => x.id === id);
    if (!f) throw new Error('Fant ikke LANet.');
    // Ellers kunne en admin gjort et tidligere LAN om til kommende og slettet det
    if (f.status === 'tidligere' && l.status === 'kommende') krevRedaktor(rolle);
    lagrePlan(id, plan);
    s.getRange(f.rad, 1, 1, LAN_KOL.length).setValues([lanRad(l, id)]);
  } else {
    id = Utilities.getUuid().slice(0, 8);
    lagrePlan(id, plan); // planen først, så et skjult LAN aldri vises på forsiden
    s.appendRow(lanRad(l, id));
  }
  return { ok: true, lan: lanMedPlan() };
}

/** Et LAN som har vært, kan bare redaktøren slette. */
function slettLan(id, rolle) {
  const f = lesLan().find(x => x.id === String(id));
  if (!f) throw new Error('Fant ikke LANet.');
  if (f.status === 'tidligere') krevRedaktor(rolle);
  lanArk().deleteRow(f.rad);
  lagrePlan(f.id, null);
  return { ok: true, lan: lanMedPlan() };
}

/** Gjør et kommende LAN til «Neste LAN», med alt som er lagt inn i planen. */
function startLan(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = lanMedPlan().find(x => x.id === String(id) && x.status === 'kommende');
    if (!f) throw new Error('Fant ikke LANet.');
    if (!f.fra) throw new Error('Legg inn datoen først.');
    const ev = lesInnstillinger();
    if (lesDeltakere().length || (ev.fra && (ev.til || ev.fra) >= idag())) throw new Error('«' + ev.navn + '» ligger allerede som neste LAN. Avslutt det først.');
    const p = f.plan || {};
    const ny = { navn: f.navn, sted: f.sted, fra: f.fra, til: f.til || f.fra, apner: p.apner || '', frist: p.frist || '',
      agenda: p.agenda || '', info: p.info || '', ansvarlige: p.ansvarlige || '', open: !!p.apner };
    if (p.pris !== '' && p.pris != null) ny.pris = p.pris;
    lagreInnstillinger(ny);
    if (p.premier) {
      const pr = lesData('premier') || {};
      const liste = pr.liste || [];
      p.premier.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 60).forEach(x => {
        const m = x.match(/^(\d{1,2})\s+(.+)$/);
        for (let i = 0; i < Math.min(20, m ? Number(m[1]) || 1 : 1); i++) {
          liste.push({ id: Utilities.getUuid().slice(0, 8), navn: (m ? m[2] : x).slice(0, 60), kilde: 'hjul', vinner: '', vist: true });
        }
      });
      skrivData('premier', Object.assign({ trekning: null, melding: '' }, pr, { liste: liste }));
    }
    lanArk().deleteRow(f.rad);
    lagrePlan(f.id, null);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Bordoppsett og turneringer (JSON i fanen «Data») ---------- */

const DATA_NOKLER = ['bordoppsett', 'turneringer', 'premier', 'sjekkliste', 'budsjett', 'erfaringer', 'planer', 'tekster', 'meldinger'];

function dataArk() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(ARK_DATA);
  if (!s) { s = ss.insertSheet(ARK_DATA); s.appendRow(['Nøkkel', 'JSON (ikke rediger for hånd)', 'Oppdatert']); s.setFrozenRows(1); }
  return s;
}

function lesData(key) {
  if (!DATA_NOKLER.includes(key)) throw new Error('Ukjent nøkkel');
  const rader = dataArk().getDataRange().getValues();
  const r = rader.find(x => x[0] === key);
  if (!r || !r[1]) return null;
  try { return JSON.parse(r[1]); } catch (e) { return null; }
}

function skrivData(key, verdi) {
  if (!DATA_NOKLER.includes(key)) throw new Error('Ukjent nøkkel');
  if (key === 'premier' && verdi && verdi.trekning && verdi.trekning.ny) { verdi.trekning.tid = Date.now(); delete verdi.trekning.ny; }
  const json = JSON.stringify(verdi == null ? null : verdi);
  if (json.length > 45000) throw new Error('For mye data til å lagre (maks ca. 45 000 tegn).');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const s = dataArk();
    const rader = s.getDataRange().getValues();
    const i = rader.findIndex(x => x[0] === key);
    if (i >= 0) s.getRange(i + 1, 2, 1, 2).setValues([[json, new Date()]]);
    else s.appendRow([key, json, new Date()]);
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/** Premier og storskjerm: bare vinnere som er vist, og siste trekning med korte navn. */
function offentligePremier() {
  const p = lesData('premier') || {};
  const liste = (p.liste || []).filter(x => x && x.vist && x.vinner).map(x => ({ navn: x.navn, vinner: kortNavn(String(x.vinner)) }));
  const t = p.trekning;
  const trekning = t && t.id ? { id: t.id, premie: t.premie || '', tid: t.tid || 0, vinner: kortNavn(String(t.vinner || '')), widx: Number(t.widx) || 0,
    kandidater: (t.kandidater || []).slice(0, 80).map(n => kortNavn(String(n))) } : null;
  return { liste: liste, trekning: trekning, melding: String(p.melding || '').slice(0, 300) };
}

function kopiMappe() {
  const foreldre = DriveApp.getFileById(SpreadsheetApp.getActive().getId()).getParents();
  const mor = foreldre.hasNext() ? foreldre.next() : DriveApp.getRootFolder();
  const it = mor.getFoldersByName('Sikkerhetskopier');
  return it.hasNext() ? it.next() : mor.createFolder('Sikkerhetskopier');
}

/** Lager en kopi av hele regnearket i mappen «Sikkerhetskopier» ved siden av arket. */
function sikkerhetskopi() {
  const ss = SpreadsheetApp.getActive();
  const navn = ss.getName() + ' – ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH.mm');
  DriveApp.getFileById(ss.getId()).makeCopy(navn, kopiMappe());
  return { ok: true, navn: navn };
}

function lesKopier() {
  const filer = kopiMappe().getFiles();
  const ut = [];
  while (filer.hasNext()) {
    const f = filer.next();
    ut.push({ id: f.getId(), navn: f.getName(), url: f.getUrl(), tid: f.getDateCreated().getTime() });
  }
  return ut.sort((a, b) => b.tid - a.tid);
}

/** Legger en kopi i papirkurven i Drive. Bare filer i mappen «Sikkerhetskopier». */
function slettKopi(id) {
  if (!lesKopier().some(k => k.id === String(id))) throw new Error('Fant ikke kopien.');
  DriveApp.getFileById(String(id)).setTrashed(true);
  return { ok: true, kopier: lesKopier() };
}

/** Sletter foresatte, allergier og kommentarer når LANet er over, uten å avslutte det. */
function slettPrivat() {
  const ev = lesInnstillinger();
  if (!ev.fra || (ev.til || ev.fra) >= idag()) throw new Error('LANet er ikke over ennå.');
  const s = ark(ARK_DELTAKERE);
  lesDeltakere().forEach(p => {
    s.getRange(p.rad, 7, 1, 3).setValues([['', '', '']]);
    s.getRange(p.rad, 12).setValue('');
  });
  return { ok: true };
}

/* ---------- Kabelkaos: påskeegget for admins (docs/spill.js). Én rad per spiller i fanen «Kabelkaos» ---------- */

const SPILL_KOL = ['Spillernavn', 'Steg (av 6)', 'Fremgang', 'Kom til spillet', 'Rekord', 'På nett (av 30)', 'Sist aktiv', 'ID'];
const SPILL_STEG = ['', 'Fant første kabel', 'Fikk frem kabel 2', 'Leste lapp 2', 'Fikk frem kabel 3', 'Har alle tre lappene', 'Kom til spillet'];

function spillArk() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(ARK_SPILL);
  if (!s) { s = ss.insertSheet(ARK_SPILL); s.appendRow(SPILL_KOL); s.setFrozenRows(1); }
  return s;
}

function lesSpill() {
  const s = SpreadsheetApp.getActive().getSheetByName(ARK_SPILL);
  if (!s) return [];
  const tid = v => v instanceof Date ? v.getTime() : 0;
  return s.getDataRange().getValues().map((r, i) => ({ rad: i + 1, navn: tilTekst(r[0]), steg: Number(r[1]) || 0, kom: tid(r[3]),
    best: Number(r[4]) || 0, nett: Number(r[5]) || 0, sist: tid(r[6]), id: tilTekst(r[7]) })).slice(1).filter(p => p.id);
}

/** Lagrer hvor langt en spiller har kommet. Fremgang og rekord går aldri nedover. Bare den som har kommet til spillet, får topplisten. */
function lagreSpill(b) {
  const id = String(b.id || ''), navn = String(b.navn || '').replace(/[\u0000-\u001f]/g, ' ').replace(/^[\s']+/, '').trim().slice(0, 20);
  if (!/^s[a-z0-9]{8,24}$/.test(id) || !navn) throw new Error('Spillernavnet mangler.');
  const tall = (v, maks) => Math.max(0, Math.min(maks, Math.floor(Number(v)) || 0));
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let alle;
  try {
    const s = spillArk();
    alle = lesSpill();
    let p = alle.find(x => x.id === id);
    if (!p) {
      if (alle.length >= 200) throw new Error('Listen er full.');
      p = { id: id, rad: s.getLastRow() + 1, steg: 0, best: 0, nett: 0, kom: 0 };
      alle.push(p);
    }
    p.navn = navn;
    p.steg = Math.max(p.steg, tall(b.steg, 6));
    p.best = Math.max(p.best, tall(b.best, 5000));
    p.nett = Math.max(p.nett, tall(b.nett, 30));
    p.sist = Date.now();
    if (p.steg === 6 && !p.kom) p.kom = p.sist;
    // Apostrofen gjør at navnet alltid lagres som tekst, aldri som formel eller dato
    s.getRange(p.rad, 1, 1, SPILL_KOL.length).setValues([["'" + navn, p.steg, SPILL_STEG[p.steg], p.kom ? new Date(p.kom) : '', p.best, p.nett, new Date(p.sist), id]]);
  } finally {
    lock.releaseLock();
  }
  if (alle.find(x => x.id === id).steg < 6) return { ok: true };
  return { ok: true, toppliste: alle.filter(p => p.steg === 6 && p.best).sort((x, y) => y.best - x.best || x.kom - y.kom).map(p => ({ navn: p.navn, best: p.best, nett: p.nett, meg: p.id === id })) };
}

/* ---------- Anonym besøksteller: bare antall per dag, ingenting om hvem ---------- */

function lesBesok() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('besok') || '{}'); } catch (e) { return {}; }
}

function tellBesok(ny) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return { ok: true };
  try {
    const d = lesBesok(), i = idag(), x = d[i] || [0, 0];
    d[i] = [x[0] + (ny ? 1 : 0), x[1] + 1]; // [besøk, sidevisninger]
    Object.keys(d).sort().slice(0, -120).forEach(k => delete d[k]);
    PropertiesService.getScriptProperties().setProperty('besok', JSON.stringify(d));
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/**
 * Avslutter det aktive LANet: legger det i «Tidligere», flytter deltakerne til «Arkiv»
 * uten telefonnumre, foresatte og allergier, tømmer «Deltakere» og stenger påmeldingen.
 */
function avsluttLan() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ev = lesInnstillinger();
    const liste = lesDeltakere();
    // Et nytt forsøk etter en avslutning som gikk bra, skal ikke legge LANet inn en gang til
    if (!ev.fra && !liste.length) throw new Error('Det er ikke noe LAN å avslutte. Det kan være avsluttet allerede.');
    sikkerhetskopi();
    const lanId = Utilities.getUuid().slice(0, 8);
    lagreErfaring(lanId, ev, liste);
    lanArk().appendRow(lanRad({ status: 'tidligere', navn: ev.navn, fra: ev.fra, til: ev.til, sted: ev.sted, deltakere: liste.length }, lanId));
    const ss = SpreadsheetApp.getActive();
    let a = ss.getSheetByName(ARK_ARKIV);
    if (!a) { a = ss.insertSheet(ARK_ARKIV); a.appendRow(['LAN', 'Navn', 'Alder', 'Betalt', 'Vask godkjent', 'Arkivert']); }
    const naa = new Date();
    if (liste.length) {
      a.getRange(a.getLastRow() + 1, 1, liste.length, 6)
        // rens() på nytt: teksten er lest uten apostrofen som hindrer at et navn med = foran blir en formel
        .setValues(liste.map(p => [rens(ev.navn, 80), rens(p.navn, 80), p.alder, p.betalt ? 'Ja' : 'Nei', p.vask ? 'Ja' : 'Nei', naa]));
    }
    const d = ark(ARK_DELTAKERE);
    if (d.getLastRow() > 1) d.deleteRows(2, d.getLastRow() - 1);
    lagreInnstillinger({ open: false, fra: '', til: '', apner: '', frist: '', agenda: '', info: '',
      ansvarlige: '', kontaktnavn: '', kontakttlf: '' });
    skrivData('turneringer', []);
    skrivData('premier', null);
    skrivData('budsjett', null);
    const sjekk = lesData('sjekkliste');
    if (Array.isArray(sjekk)) skrivData('sjekkliste', sjekk.map(x => ({ t: x.t, ok: false })));
    return { ok: true, arkivert: liste.length };
  } finally {
    lock.releaseLock();
  }
}

/** Husker hvordan LANet var, til fanen Erfaringer. Aldri navn på deltakere eller vinnere. */
function lagreErfaring(id, ev, liste) {
  const alle = lesData('erfaringer') || {};
  const penger = lesData('budsjett') || {};
  alle[id] = { fakta: {
    pameldt: liste.length, mott: liste.filter(p => p.mott).length, betalt: liste.filter(p => p.betalt).length,
    u18: liste.filter(p => p.alder === 'Under 18').length, pris: ev.pris, frist: ev.frist,
    mat: Number(penger.mat) || 0, premieutgift: Number(penger.premier) || 0, annet: Number(penger.annet) || 0,
    agenda: ev.agenda, pakkeliste: ev.pakkeliste, ansvarlige: ev.ansvarlige,
    premier: ((lesData('premier') || {}).liste || []).map(p => p.navn),
    turneringer: (lesData('turneringer') || []).map(t => t.navn),
    sjekkliste: (lesData('sjekkliste') || []).map(x => (x.ok ? '✓ ' : '○ ') + x.t)
  } };
  // Fanen «Data» tar maks 45 000 tegn per nøkkel. Notatene beholdes, men detaljene fra de eldste LANene fjernes først.
  for (const gammel of Object.keys(alle)) {
    if (JSON.stringify(alle).length < 38000) break;
    if (gammel !== id) delete alle[gammel].fakta;
  }
  skrivData('erfaringer', alle);
}

function finnRad(id) {
  const p = lesDeltakere().find(x => x.id === String(id));
  if (!p) throw new Error('Fant ikke deltakeren.');
  return p.rad;
}

function oppdater(id, felt, verdi) {
  const kol = { betalt: 10, vask: 11, kommentar: 12, mott: 13 }[felt];
  if (!kol) throw new Error('Ukjent felt');
  const v = felt === 'kommentar' ? rens(verdi, 300) : !!verdi;
  const s = ark(ARK_DELTAKERE);
  if (felt === 'mott') mottKolonne(s);
  s.getRange(finnRad(id), kol).setValue(v);
  return { ok: true };
}

/** Retter opplysningene om en påmeldt. */
function endreDeltaker(id, d) {
  const alder = tilAlder(d.alder), u18 = alder === 'Under 18';
  const navn = rens(d.navn, 80), tlf = rensTlf(d.tlf);
  if (!navn || !tlf || !alder) throw new Error('Fyll ut navn, mobilnummer og alder.');
  const s = ark(ARK_DELTAKERE), rad = finnRad(id);
  s.getRange(rad, 3, 1, 7).setValues([[navn, alder, tlf, rens(d.utstyr, 30), u18 ? rens(d.fnavn, 80) : '', u18 ? rensTlf(d.ftlf) : '', rens(d.info, 500)]]);
  s.getRange(rad, 12).setValue(rens(d.kommentar, 300));
  return { ok: true };
}

function slett(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    ark(ARK_DELTAKERE).deleteRow(finnRad(id));
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}
