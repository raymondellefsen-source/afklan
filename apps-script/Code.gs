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
const ARK_TILBAKE = 'Tilbakemeldinger';
const KOLONNER = ['ID', 'Registrert', 'Navn', 'Alder', 'Mobil', 'Utstyr', 'Foresatt',
  'Foresatt mobil', 'Info', 'Betalt', 'Vask godkjent', 'Kommentar', 'Møtt', 'Sier betalt'];
const TZ = 'Europe/Oslo';
// Nettsiden sier fra i admin når denne er lavere enn den trenger (SERVER i docs/app.js). Øk begge når nettsiden trenger ny kode her.
const VERSJON = 13;

function doGet(e) {
  const a = (e && e.parameter && e.parameter.a) || 'public';
  try {
    if (a === 'public') return svar(filtrer(offentligMedLager()));
    if (a === 'skjerm') {
      const riktig = String(e.parameter.k || '') === skjermKode();
      return svar(Object.assign(filtrer(offentligMedLager(), riktig), riktig ? {} : { sperret: true }));
    }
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
    if (b.a === 'besok') { ryddKopier(); return svar(tellBesok(b.ny === true)); }
    if (b.a === 'finnMeg') return svar(finnMeg(b.navn, b.tlf));
    if (b.a === 'alt') return svar(medTilgang(b));
    if (b.a === 'barn') return svar(seBarn(b.navn, b.tlf));
    if (b.a === 'sagtBetalt') return svar(sagtBetalt(b));
    if (b.a === 'meg') return svar(minSide(b.id));
    if (b.a === 'stem') return svar(stem(b));
    if (b.a === 'turMeld') return svar(turMeld(b));
    if (b.a === 'tilbake') return svar(lagreTilbake(b));
    // Resten krever admin-koden eller redaktørkoden. Redaktøren kan alt en admin kan.
    const rolle = sjekkKode(b.kode, b.enhet);
    if (BARE_REDAKTOR.includes(b.a)) krevRedaktor(rolle);
    switch (b.a) {
      case 'admin': ryddKopier(); return svar(adminData(rolle));
      case 'update': return svar(oppdater(b.id, b.felt, b.verdi));
      case 'deltaker': return svar(endreDeltaker(b.id, b.data || {}));
      case 'delete': return svar(slett(b.id));
      case 'settings':
        // En side som ble åpnet før VERSJON 11, får ikke programmet og Telegram-lenken lenger, og ville lagret dem som tomme
        if (!(b.v >= 11) && b.ev && ('agenda' in b.ev || 'info' in b.ev)) throw new Error('Siden er oppdatert. Last den på nytt før du lagrer.');
        return svar(lagreInnstillinger(b.ev || {}, rolle));
      case 'lanSave': return svar(lagreLan(b.lan || {}, rolle));
      case 'lanDelete': return svar(slettLan(b.id, rolle));
      case 'lanStart': return svar(startLan(b.id));
      case 'avslutt': return svar(avsluttLan(b.vinnere));
      case 'varsel':
        if (b.gjor === 'bot') krevRedaktor(rolle);
        return svar(endreVarsel(b));
      case 'skjermNy': return svar({ ok: true, skjermKode: skjermKode(true) });
      case 'turRett': return svar(turRett(b));
      case 'tilbakeSvar': return svar({ ok: true, svar: lesTilbake() });
      case 'adminRegister': return svar(registrer(b.data || {}, true));
      case 'backup': return svar({ ok: true, navn: sikkerhetskopi().navn });
      case 'dataGet': return svar(hentData(b.key));
      case 'dataSet':
        if (b.key === 'tekster' || b.key === 'praktisk') krevRedaktor(rolle);
        return svar(skrivData(b.key, b.verdi, b.rev));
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
  } finally {
    if (b && !ENDRER_IKKE.includes(b.a)) tomLager();
  }
}

// Alt annet kan endre det alle ser, så da hentes det på nytt
const ENDRER_IKKE = ['skjermNy', 'alt', 'finnMeg', 'barn', 'meg', 'sagtBetalt', 'varsel', 'tilbake', 'tilbakeSvar', 'besok', 'admin', 'dataGet', 'spill', 'spillOversikt', 'kopier', 'kopiSlett', 'backup', 'besokTall'];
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

/**
 * Kjører fn mens ingen andre skriver i regnearket. Uten låsen kan en rad bli slettet mellom at den er funnet og skrevet til.
 * Kan brukes inni seg selv: bare den ytterste slipper låsen.
 */
let lasDybde = 0;
function medLas(fn, vent) {
  if (lasDybde) return fn();
  const lock = LockService.getScriptLock();
  lock.waitLock(vent || 15000);
  lasDybde++;
  try {
    return fn();
  } finally {
    try { SpreadsheetApp.flush(); } finally { lasDybde--; lock.releaseLock(); }
  }
}

/** ID-er begynner med en bokstav. Ellers kan regnearket gjøre f.eks. «12345e67» om til et tall. */
function nyId() {
  return 'i' + Utilities.getUuid().slice(0, 8);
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
  return medLas(() => {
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
  });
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
    mott: r[12] === true || /^(ja|true)$/i.test(String(r[12])),
    // Når deltakeren selv trykket «Jeg har betalt». Tomt hvis ikke. Det bekrefter ingenting, det gjør bare «Betalt»
    sagt: r[13] instanceof Date ? Utilities.formatDate(r[13], TZ, 'yyyy-MM-dd HH:mm') : tilTekst(r[13])
  }));
}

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

const LAGER = 'offentlig11';

/** Hele svaret, også det bare påmeldte skal se. Send det aldri ut uten filtrer() eller medTilgang(). Mellomlagres i 30 sekunder, så siden er rask når mange åpner den samtidig. Endringer fra nettsiden tømmer lageret. */
function offentligMedLager() {
  const cache = CacheService.getScriptCache(), t = cache.get(LAGER);
  if (t) return Object.assign(JSON.parse(t), { naa: Date.now() });
  const ut = offentlig();
  try { cache.put(LAGER, JSON.stringify(ut), 30); } catch (e) { /* for stort til å mellomlagres */ }
  return ut;
}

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
function medTilgang(b) {
  const alt = offentligMedLager(), full = Object.assign({}, alt, { inne: true });
  if (b.kode) { sjekkKode(b.kode, b.enhet); return full; }
  const ider = (Array.isArray(b.ider) ? b.ider : []).slice(0, 10).map(String);
  if (ider.length && lesDeltakere().some(p => ider.includes(p.id) && erPameldt(p, alt.ev))) return full;
  if (b.navn && b.tlf) {
    try { if (erPameldt(finnMedNavn('ftlf', b.navn, b.tlf, 'Mangler'), alt.ev)) return full; } catch (e) { /* ikke funnet, eller for mange forsøk */ }
  }
  const ut = filtrer(alt);
  // Etter at LANet er avsluttet, er deltakerlista tom. De som var med, får fortsatt koden til tilbakemeldingen
  if (alt.tilbake && ider.length) {
    const t = tilbakeLan(lesInnstillinger()), r = t && (lesEgenskap('tilbake') || {})[t.id];
    if (r && (r.ider || []).some(id => ider.includes(id))) ut.tilbake = alt.tilbake;
  }
  return ut;
}

