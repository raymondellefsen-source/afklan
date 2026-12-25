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
const KOLONNER = ['ID', 'Registrert', 'Navn', 'Alder', 'Mobil', 'Utstyr', 'Foresatt',
  'Foresatt mobil', 'Info', 'Betalt', 'Vask godkjent', 'Kommentar', 'Møtt'];
const TZ = 'Europe/Oslo';
// Nettsiden sier fra i admin når denne er lavere enn den trenger (SERVER i docs/app.js). Øk begge når nettsiden trenger ny kode her.
const VERSJON = 3;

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
    switch (b.a) {
      case 'register': return svar(registrer(b.data || {}));
      case 'admin': sjekkKode(b.kode); return svar(adminData());
      case 'update': sjekkKode(b.kode); return svar(oppdater(b.id, b.felt, b.verdi));
      case 'delete': sjekkKode(b.kode); return svar(slett(b.id));
      case 'settings': sjekkKode(b.kode); return svar(lagreInnstillinger(b.ev || {}));
      case 'lanSave': sjekkKode(b.kode); return svar(lagreLan(b.lan || {}));
      case 'lanDelete': sjekkKode(b.kode); return svar(slettLan(b.id));
      case 'avslutt': sjekkKode(b.kode); return svar(avsluttLan());
      case 'adminRegister': sjekkKode(b.kode); return svar(registrer(b.data || {}, true));
      case 'backup': sjekkKode(b.kode); return svar(sikkerhetskopi());
      case 'dataGet': sjekkKode(b.kode); return svar({ ok: true, verdi: lesData(b.key) });
      case 'dataSet': sjekkKode(b.kode); return svar(skrivData(b.key, b.verdi));
      default: return svar({ feil: 'Ukjent handling' });
    }
  } catch (err) {
    return svar({ feil: String(err.message || err) });
  }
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
    open: /^(ja|true|1)$/i.test(ev.open || ''),
    _kode: ev.admin_kode || ''
  };
}

function offentligeInnstillinger() {
  const ev = lesInnstillinger();
  delete ev._kode;
  return ev;
}

function lagreInnstillinger(ny) {
  const s = ark(ARK_INNSTILLINGER);
  const rader = s.getDataRange().getValues();
  const tillatt = ['navn', 'sted', 'fra', 'til', 'frist', 'apner', 'maks', 'pris', 'dep', 'vipps', 'open', 'agenda', 'pakkeliste',
    'info', 'kontaktnavn', 'kontakttlf', 'kontaktepost', 'gruppe'];
  tillatt.forEach(k => {
    if (!(k in ny)) return;
    let v = ny[k];
    if (k === 'open') v = v ? 'JA' : 'NEI';
    else if (['maks', 'pris', 'dep'].includes(k)) v = Number(v) || 0;
    else if (k === 'agenda' || k === 'pakkeliste') v = rens(v, 3000);
    else if (k === 'info') v = rens(v, 600);
    else v = rens(v, 300);
    if (['fra', 'til', 'frist', 'apner'].includes(k)) v = v ? "'" + v : ''; // hold datoer som tekst
    const i = rader.findIndex(r => String(r[0]).trim() === k);
    if (i >= 0) s.getRange(i + 1, 2).setValue(v);
    else s.appendRow([k, v, '']);
  });
  return { ok: true, ev: offentligeInnstillinger() };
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
  if (!ev.open) return 'stengt';
  if (ev.apner && d < ev.apner) return 'snart';
  if (ev.frist && d > ev.frist) return 'stengt';
  if (ev.maks && antall >= ev.maks) return 'fullt';
  return 'apen';
}

function offentlig() {
  const liste = lesDeltakere();
  const ev = offentligeInnstillinger();
  return {
    versjon: VERSJON,
    ev: ev,
    status: status(ev, liste.length),
    idag: idag(),
    lan: lesLan(),
    turneringer: (lesData('turneringer') || []).filter(t => t && t.publisert),
    premier: offentligePremier(),
    naa: Date.now(),
    antall: liste.length,
    deltakere: liste.map(p => ({ navn: kortNavn(p.navn), betalt: p.betalt }))
  };
}

