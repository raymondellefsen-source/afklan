'use strict';
// Kjører den gamle serveren (apps-script/Code.gs) uendret, med et regneark i minnet i stedet for Google. Brukes til å sammenligne svarene.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

// Som i regnearket: ' foran gjør verdien til tekst, og tall som er skrevet som tekst, blir til tall
const celle = v => typeof v !== 'string' ? v : v[0] === "'" ? v.slice(1) : /^\d{1,15}$/.test(v) ? Number(v) : v;

class Ark {
  constructor(rader) { this.r = rader; }
  bredde() { return Math.max(...this.r.map(x => x.length), 1); }
  getDataRange() { return { getValues: () => this.r.map(x => Array.from({ length: this.bredde() }, (_, i) => x[i] ?? '')) }; }
  getLastRow() { return this.r.length; }
  getMaxColumns() { return 26; }
  setFrozenRows() {}
  appendRow(x) { this.r.push(x.map(celle)); }
  deleteRow(n) { this.r.splice(n - 1, 1); }
  deleteRows(n, antall) { this.r.splice(n - 1, antall); }
  getRange(rad, kol) {
    const sett = (i, j, v) => { (this.r[rad - 1 + i] ||= [])[kol - 1 + j] = celle(v); };
    return { setValue: v => sett(0, 0, v), setValues: l => l.forEach((x, i) => x.forEach((v, j) => sett(i, j, v))),
      getValue: () => (this.r[rad - 1] || [])[kol - 1] ?? '', insertCheckboxes() {} };
  }
}

function gammelServer({ innstillinger, telegram }) {
  const ark = { Deltakere: new Ark([['ID']]), Innstillinger: new Ark([['Nøkkel', 'Verdi'], ...Object.entries(innstillinger).map(([k, v]) => [k, celle(v)])]) };
  const egenskaper = new Map(), cache = new Map(), kopier = [];
  const fil = navn => ({ getId: () => navn, getName: () => navn, getUrl: () => 'https://drive/' + navn, getDateCreated: () => new Date(), setTrashed() { kopier.splice(kopier.findIndex(f => f.getId() === navn), 1); } });
  const liste = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; };
  const mappe = { getFoldersByName: () => liste([mappe]), getFiles: () => liste([...kopier]) };
  const ctx = vm.createContext({
    console,
    SpreadsheetApp: { flush() {}, getActive: () => ({ getId: () => 'ark', getName: () => 'AFK LAN – Påmeldinger (nettside)', getSheetByName: n => ark[n] || null, insertSheet: n => (ark[n] = new Ark([])) }) },
    DriveApp: { getRootFolder: () => mappe, getFileById: id => kopier.find(f => f.getId() === id) || { getParents: () => liste([mappe]), makeCopy: navn => { kopier.push(fil(navn)); } } },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => egenskaper.get(k) ?? null, setProperty: (k, v) => egenskaper.set(k, v), deleteProperty: k => egenskaper.delete(k) }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d, tz, f) => { const t = new Date(d).toLocaleString('sv-SE', { timeZone: tz }); return f === 'yyyy-MM-dd' ? t.slice(0, 10) : f.endsWith('HH.mm') ? t.slice(0, 16).replace(':', '.') : t.slice(0, 16); } },
    UrlFetchApp: { fetch: (url, o) => ({ getContentText: () => JSON.stringify(telegram(url, JSON.parse(o.payload))) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => t }) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'apps-script', 'Code.gs'), 'utf8'), ctx);
  return b => JSON.parse(['public', 'skjerm'].includes(b.a) ? ctx.doGet({ parameter: b }) : ctx.doPost({ postData: { contents: JSON.stringify(b) } }));
}

module.exports = { gammelServer };