function tomLager() {
  try { CacheService.getScriptCache().remove(LAGER); } catch (e) { /* går ut av seg selv etter 30 sekunder */ }
}

function offentlig() {
  sikreRedaktorkode();
  const liste = lesDeltakere();
  const ev = offentligeInnstillinger();
  // Bare de påmeldte vises og telles. De som venter på betaling, holder av plassen når det er en grense (fullt)
  const inne = liste.filter(p => erPameldt(p, ev));
  const planer = lesData('planer') || {};
  return {
    versjon: VERSJON,
    ev: ev,
    status: status(ev, liste.length),
    idag: idag(),
    lan: lesLan().filter(l => !planer[l.id] || !planer[l.id].skjult),
    tekster: lesData('tekster') || {},
    turneringer: (lesData('turneringer') || []).filter(t => t && t.publisert),
    premier: offentligePremier(liste),
    ...merOffentlig(inne),
    praktisk: praktisk(lesData('praktisk')),
    naa: Date.now(),
    antall: inne.length,
    fullt: !!ev.maks && liste.length >= ev.maks,
    deltakere: inne.map(p => ({ navn: kortNavn(p.navn) }))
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

/** 8 siffer, eller + og landkode. Samme regel som tlfOk() i docs/app.js. */
function tlfOk(v) {
  const t = String(v == null ? '' : v).replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^(\+47)?\d{8}$/.test(t) || /^\+(?!47)\d{8,15}$/.test(t);
}

// Grenser mot spam. Høye nok til at et helt LAN kan melde seg på med en gang det åpner.
const MAKS_PER_TI_MIN = 40, MAKS_PER_NUMMER = 6, MAKS_UTEN_GRENSE = 200;

/** Stopper masseutfylling av skjemaet. Kalles med låsen på. */
function sjekkSpam(ev, liste, tlf) {
  if (!ev.maks && liste.length >= MAKS_UTEN_GRENSE) throw new Error('Påmeldingen tar ikke imot flere nå. Ta kontakt med de ansvarlige for LANet.');
  if (liste.filter(p => tlfNokkel(p.tlf) === tlfNokkel(tlf)).length >= MAKS_PER_NUMMER) throw new Error('Mange er allerede påmeldt med dette nummeret. Ta kontakt med de ansvarlige for LANet.');
  const cache = CacheService.getScriptCache(), k = 'pameldt' + Math.floor(Date.now() / 6e5), n = Number(cache.get(k) || 0);
  if (n >= MAKS_PER_TI_MIN) throw new Error('Det er veldig mange som melder seg på akkurat nå. Prøv igjen om ti minutter.');
  cache.put(k, String(n + 1), 700);
}

/** Kolonnene «Møtt» og «Sier betalt» kom til senere enn de andre, så overskriften legges inn første gang de trengs. */
function ekstraKolonne(s, navn) {
  const nr = KOLONNER.indexOf(navn) + 1;
  if (s.getMaxColumns() < nr) s.insertColumnsAfter(s.getMaxColumns(), nr - s.getMaxColumns());
  const topp = s.getRange(1, nr);
  if (!topp.getValue()) topp.setValue(navn);
  return nr;
}

function registrer(d, admin) {
  // Honningkrukke mot spam-roboter. Et menneske som har fått feltet fylt ut av nettleseren, må få vite at det ikke gikk.
  if (d.nettside) throw new Error('Påmeldingen ble stoppet av spamfilteret. Last siden på nytt og prøv igjen.');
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
  if (!admin && (!tlfOk(d.tlf) || (u18 && !tlfOk(d.ftlf)))) throw new Error('Mobilnummeret må ha 8 siffer. Utenlandske numre må begynne med + og landkoden.');
  if (!admin && (!d.camp || !d.regler || !d.vask)) throw new Error('Du må krysse av for alle tre punktene.');

  return medLas(() => {
    const liste = lesDeltakere();
    if (!admin && ev.maks && liste.length >= ev.maks) throw new Error('LANet er dessverre fullt.');
    const finnes = liste.some(p => p.navn.toLowerCase() === navn.toLowerCase() && tlfNokkel(p.tlf) === tlfNokkel(tlf));
    if (finnes) throw new Error('Dette navnet er allerede meldt på.');
    if (!admin) sjekkSpam(ev, liste, tlf);
    const id = nyId();
    const s = ark(ARK_DELTAKERE);
    s.appendRow([id, new Date(), navn, alder, tlf, rens(d.utstyr, 30), fnavn, ftlf,
      rens(d.info, 500), !!(admin && d.betalt), false, '', false]);
    s.getRange(s.getLastRow(), 10, 1, 2).insertCheckboxes();
    s.getRange(s.getLastRow(), ekstraKolonne(s, 'Møtt')).insertCheckboxes();
    return { ok: true, id: id, navn: navn };
  }, 15000);
}

/* ---------- Admin ---------- */

/**
 * Det finnes to koder i fanen «Innstillinger»: admin_kode (LAN-Masters) og redaktor_kode (bare redaktøren).
 * Svarer med rollen koden gir, eller stopper.
 * Feil forsøk telles. Enheter som har vært logget inn før, har sin egen teller, så ingen kan stenge LAN-Masters ute ved å gjette.
 */
function sjekkKode(kode, enhet) {
  sikreRedaktorkode();
  const cache = CacheService.getScriptCache(), ev = lesInnstillinger(), k = String(kode || '');
  const id = /^[a-z0-9]{16,40}$/.test(String(enhet || '')) ? String(enhet) : '';
  const kjent = !!id && lesEnheter().includes(id);
  const teller = kjent ? 'feil-' + id : 'feilkoder', maks = kjent ? 20 : 60;
  const rolle = !k ? '' : k === ev._redaktor && k !== ev._kode ? 'redaktor' : k === ev._kode ? 'admin' : '';
  // En tilfeldig redaktørkode er for lang til å gjettes og virker alltid. En selvvalgt kode kan være lett å gjette, så den må være minst 20 tegn.
  const sterk = rolle === 'redaktor' && (/^r[0-9a-f]{11}$/.test(k) || k.length >= 20);
  if (!sterk && Number(cache.get(teller) || 0) >= maks) throw new Error('For mange feil forsøk. Prøv igjen om 10 minutter.');
  if (rolle) {
    if (id && !kjent) huskEnhet(id);
    return rolle;
  }
  medLas(() => cache.put(teller, String(Number(cache.get(teller) || 0) + 1), 600));
  throw new Error('Feil kode.');
}

/** Tilfeldige ID-er fra nettleserne som har logget inn. Ingenting om hvem de tilhører. */
function lesEnheter() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('enheter') || '[]'); } catch (e) { return []; }
}

