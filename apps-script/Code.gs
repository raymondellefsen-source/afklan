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
const KOLONNER = ['ID', 'Registrert', 'Navn', 'Alder', 'Mobil', 'Utstyr', 'Foresatt',
  'Foresatt mobil', 'Info', 'Betalt', 'Vask godkjent', 'Kommentar'];
const TZ = 'Europe/Oslo';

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
    maks: Number(ev.maks) || 0,
    pris: Number(ev.pris) || 0,
    dep: Number(ev.dep) || 0,
    vipps: ev.vipps || '',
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
  const tillatt = ['navn', 'sted', 'fra', 'til', 'frist', 'maks', 'pris', 'dep', 'vipps', 'open'];
  tillatt.forEach(k => {
    if (!(k in ny)) return;
    let v = ny[k];
    if (k === 'open') v = v ? 'JA' : 'NEI';
    else if (['maks', 'pris', 'dep'].includes(k)) v = Number(v) || 0;
    else v = String(v).slice(0, 300);
    if (['fra', 'til', 'frist'].includes(k)) v = "'" + v; // hold datoer som tekst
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
    alder: Number(r[3]) || '',
    tlf: tilTekst(r[4]),
    utstyr: tilTekst(r[5]),
    fnavn: tilTekst(r[6]),
    ftlf: tilTekst(r[7]),
    info: tilTekst(r[8]),
    betalt: r[9] === true || /^(ja|true)$/i.test(String(r[9])),
    vask: r[10] === true || /^(ja|true)$/i.test(String(r[10])),
    kommentar: tilTekst(r[11])
  }));
}

function kortNavn(navn) {
  const d = navn.split(/\s+/).filter(Boolean);
  if (d.length < 2) return d[0] || '';
  return d[0] + ' ' + d[d.length - 1][0] + '.';
}

function offentlig() {
  const liste = lesDeltakere();
  return {
    ev: offentligeInnstillinger(),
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

function registrer(d) {
  if (d.nettside) return { ok: true }; // honningkrukke mot spam-roboter
  const ev = lesInnstillinger();
  if (!ev.open) throw new Error('Påmeldingen er stengt.');
  const navn = rens(d.navn, 80), tlf = rens(d.tlf, 30), fnavn = rens(d.fnavn, 80), ftlf = rens(d.ftlf, 30);
  const alder = Number(d.alder);
  if (!navn || !tlf || !fnavn || !ftlf || !alder) throw new Error('Fyll ut navn, alder og mobilnumre.');
  if (!d.camp || !d.regler || !d.vask) throw new Error('Du må krysse av for alle tre punktene.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const liste = lesDeltakere();
    if (ev.maks && liste.length >= ev.maks) throw new Error('LANet er dessverre fullt.');
    const finnes = liste.some(p => p.navn.toLowerCase() === navn.toLowerCase() && p.tlf.replace(/\D/g, '') === tlf.replace(/\D/g, ''));
    if (finnes) throw new Error('Du er allerede påmeldt.');
    const id = Utilities.getUuid().slice(0, 8);
    const s = ark(ARK_DELTAKERE);
    s.appendRow([id, new Date(), navn, alder, tlf, rens(d.utstyr, 30), fnavn, ftlf,
      rens(d.info, 500), false, false, '']);
    s.getRange(s.getLastRow(), 10, 1, 2).insertCheckboxes();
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
  return { ok: true, ev: offentligeInnstillinger(), deltakere: lesDeltakere() };
}

function finnRad(id) {
  const p = lesDeltakere().find(x => x.id === String(id));
  if (!p) throw new Error('Fant ikke deltakeren.');
  return p.rad;
}

function oppdater(id, felt, verdi) {
  const kol = { betalt: 10, vask: 11, kommentar: 12 }[felt];
  if (!kol) throw new Error('Ukjent felt');
  const v = felt === 'kommentar' ? rens(verdi, 300) : !!verdi;
  ark(ARK_DELTAKERE).getRange(finnRad(id), kol).setValue(v);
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