function rens(v, maks) {
  // Fjerner tegn som kan tolkes som formler i regnearket.
  let s = String(v == null ? '' : v).trim().slice(0, maks || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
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
  const navn = rens(d.navn, 80), tlf = rens(d.tlf, 30);
  const fnavn = u18 ? rens(d.fnavn, 80) : '', ftlf = u18 ? rens(d.ftlf, 30) : '';
  if (!navn || !tlf || !alder) throw new Error('Fyll ut navn, mobilnummer og alder.');
  if (u18 && (!fnavn || !ftlf)) throw new Error('Under 18 år: fyll ut navn og mobil til en foresatt.');
  if (!admin && (!d.camp || !d.regler || !d.vask)) throw new Error('Du må krysse av for alle tre punktene.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const liste = lesDeltakere();
    if (!admin && ev.maks && liste.length >= ev.maks) throw new Error('LANet er dessverre fullt.');
    const finnes = liste.some(p => p.navn.toLowerCase() === navn.toLowerCase() && p.tlf.replace(/\D/g, '') === tlf.replace(/\D/g, ''));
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

function sjekkKode(kode) {
  const cache = CacheService.getScriptCache();
  const feil = Number(cache.get('feilkoder') || 0);
  if (feil >= 20) throw new Error('For mange feil forsøk. Prøv igjen om 10 minutter.');
  const riktig = lesInnstillinger()._kode;
  if (!riktig || String(kode || '') !== riktig) {
    cache.put('feilkoder', String(feil + 1), 600);
    throw new Error('Feil kode.');
  }
}

function adminData() {
  const liste = lesDeltakere();
  const ev = offentligeInnstillinger();
  return { ok: true, versjon: VERSJON, ev: ev, status: status(ev, liste.length), idag: idag(), lan: lesLan(), deltakere: liste };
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

function lagreLan(l) {
  if (!String(l.navn || '').trim()) throw new Error('LANet må ha et navn.');
  const s = lanArk();
  if (l.id) {
    const f = lesLan().find(x => x.id === String(l.id));
    if (!f) throw new Error('Fant ikke LANet.');
    s.getRange(f.rad, 1, 1, LAN_KOL.length).setValues([lanRad(l, f.id)]);
  } else {
    s.appendRow(lanRad(l, Utilities.getUuid().slice(0, 8)));
  }
  return { ok: true, lan: lesLan() };
}

function slettLan(id) {
  const f = lesLan().find(x => x.id === String(id));
  if (!f) throw new Error('Fant ikke LANet.');
  lanArk().deleteRow(f.rad);
  return { ok: true, lan: lesLan() };
}

/* ---------- Bordoppsett og turneringer (JSON i fanen «Data») ---------- */

const DATA_NOKLER = ['bordoppsett', 'turneringer', 'premier', 'sjekkliste', 'budsjett', 'erfaringer'];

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

/** Lager en kopi av hele regnearket i mappen «Sikkerhetskopier» ved siden av arket. */
function sikkerhetskopi() {
  const ss = SpreadsheetApp.getActive();
  const fil = DriveApp.getFileById(ss.getId());
  const foreldre = fil.getParents();
  const mor = foreldre.hasNext() ? foreldre.next() : DriveApp.getRootFolder();
  const it = mor.getFoldersByName('Sikkerhetskopier');
  const mappe = it.hasNext() ? it.next() : mor.createFolder('Sikkerhetskopier');
  const navn = ss.getName() + ' – ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH.mm');
  const kopi = fil.makeCopy(navn, mappe);
  return { ok: true, navn: navn, url: kopi.getUrl() };
}

/**
 * Avslutter det aktive LANet: legger det i «Tidligere», flytter deltakerne til «Arkiv»
 * uten telefonnumre, foresatte og allergier, tømmer «Deltakere» og stenger påmeldingen.
 */
function avsluttLan() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sikkerhetskopi();
    const ev = lesInnstillinger();
    const liste = lesDeltakere();
    const lanId = Utilities.getUuid().slice(0, 8);
    lagreErfaring(lanId, ev, liste);
    lanArk().appendRow(lanRad({ status: 'tidligere', navn: ev.navn, fra: ev.fra, til: ev.til, sted: ev.sted, deltakere: liste.length }, lanId));
    const ss = SpreadsheetApp.getActive();
    let a = ss.getSheetByName(ARK_ARKIV);
    if (!a) { a = ss.insertSheet(ARK_ARKIV); a.appendRow(['LAN', 'Navn', 'Alder', 'Betalt', 'Vask godkjent', 'Arkivert']); }
    const naa = new Date();
    if (liste.length) {
      a.getRange(a.getLastRow() + 1, 1, liste.length, 6)
        .setValues(liste.map(p => [ev.navn, p.navn, p.alder, p.betalt ? 'Ja' : 'Nei', p.vask ? 'Ja' : 'Nei', naa]));
    }
    const d = ark(ARK_DELTAKERE);
    if (d.getLastRow() > 1) d.deleteRows(2, d.getLastRow() - 1);
    lagreInnstillinger({ open: false, fra: '', til: '', apner: '', frist: '', agenda: '', info: '' });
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
    agenda: ev.agenda, pakkeliste: ev.pakkeliste,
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