function huskEnhet(id) {
  medLas(() => PropertiesService.getScriptProperties().setProperty('enheter', JSON.stringify(lesEnheter().filter(x => x !== id).concat(id).slice(-60))));
}

/** Lager en tilfeldig redaktørkode første gang. Den står bare i regnearket. */
function sikreRedaktorkode() {
  if (lesInnstillinger()._redaktor) return;
  return medLas(() => {
    if (lesInnstillinger()._redaktor) return;
    const s = ark(ARK_INNSTILLINGER);
    settInnstilling(s, s.getDataRange().getValues(), 'redaktor_kode', 'r' + Utilities.getUuid().replace(/-/g, '').slice(0, 11),
      'Koden til redaktøren. Gir tilgang til alt. Ikke del den.');
  }, 15000);
}

/** Bytter én eller begge kodene. Tomt felt = behold den som er. */
function byttKoder(admin, redaktor) {
  return medLas(() => {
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
  PropertiesService.getScriptProperties().deleteProperty('enheter'); // de som bare kan den gamle koden, er ikke lenger kjent
  return { ok: true };
  });
}

/** Koden i lenken til storskjermen. Lages første gang den trengs, og byttes med «Lag ny lenke» og når LANet avsluttes. */
function skjermKode(ny) {
  return !ny && lesEgenskap('skjerm') || medLas(() => {
    const naa = lesEgenskap('skjerm');
    if (naa && !ny) return naa;
    const kode = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    skrivEgenskap('skjerm', kode);
    return kode;
  });
}

function adminData(rolle) {
  const liste = lesDeltakere();
  const ev = adminInnstillinger();
  const ut = { ok: true, versjon: VERSJON, rolle: rolle, ev: ev, status: status(ev, liste.length), idag: idag(), lan: lanMedPlan(), deltakere: liste,
    praktisk: praktisk(lesData('praktisk')), praktiskStd: PRAKTISK, varsel: varselStatus(), skjermKode: skjermKode() };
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
  return medLas(() => {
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
      id = nyId();
      lagrePlan(id, plan); // planen først, så et skjult LAN aldri vises på forsiden
      s.appendRow(lanRad(l, id));
    }
    return { ok: true, lan: lanMedPlan() };
  });
}

/** Et LAN som har vært, kan bare redaktøren slette. */
function slettLan(id, rolle) {
  return medLas(() => {
    const f = lesLan().find(x => x.id === String(id));
    if (!f) throw new Error('Fant ikke LANet.');
    if (f.status === 'tidligere') krevRedaktor(rolle);
    lanArk().deleteRow(f.rad);
    lagrePlan(f.id, null);
    const hall = lesData('hall') || {};
    if (hall[f.id]) { delete hall[f.id]; skrivData('hall', hall); }
    flyttTilbake(f.id, null);
    return { ok: true, lan: lanMedPlan() };
  });
}

/** Gjør et kommende LAN til «Neste LAN», med alt som er lagt inn i planen. */
function startLan(id) {
  return medLas(() => {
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
          liste.push({ id: nyId(), navn: (m ? m[2] : x).slice(0, 60), kilde: 'hjul', vinner: '', vist: true });
        }
      });
      skrivData('premier', Object.assign({ trekning: null, melding: '' }, pr, { liste: liste }));
    }
    lanArk().deleteRow(f.rad);
    lagrePlan(f.id, null);
    return { ok: true };
  }, 20000);
}

/* ---------- Bordoppsett og turneringer (JSON i fanen «Data») ---------- */

const DATA_NOKLER = ['bordoppsett', 'turneringer', 'premier', 'sjekkliste', 'budsjett', 'erfaringer', 'planer', 'tekster', 'meldinger',
  'avstemning', 'stemmer', 'turpam', 'turSvar', 'hall', 'romliste', 'ansvar', 'ansvarMal', 'praktisk'];

function dataArk() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(ARK_DATA);
  if (!s) { s = ss.insertSheet(ARK_DATA); s.appendRow(['Nøkkel', 'JSON (ikke rediger for hånd)', 'Oppdatert']); s.setFrozenRows(1); }
  return s;
}

function lesRad(key) {
  if (!DATA_NOKLER.includes(key)) throw new Error('Ukjent nøkkel');
  const r = dataArk().getDataRange().getValues().find(x => x[0] === key);
  return r && r[1] ? String(r[1]) : '';
}

function lesData(key) {
  const t = lesRad(key);
  if (!t) return null;
  try { return pakkUt(key, JSON.parse(t)); } catch (e) { return null; }
}

/** Fingeravtrykk av det som er lagret, så skrivData() ser om noen andre har lagret i mellomtiden. */
function revAv(tekst) {
  let h = 5381;
  for (let i = 0; i < tekst.length; i++) h = (h * 33 ^ tekst.charCodeAt(i)) >>> 0;
  return tekst.length + '-' + h;
}

function hentData(key) {
  const t = lesRad(key);
  let verdi = null;
  try { verdi = t ? pakkUt(key, JSON.parse(t)) : null; } catch (e) { /* ødelagt JSON leses som tomt */ }
  return { ok: true, verdi: verdi, rev: revAv(t) };
}

/** Sendes «rev» med og den ikke stemmer, lagres ingenting. Da svarer den med det som ligger der, så nettsiden kan slå sammen endringene. */
function skrivData(key, verdi, rev) {
  if (!DATA_NOKLER.includes(key)) throw new Error('Ukjent nøkkel');
  if (key === 'premier' && verdi && verdi.trekning && verdi.trekning.ny) { verdi.trekning.tid = Date.now(); delete verdi.trekning.ny; }
  const json = JSON.stringify(verdi == null ? null : verdi);
  if (json.length > 45000) throw new Error('For mye data til å lagre (maks ca. 45 000 tegn).');
  return medLas(() => {
    if (rev != null) {
      const naa = hentData(key);
      if (naa.rev !== rev) return { ok: true, konflikt: true, verdi: naa.verdi, rev: naa.rev };
    }
    const s = dataArk();
    const i = s.getDataRange().getValues().findIndex(x => x[0] === key);
    if (i >= 0) s.getRange(i + 1, 2, 1, 2).setValues([[json, new Date()]]);
    else s.appendRow([key, json, new Date()]);
    return { ok: true, rev: revAv(json) };
  });
}

