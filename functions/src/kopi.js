'use strict';
// Sikkerhetskopier i databasen, og Excel-filen redaktøren kan laste ned.
// Kodene, Telegram-nøkkelen og koden til storskjermen er aldri med.
const { gzipSync, gunzipSync } = require('node:zlib');
const { zipSync, strToU8 } = require('fflate');
const { oslo } = require('./tid');

const NAVN = 'AFK LAN – Påmeldinger (nettside) – ', KOPI_DAGER = 30, KODER = ['admin_kode', 'redaktor_kode'];

/** Det som lagres i kopier/. T er hele databasen (lager.js). */
function lagKopi(T) {
  const { egenskaper, ...resten } = structuredClone(T);
  KODER.forEach(k => { delete resten.innstillinger[k]; });
  const naa = Date.now();
  return { navn: NAVN + oslo(naa).replace(':', '.'), tid: naa, innhold: gzipSync(JSON.stringify(resten)) };
}

const pakkUt = innhold => JSON.parse(gunzipSync(innhold).toString());

/** Legger en kopi tilbake. Kodene og Telegram beholdes slik de er nå. */
function leggTilbake(T, kopi) {
  const koder = Object.fromEntries(KODER.map(k => [k, T.innstillinger[k]]).filter(x => x[1]));
  ['deltakere', 'lan', 'tilbake', 'spill', 'data'].forEach(k => { T[k] = kopi[k]; });
  T.innstillinger = { ...kopi.innstillinger, ...koder };
}

const xml = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cell = v => typeof v === 'number'
  ? `<c><v>${v}</v></c>`
  : `<c t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// sheets: [[navn, rader], ...]
function xlsx(sheets) {
  const NS = 'http://schemas.openxmlformats.org';
  const files = {
    '[Content_Types].xml': `<Types xmlns="${NS}/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>',
    '_rels/.rels': `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>` +
      sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${NS}/package/2006/relationships">` +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>'
  };
  sheets.forEach(([, rows], i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>` +
      rows.map(r => '<row>' + r.map(cell).join('') + '</row>').join('') + '</sheetData></worksheet>';
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(HEAD + v)])));
}

const ja = v => v ? 'Ja' : 'Nei';
/** De samme fanene som i Google-arket. arkiv: [{ navn, arkivert, liste }] */
function excel(k, arkiv) {
  return xlsx([
    ['Deltakere', [['ID', 'Registrert', 'Navn', 'Alder', 'Mobil', 'Utstyr', 'Foresatt', 'Foresatt mobil', 'Info', 'Betalt', 'Vask godkjent', 'Kommentar', 'Møtt', 'Sier betalt'],
      ...k.deltakere.map(p => [p.id, p.registrert, p.navn, p.alder, p.tlf, p.utstyr, p.fnavn, p.ftlf, p.info, ja(p.betalt), ja(p.vask), p.kommentar, ja(p.mott), p.sagt])]],
    ['Innstillinger', [['Nøkkel', 'Verdi'], ...Object.entries(k.innstillinger).sort()]],
    ['LAN', [['ID', 'Status', 'Navn', 'Periode', 'Fra', 'Til', 'Sted', 'Deltakere', 'Notat'],
      ...k.lan.map(l => [l.id, l.status, l.navn, l.periode, l.fra, l.til, l.sted, l.deltakere, l.notat])]],
    ['Arkiv', [['LAN', 'Navn', 'Alder', 'Betalt', 'Vask godkjent', 'Arkivert'],
      ...arkiv.flatMap(a => a.liste.map(p => [a.navn, p.navn, p.alder, ja(p.betalt), ja(p.vask), a.arkivert]))]],
    ['Tilbakemeldinger', [['LAN', 'Karakter (1–5)', 'Hva var bra?', 'Hva kan bli bedre?'], ...k.tilbake.map(x => [x.navn, x.karakter, x.bra, x.bedre])]],
    ['Data', [['Nøkkel', 'JSON'], ...Object.entries(k.data).map(([n, j]) => [n, j.slice(0, 32000)])]] // Excel tar 32 767 tegn i en celle
  ]);
}

module.exports = { lagKopi, pakkUt, leggTilbake, excel, KOPI_DAGER };