/** Premier og storskjerm: bare vinnere som er vist, og siste trekning med korte navn. */
function offentligePremier(deltakere) {
  const p = lesData('premier') || {};
  // Vinnere fra turneringer kan være lag, og «Team Rocket» skal ikke bli «Team R.». Er det en påmeldt, forkortes navnet uansett.
  const fulle = new Set(deltakere.map(d => d.navn));
  const vinner = x => String(x.kilde || '').startsWith('t:') && !fulle.has(String(x.vinner)) ? String(x.vinner) : kortNavn(String(x.vinner));
  const liste = (p.liste || []).filter(x => x && x.vist && x.vinner).map(x => ({ navn: x.navn, vinner: vinner(x) }));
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

const KOPI_DAGER = 30;

/**
 * Kopiene har telefonnumre, foresatte og allergier. Derfor legges de i papirkurven etter 30 dager, og Drive sletter dem for godt 30 dager senere.
 * Gjelder bare kopier nettsiden har laget. Kjøres høyst én gang om dagen, når noen åpner siden.
 */
function ryddKopier() {
  try {
    const p = PropertiesService.getScriptProperties();
    if (p.getProperty('ryddet') === idag()) return;
    p.setProperty('ryddet', idag());
    const grense = Date.now() - KOPI_DAGER * 864e5, start = SpreadsheetApp.getActive().getName() + ' – ';
    lesKopier().filter(k => k.tid < grense && k.navn.startsWith(start) && /\d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/.test(k.navn))
      .forEach(k => DriveApp.getFileById(k.id).setTrashed(true));
  } catch (e) { console.error(e); } // skal aldri stoppe siden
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
  medLas(() => {
    const s = ark(ARK_DELTAKERE);
    lesDeltakere().forEach(p => {
      s.getRange(p.rad, 7, 1, 3).setValues([['', '', '']]);
      s.getRange(p.rad, 12).setValue('');
    });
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
  let alle;
  medLas(() => {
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
  }, 10000);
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
 * «vinnere» er det admin har godkjent for Hall of fame: [{ hva, hvem }].
 */
function avsluttLan(vinnere) {
  return medLas(() => {
    const ev = lesInnstillinger();
    const liste = lesDeltakere();
    // Et nytt forsøk etter en avslutning som gikk bra, skal ikke legge LANet inn en gang til
    if (!ev.fra && !liste.length) throw new Error('Det er ikke noe LAN å avslutte. Det kan være avsluttet allerede.');
    sikkerhetskopi();
    const lanId = nyId();
    lagreErfaring(lanId, ev, liste);
    lanArk().appendRow(lanRad({ status: 'tidligere', navn: ev.navn, fra: ev.fra, til: ev.til, sted: ev.sted,
      deltakere: liste.filter(p => erPameldt(p, ev) || p.mott).length }, lanId));
    lagreHall(lanId, vinnere, liste);
    flyttTilbake('naa', lanId);
    // Koden følger LANet, så lenken som er delt, virker fortsatt. ID-ene gir de som var med, koden når deltakerlista er tømt
    skrivEgenskap('tilbake', { [lanId]: { kode: tilbakeKode('naa'), ider: liste.filter(p => erPameldt(p, ev) || p.mott).map(p => p.id) } });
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
    tomMer();
    skjermKode(true);
    MOTTAKERE.filter(k => k !== 'gruppe').forEach(fjernMottaker); // neste LAN kan ha andre ansvarlige. Gruppa blir stående
    const sjekk = lesData('sjekkliste');
    if (Array.isArray(sjekk)) skrivData('sjekkliste', sjekk.map(x => ({ t: x.t, ok: false })));
    return { ok: true, arkivert: liste.length };
  }, 20000);
}

/** Husker hvordan LANet var, til fanen Erfaringer. Aldri navn på deltakere eller vinnere. */
function lagreErfaring(id, ev, liste) {
  const alle = lesData('erfaringer') || {};
  const penger = lesData('budsjett') || {};
  alle[id] = { fakta: {
    pameldt: liste.filter(p => erPameldt(p, ev)).length, venter: liste.filter(p => !erPameldt(p, ev)).length, mott: liste.filter(p => p.mott).length, betalt: liste.filter(p => p.betalt).length,
    u18: liste.filter(p => p.alder === 'Under 18').length, pris: ev.pris, frist: ev.frist,
    mat: Number(penger.mat) || 0, premieutgift: Number(penger.premier) || 0, annet: Number(penger.annet) || 0,
    agenda: ev.agenda, pakkeliste: ev.pakkeliste, ansvarlige: ev.ansvarlige,
    premier: ((lesData('premier') || {}).liste || []).map(p => p.navn),
    turneringer: (lesData('turneringer') || []).map(t => t.navn),
    sjekkliste: (lesData('sjekkliste') || []).map(x => (x.ok ? '✓ ' : '○ ') + x.t),
    ansvar: (lesData('ansvar') || []).filter(x => x.hvem).map(x => x.navn + ': ' + x.hvem)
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
  const kol = { betalt: 10, vask: 11, kommentar: 12, mott: 13, sagt: 14 }[felt];
  if (!kol) throw new Error('Ukjent felt');
  // «Sier betalt» settes bare av deltakeren selv. Admin kan ta det bort når betalingen ikke finnes i Vipps
  if (felt === 'sagt' && verdi) throw new Error('Ukjent verdi');
  const v = felt === 'kommentar' ? rens(verdi, 300) : felt === 'sagt' ? '' : !!verdi;
  medLas(() => {
    const s = ark(ARK_DELTAKERE);
    if (felt === 'mott') ekstraKolonne(s, 'Møtt');
    if (felt === 'sagt') ekstraKolonne(s, 'Sier betalt');
    s.getRange(finnRad(id), kol).setValue(v);
  });
  return { ok: true };
}

/** Retter opplysningene om en påmeldt. */
function endreDeltaker(id, d) {
  const alder = tilAlder(d.alder), u18 = alder === 'Under 18';
  const navn = rens(d.navn, 80), tlf = rensTlf(d.tlf);
  if (!navn || !tlf || !alder) throw new Error('Fyll ut navn, mobilnummer og alder.');
  medLas(() => {
    const s = ark(ARK_DELTAKERE), rad = finnRad(id);
    s.getRange(rad, 3, 1, 7).setValues([[navn, alder, tlf, rens(d.utstyr, 30), u18 ? rens(d.fnavn, 80) : '', u18 ? rensTlf(d.ftlf) : '', rens(d.info, 500)]]);
    s.getRange(rad, 12).setValue(rens(d.kommentar, 300));
  });
  return { ok: true };
}

function slett(id) {
  medLas(() => {
    ark(ARK_DELTAKERE).deleteRow(finnRad(id));
  }, 15000);
  return { ok: true };
}

/* ---------- Min side: stemmer, turneringspåmelding og eget rom ----------
   Ingen innlogging. Påmeldings-ID-en er nøkkelen, og den ligger bare i nettleseren til den som meldte seg på.
   Det admin setter opp (avstemning, turpam, romliste) og det deltakerne svarer (stemmer, turSvar) ligger hver for seg,
   så en admin som lagrer, aldri skriver over et svar. */

/** Hele fanen «Data» i ett oppslag. */
function lesAlt() {
  const ut = {};
  dataArk().getDataRange().getValues().slice(1).forEach(r => { try { ut[r[0]] = pakkUt(r[0], JSON.parse(r[1])); } catch (e) { /* ødelagt JSON leses som tomt */ } });
  return ut;
}

function merOffentlig(liste) {
  const d = lesAlt(), navn = {};
  liste.forEach(p => { navn[p.id] = kortNavn(p.navn); });
  const av = d.avstemning || {}, st = Object.keys(d.stemmer || {}).filter(id => navn[id]).map(id => d.stemmer[id]);
  const antall = (felt, id) => st.filter(x => (x[felt] || []).includes(id)).length;
  const t = tilbakeLan(lesInnstillinger());
  return {
    avstemning: av.apen ? { spill: (av.spill || []).map(x => ({ id: x.id, navn: x.navn, s: antall('s', x.id), t: antall('t', x.id) })) } : null,
    turpam: (d.turpam || []).map(t => {
      const s = turLevende((d.turSvar || {})[t.id], navn);
      return { id: t.id, navn: t.navn, str: Number(t.str) || 1, apen: !!t.apen,
        lag: s.lag.map(l => ({ id: l.id, navn: l.navn, m: l.m.map(id => navn[id]) })), leter: s.leter.map(id => navn[id]) };
    }),
    hall: d.hall || {},
    romVis: !!(d.romliste && d.romliste.vis),
    tilbake: t ? { navn: t.navn, kode: tilbakeKode(t.id) } : null
  };
}

/** Svarene uten dem som er fjernet fra deltakerlista. Tomme lag forsvinner. */
function turLevende(s, finnes) {
  return {
    lag: ((s && s.lag) || []).map(l => ({ id: l.id, navn: l.navn, m: l.m.filter(id => finnes[id]) })).filter(l => l.m.length),
    leter: ((s && s.leter) || []).filter(id => finnes[id])
  };
}

/** Teller forsøk i ti minutter, og stopper når det blir for mange. Med «bareSjekk» telles ikke forsøket. */
function brems(nokkel, maks, melding, bareSjekk) {
  const cache = CacheService.getScriptCache(), k = nokkel + Math.floor(Date.now() / 6e5), n = Number(cache.get(k) || 0);
  if (n >= maks) throw new Error(melding || 'For mange forsøk. Prøv igjen om ti minutter.');
  if (!bareSjekk) cache.put(k, String(n + 1), 700);
}

/**
 * Finner en påmelding med navn og mobilnummer. «felt» er tlf (deltakeren) eller ftlf (foresatte).
 * Nummeret må stemme helt. I fornavnet godtas små skrivefeil (navnAvstand).
 * Feil forsøk telles likt for begge. Bremsen sjekkes før oppslaget, ellers ville riktig svar sluppet gjennom etter mange gjett.
 */
function finnMedNavn(felt, navn, tlf, mangler) {
  const n = String(navn || '').trim(), t = tlfNokkel(tlf || '');
  if (!n || t.length < 8) throw new Error(mangler);
  const tell = bareSjekk => { brems('finnalle', 150, '', bareSjekk); brems('finn' + t.slice(0, 20), 10, '', bareSjekk); };
  tell(true);
  const like = lesDeltakere().filter(p => tlfNokkel(p[felt]) === t).map(p => ({ p: p, d: navnAvstand(n, p.navn) }))
    .filter(x => x.d < 9).sort((a, b) => a.d - b.d);
  // To søsken som ligner like mye på det som er skrevet: heller ingen enn feil barn. Er fornavnet helt likt, vises den første
  const p = like.length && !(like[1] && like[1].d === like[0].d && like[0].d > 0.5) ? like[0].p : null;
  if (!p) {
    medLas(() => tell(false));
    throw new Error('Fant ingen påmelding med det navnet og nummeret.');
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
function finnMeg(navn, tlf) {
  return minSide(finnMedNavn('tlf', navn, tlf, 'Skriv navnet og mobilnummeret du meldte deg på med.').id);
}

/**
 * «Se ditt barn» på foreldresiden: barnets fornavn og mobilnummeret til den foresatte i påmeldingen.
 * Bare til å se på. ID-en sendes aldri med, for med den kunne man stemt og meldt på turneringer for barnet.
 */
function seBarn(navn, tlf) {
  const p = finnMedNavn('ftlf', navn, tlf, 'Skriv fornavnet til barnet og ditt eget mobilnummer.');
  const ut = { ok: true, navn: kortNavn(p.navn), pameldt: erPameldt(p, lesInnstillinger()) };
  if (!ut.pameldt) { ut.sagt = !!p.sagt; return ut; }
  const d = lesAlt();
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

function finnDeltaker(id) {
  const liste = lesDeltakere(), p = /^i[0-9a-f]{8}$/.test(String(id || '')) && liste.find(x => x.id === id);
  if (!p) { medLas(() => brems('ukjentid', 200)); throw new Error('Fant ikke påmeldingen din. Finn den igjen med navn og mobilnummer.'); }
  return { p: p, liste: liste };
}

/** Det bare denne deltakeren får se: egne svar. Eget rom kommer først når deltakeren er påmeldt. */
function minSide(id) {
  const p = finnDeltaker(id).p, d = lesAlt(), st = (d.stemmer || {})[p.id] || {}, tur = {};
  (d.turpam || []).forEach(t => {
    const s = (d.turSvar || {})[t.id]; if (!s) return;
    const l = s.lag.find(x => x.m.includes(p.id));
    if (l) tur[t.id] = l.id; else if (s.leter.includes(p.id)) tur[t.id] = 'leter';
  });
  const ut = { ok: true, id: p.id, navn: kortNavn(p.navn), pameldt: erPameldt(p, lesInnstillinger()), sagt: !!p.sagt, s: st.s || [], t: st.t || [], f: st.f || '', tur: tur };
  if (ut.pameldt) Object.assign(ut, egneRom(d, p.id));
  return ut;
}

function krevPameldt(p) {
  if (!erPameldt(p, lesInnstillinger())) throw new Error('Du kan være med på dette når betalingen er bekreftet.');
}

/**
 * Stemmene lagres kort, så det er plass til alle i én celle: spill = ID-ene til spillene, og hvert spill er ett tegn i stemmen.
 * Stemmer på spill som er fjernet, faller bort. Det eldre formatet leses som før.
 */
function pakkStemmer(alle, gyldig) {
  const kort = l => (l || []).map(id => gyldig.indexOf(id)).filter(i => i >= 0).map(i => String.fromCharCode(256 + i)).join(''), hvem = {};
  Object.keys(alle).forEach(id => { hvem[id] = [kort(alle[id].s), kort(alle[id].t), alle[id].f || '']; });
  return { kort: 1, spill: gyldig, hvem: hvem };
}

function pakkUt(key, v) {
  if (key !== 'stemmer' || !v || v.kort !== 1) return v;
  const lang = t => t.split('').map(c => v.spill[c.charCodeAt(0) - 256]), ut = {};
  Object.keys(v.hvem).forEach(id => { const x = v.hvem[id]; ut[id] = { s: lang(x[0]), t: lang(x[1]), f: x[2] }; });
  return ut;
}

function stem(b) {
  return medLas(() => {
    const p = finnDeltaker(b.id).p, av = lesData('avstemning') || {};
    if (!av.apen) throw new Error('Avstemningen er stengt.');
    krevPameldt(p);
    const gyldig = (av.spill || []).map(x => x.id), velg = l => gyldig.filter(id => Array.isArray(l) && l.includes(id));
    const alle = lesData('stemmer') || {};
    alle[p.id] = { s: velg(b.s), t: velg(b.t), f: String(b.f || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60) };
    skrivData('stemmer', pakkStemmer(alle, gyldig));
    return minSide(p.id);
  });
}

/** gjor: «alene», «leter», «nytt» (lagnavn i navn), «bli» (lag) eller «av». Man er bare med én gang i hver turnering. */
function turMeld(b) {
  return medLas(() => {
    const { p, liste } = finnDeltaker(b.id), t = (lesData('turpam') || []).find(x => x.id === b.tur);
    if (!t) throw new Error('Fant ikke turneringen.');
    if (!t.apen) throw new Error('Påmeldingen til turneringen er stengt. Ta kontakt med de ansvarlige for LANet.');
    if (b.gjor !== 'av') krevPameldt(p);
    const finnes = {}; liste.forEach(x => { finnes[x.id] = true; });
    const alle = lesData('turSvar') || {}, s = turLevende(alle[t.id], finnes), str = Number(t.str) || 1;
    s.lag.forEach(l => { l.m = l.m.filter(id => id !== p.id); });
    s.leter = s.leter.filter(id => id !== p.id);
    if (b.gjor === 'alene' && str === 1 || b.gjor === 'leter' && str > 1) s.leter.push(p.id);
    else if (b.gjor === 'bli') {
      const l = s.lag.find(x => x.id === b.lag);
      if (!l || !l.m.length) throw new Error('Laget finnes ikke lenger.');
      if (l.m.length >= str) throw new Error('Laget er fullt.');
      l.m.push(p.id);
    } else if (b.gjor === 'nytt' && str > 1) {
      const navn = String(b.navn || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30);
      if (!navn) throw new Error('Skriv navnet på laget.');
      if (s.lag.some(l => l.m.length && l.navn.toLowerCase() === navn.toLowerCase())) throw new Error('Det finnes allerede et lag med det navnet.');
      s.lag.push({ id: nyId(), navn: navn, m: [p.id] });
    } else if (b.gjor !== 'av') throw new Error('Ukjent valg.');
    s.lag = s.lag.filter(l => l.m.length);
    alle[t.id] = s;
    skrivData('turSvar', alle);
    return minSide(p.id);
  });
}

/** For admin: fjern et lag (de som var på det, står igjen uten lag), eller fordel dem uten lag. */
function turRett(b) {
  return medLas(() => {
    const t = (lesData('turpam') || []).find(x => x.id === b.tur);
    if (!t) throw new Error('Fant ikke turneringen. Prøv igjen om litt.');
    const liste = lesDeltakere(), navn = {}; liste.forEach(x => { navn[x.id] = kortNavn(x.navn); });
    const alle = lesData('turSvar') || {}, s = turLevende(alle[t.id], navn), str = Number(t.str) || 1;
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
    } else throw new Error('Ukjent valg.');
    alle[t.id] = s;
    skrivData('turSvar', alle);
    return { ok: true };
  });
}

/* ---------- «Jeg har betalt» og varsel på Telegram ----------
   Vipps-kassa kan ikke si fra til siden. Derfor er det deltakeren eller den foresatte som sier fra, og en admin som bekrefter med «Betalt».
   Nøkkelen til boten og hvem som får varsel, ligger i skriptegenskapene: ikke i regnearket, ikke i sikkerhetskopiene, og de sendes aldri til nettsiden. */

const MAKS_VARSLER = 10; // på ti minutter, så falske påmeldinger ikke kan fylle Telegram. Alle telles likevel på adminsiden
const ADMIN_LENKE = 'https://afklan.no/admin';

/** «ider» fra nettleseren til den påmeldte, eller navn og foresattes nummer som i «Se ditt barn». Bare det første trykket for hver deltaker gir varsel. */
function sagtBetalt(b) {
  let nye = [], antall = 0, nr = 0;
  medLas(() => {
    const ev = lesInnstillinger(), liste = lesDeltakere();
    const ider = b.navn ? [finnMedNavn('ftlf', b.navn, b.tlf, 'Skriv fornavnet til barnet og ditt eget mobilnummer.').id]
      : (Array.isArray(b.ider) ? b.ider : []).slice(0, 10).map(String);
    const valgte = liste.filter(p => ider.includes(p.id));
    if (!valgte.length) finnDeltaker(''); // teller forsøket og svarer med en feil
    nye = valgte.filter(p => !erPameldt(p, ev) && !p.sagt);
    if (nye.length) {
      const s = ark(ARK_DELTAKERE), kol = ekstraKolonne(s, 'Sier betalt'), naa = new Date();
      nye.forEach(p => { s.getRange(p.rad, kol).setValue(naa); });
      const cache = CacheService.getScriptCache(), k = 'varsler' + Math.floor(Date.now() / 6e5);
      nr = Number(cache.get(k) || 0) + 1;
      cache.put(k, String(nr), 700);
    }
    antall = liste.filter(p => !erPameldt(p, ev) && (p.sagt || nye.includes(p))).length;
  });
  // Etter at låsen er sluppet, så et tregt Telegram aldri holder igjen påmeldinger
  if (nye.length && nr <= MAKS_VARSLER) {
    try { sendVarsel(varselTekst(nye.map(p => p.navn), antall) + (nr === MAKS_VARSLER ? '\n\n⚠️ Det kommer mange akkurat nå, så det blir en liten pause i varslene. Alle står på adminsiden.' : '')); } catch (e) { console.error('Varselet ble ikke sendt.'); }
  }
  return { ok: true };
}

/** Bare fornavn og forbokstav. Tegn som kan bli til en lenke i Telegram, tas bort. */
function varselTekst(navn, antall) {
  const n = navn.map(x => kortNavn(String(x).replace(/[^\p{L}\p{M}\p{N} '-]/gu, ' ').trim()).slice(0, 40) || 'En deltaker');
  return '💸 ' + (n.length > 1 ? n.slice(0, -1).join(', ') + ' og ' : '') + n[n.length - 1] + ' har trykket «Jeg har betalt».\n\n' +
    'Sjekk at pengene er kommet i Vipps, og kryss av «Betalt» under Deltakere:\n' + ADMIN_LENKE +
    (antall > 1 ? '\n\n' + antall + ' venter på at dere bekrefter.' : '');
}

function lesEgenskap(k) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(k) || 'null'); } catch (e) { return null; }
}

function skrivEgenskap(k, v) {
  const p = PropertiesService.getScriptProperties();
  if (v == null) p.deleteProperty(k); else p.setProperty(k, JSON.stringify(v));
}

/** Kaller Telegram. Feilmeldingen fra Google kan ha nøkkelen i seg, så den sendes aldri videre og logges ikke. */
function telegram(metode, data, nokkel) {
  const t = nokkel || (lesEgenskap('tgBot') || {}).nokkel;
  if (!t) throw new Error('Boten er ikke lagt inn ennå.');
  let j;
  try {
    j = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + t + '/' + metode,
      { method: 'post', contentType: 'application/json', payload: JSON.stringify(data || {}), muteHttpExceptions: true }).getContentText());
  } catch (e) {
    throw new Error(/script\.external_request|UrlFetchApp\.fetch/.test(String(e && e.message))
      ? 'Google har ikke fått lov til å kontakte Telegram. Kjør «godkjennTelegram» i Apps Script.' : 'Fikk ikke kontakt med Telegram. Prøv igjen om litt.');
  }
  return j;
}

/** Kjøres én gang i Apps Script før den nye versjonen distribueres, så Google spør om lov til å kontakte Telegram. Sender ingenting. */
function godkjennTelegram() {
  UrlFetchApp.fetch('https://api.telegram.org', { muteHttpExceptions: true });
}

// Hovedansvarlig, ansvarlig for påmelding, kontaktpersonen for LANet og gruppa LAN-Masters
const MOTTAKERE = ['hoved', 'pamelding', 'kontakt', 'gruppe'];

/** Sender til alle som er slått på. Har samme person flere roller, kommer det bare én melding. Svarer med hvor mange som fikk den, og husker hvem den ikke kom fram til. */
function sendVarsel(tekst) {
  if (!lesEgenskap('tgBot')) return 0;
  const m = lesEgenskap('tgMottakere') || {}, ut = {};
  MOTTAKERE.filter(k => m[k] && m[k].pa).forEach(k => {
    const lik = Object.keys(ut).find(x => ut[x].fra === m[k].id);
    if (lik) { ut[k] = Object.assign({}, ut[lik], { kopi: true }); return; }
    const send = chat => { try { return telegram('sendMessage', { chat_id: chat, text: tekst, link_preview_options: { is_disabled: true } }); } catch (e) { return { ok: false }; } };
    let id = m[k].id, j = send(id);
    // En gruppe får ny ID når Telegram gjør den om til en supergruppe
    const ny = !j.ok && j.parameters && j.parameters.migrate_to_chat_id;
    if (ny) { id = ny; j = send(id); }
    ut[k] = { fra: m[k].id, id: id, feil: !j.ok };
  });
  const endret = Object.keys(ut).filter(k => ut[k].id !== m[k].id || ut[k].feil !== !!m[k].feil);
  if (endret.length) medLas(() => {
    const naa = lesEgenskap('tgMottakere') || {};
    endret.forEach(k => { if (naa[k] && naa[k].id === ut[k].fra) { naa[k].id = ut[k].id; naa[k].feil = ut[k].feil; } });
    skrivEgenskap('tgMottakere', naa);
  });
  return Object.keys(ut).filter(k => !ut[k].feil && !ut[k].kopi).length;
}

/** Det admin får se. Aldri nøkkelen eller ID-ene. */
function varselStatus() {
  const bot = lesEgenskap('tgBot'), m = lesEgenskap('tgMottakere') || {};
  const vis = x => x ? { navn: x.navn, pa: !!x.pa, feil: !!x.feil } : null;
  const ut = { bot: bot ? bot.navn : '' };
  MOTTAKERE.forEach(k => { ut[k] = vis(m[k]); });
  return ut;
}

function fjernMottaker(hvem) {
  medLas(() => {
    const m = lesEgenskap('tgMottakere') || {};
    delete m[hvem];
    skrivEgenskap('tgMottakere', m);
    skrivEgenskap('tgKode-' + hvem, null);
  });
}

/**
 * gjor: «bot» (nokkel, tom = fjern boten. Bare redaktøren), «kobling» (lager lenken), «sjekk» (er lenken brukt?), «slaa» (pa), «fjern» eller «prove».
 * «hvem» er en av MOTTAKERE. Alle svar har den nye statusen.
 */
function endreVarsel(b) {
  const hvem = String(b.hvem || ''), ut = {};
  if (['kobling', 'sjekk', 'slaa', 'fjern'].includes(b.gjor) && !MOTTAKERE.includes(hvem)) throw new Error('Ukjent mottaker.');
  if (b.gjor === 'bot') {
    const t = String(b.nokkel || '').trim();
    let bot = null;
    if (t) {
      if (!/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(t)) throw new Error('Det ser ikke ut som nøkkelen fra BotFather. Den har tall, et kolon og mange bokstaver.');
      const j = telegram('getMe', {}, t);
      if (!j.ok) throw new Error('Telegram kjenner ikke denne nøkkelen. Kopier den på nytt fra BotFather.');
      telegram('deleteWebhook', {}, t); // ellers virker ikke getUpdates
      bot = { nokkel: t, navn: j.result.username };
    }
    medLas(() => {
      const for_ = lesEgenskap('tgBot');
      skrivEgenskap('tgBot', bot);
      // En annen bot kan ikke skrive til dem som bare har startet den gamle
      if (!bot || !for_ || for_.navn !== bot.navn) MOTTAKERE.forEach(fjernMottaker);
    });
  } else if (b.gjor === 'kobling') {
    const bot = lesEgenskap('tgBot');
    if (!bot) throw new Error('Boten er ikke lagt inn ennå.');
    const kode = Utilities.getUuid().replace(/-/g, '');
    medLas(() => skrivEgenskap('tgKode-' + hvem, { kode: kode, tid: Date.now() }));
    ut.lenke = 'https://t.me/' + bot.navn + (hvem === 'gruppe' ? '?startgroup=' : '?start=') + kode;
  } else if (b.gjor === 'sjekk') {
    const k = lesEgenskap('tgKode-' + hvem);
    if (!k || Date.now() - k.tid > 864e5) throw new Error('Lenken er for gammel. Lag en ny.'); // Telegram husker meldingene til boten i ett døgn
    const j = telegram('getUpdates', { offset: -100, limit: 100, timeout: 0, allowed_updates: ['message'] });
    if (!j.ok) throw new Error('Telegram svarte ikke som det skulle. Prøv igjen om litt.');
    const treff = (j.result || []).map(u => u.message).filter(x => x && x.chat && (x.chat.type === 'private') === (hvem !== 'gruppe') && x.chat.type !== 'channel'
      && /^\/start(@\w+)?\s/.test(x.text || '') && x.text.trim().split(/\s+/)[1] === k.kode).pop();
    if (treff) {
      const c = treff.chat, navn = String(c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Uten navn').slice(0, 60);
      medLas(() => {
        const m = lesEgenskap('tgMottakere') || {};
        m[hvem] = { id: c.id, navn: navn, pa: true };
        skrivEgenskap('tgMottakere', m);
        skrivEgenskap('tgKode-' + hvem, null);
      });
      try { telegram('sendMessage', { chat_id: c.id, text: '✅ Klart! Her kommer det en melding når noen på AFK LAN trykker «Jeg har betalt».' }); } catch (e) { /* mottakeren er lagret uansett */ }
    }
    ut.funnet = !!treff;
  } else if (b.gjor === 'slaa') {
    medLas(() => {
      const m = lesEgenskap('tgMottakere') || {};
      if (!m[hvem]) throw new Error('Ikke koblet til ennå.');
      m[hvem].pa = !!b.pa;
      skrivEgenskap('tgMottakere', m);
    });
  } else if (b.gjor === 'fjern') fjernMottaker(hvem);
  else if (b.gjor === 'prove') ut.sendt = sendVarsel('👋 Dette er en prøve fra AFK LAN. Varslene virker.');
  else throw new Error('Ukjent valg.');
  return Object.assign(ut, { ok: true, varsel: varselStatus() });
}

/* ---------- Hall of fame ---------- */

/** Vinnerne vises for alle også etter LANet, så påmeldte står alltid med fornavn og forbokstav. */
function lagreHall(lanId, vinnere, liste) {
  const fulle = liste.map(p => p.navn), v = (Array.isArray(vinnere) ? vinnere : []).slice(0, 40)
    .map(x => ({ hva: String(x.hva || '').trim().slice(0, 60), hvem: String(x.hvem || '').trim().slice(0, 80) }))
    .filter(x => x.hvem).map(x => ({ hva: x.hva, hvem: fulle.includes(x.hvem) ? kortNavn(x.hvem) : x.hvem }));
  if (!v.length) return;
  const hall = lesData('hall') || {};
  hall[lanId] = v;
  skrivData('hall', hall);
}

/** Tømmer det som hører til LANet som er over. Rommene og spillene beholdes, og ansvarsområdene kan hentes fram igjen. */
function tomMer() {
  const av = lesData('avstemning'), r = lesData('romliste'), a = lesData('ansvar');
  if (av) skrivData('avstemning', Object.assign(av, { apen: false }));
  skrivData('stemmer', null);
  skrivData('turpam', []);
  skrivData('turSvar', null);
  if (r) {
    const ren = x => ({ rom: ((x && x.rom) || []).map(y => ({ id: y.id, navn: y.navn, ansv: '' })), hvem: {} });
    skrivData('romliste', { vis: false, ekstra: [], sov: ren(r.sov), vask: ren(r.vask) });
  }
  if (Array.isArray(a)) {
    const uten = l => (l || []).map(x => ({ id: x.id, t: x.t, ok: false }));
    skrivData('ansvarMal', a.map(x => ({ id: x.id, navn: x.navn, hvem: '', opp: uten(x.opp), vite: uten(x.vite) })));
    skrivData('ansvar', null);
  }
}

/* ---------- Anonym tilbakemelding: én rad per svar, uten navn og tidspunkt ---------- */

const TILBAKE_DAGER = 21, TILBAKE_KOL = ['LAN', 'LAN-ID', 'Karakter (1–5)', 'Hva var bra?', 'Hva kan bli bedre?'];

/** LANet det kan svares om: fra siste dag og tre uker fram. «naa» er LANet som ikke er avsluttet ennå. */
function tilbakeLan(ev) {
  const d = new Date(idag() + 'T12:00:00Z').getTime();
  const apen = (fra, til) => { const s = new Date((til || fra) + 'T12:00:00Z').getTime(); return !!fra && d >= s && d <= s + TILBAKE_DAGER * 864e5; };
  if (apen(ev.fra, ev.til)) return { id: 'naa', navn: ev.navn };
  const l = lesLan().filter(x => x.status === 'tidligere' && apen(x.fra, x.til)).sort((a, b) => (a.fra < b.fra ? 1 : -1))[0];
  return l ? { id: l.id, navn: l.navn } : null;
}

/**
 * Koden som trengs for å svare, så bare de som var med, kan gjøre det. Den er lik for alle, og svaret har aldri med hvem som sendte det.
 * Ligger i skriptegenskapene: { LAN-ID: { kode, ider } }.
 */
function tilbakeKode(lanId) {
  const finn = () => ((lesEgenskap('tilbake') || {})[lanId] || {}).kode;
  return finn() || medLas(() => {
    if (finn()) return finn();
    const alle = lesEgenskap('tilbake') || {}, kode = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    alle[lanId] = { kode: kode, ider: [] };
    skrivEgenskap('tilbake', alle);
    return kode;
  });
}

function lagreTilbake(b) {
  if (b.nettside) throw new Error('Svaret ble stoppet av spamfilteret. Last siden på nytt og prøv igjen.');
  const k = Math.round(Number(b.karakter));
  if (!(k >= 1 && k <= 5)) throw new Error('Velg en karakter fra 1 til 5.');
  return medLas(() => {
    const l = tilbakeLan(lesInnstillinger());
    if (!l) throw new Error('Det er ikke mulig å svare akkurat nå.');
    if (String(b.kode || '') !== tilbakeKode(l.id)) throw new Error('Bare de som var med, kan svare. Bruk lenken i meldingen fra de ansvarlige for LANet.');
    if (lesTilbake().filter(x => x.lan === l.id).length >= 200) throw new Error('Vi har fått nok svar. Takk likevel!');
    brems('tilbake', 60, 'Mange svarer akkurat nå. Prøv igjen om ti minutter.');
    const ss = SpreadsheetApp.getActive();
    let s = ss.getSheetByName(ARK_TILBAKE);
    if (!s) { s = ss.insertSheet(ARK_TILBAKE); s.appendRow(TILBAKE_KOL); s.setFrozenRows(1); }
    s.appendRow([rens(l.navn, 80), l.id, k, rens(b.bra, 500), rens(b.bedre, 500)]);
    return { ok: true };
  });
}

function lesTilbake() {
  const s = SpreadsheetApp.getActive().getSheetByName(ARK_TILBAKE);
  if (!s) return [];
  return s.getDataRange().getValues().slice(1).filter(r => r[1]).map(r => ({ navn: tilTekst(r[0]), lan: String(r[1]), karakter: Number(r[2]) || 0, bra: tilTekst(r[3]), bedre: tilTekst(r[4]) }));
}

/** Gir svarene ny LAN-ID når LANet avsluttes. Uten ny ID slettes de. */
function flyttTilbake(fra, til) {
  const s = SpreadsheetApp.getActive().getSheetByName(ARK_TILBAKE);
  if (!s) return;
  const rader = s.getDataRange().getValues();
  for (let i = rader.length - 1; i > 0; i--) if (String(rader[i][1]) === String(fra)) { if (til) s.getRange(i + 1, 2).setValue(til); else s.deleteRow(i + 1); }
}
