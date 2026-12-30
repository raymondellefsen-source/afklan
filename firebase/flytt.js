'use strict';
// Henter alt fra den gamle serveren og sender det til den nye. Går rett mellom nettleseren og de to serverne, og ingenting lagres her.
const $ = id => document.getElementById(id);
const NOKLER = ['bordoppsett', 'turneringer', 'premier', 'sjekkliste', 'budsjett', 'erfaringer', 'planer', 'tekster', 'meldinger',
  'avstemning', 'stemmer', 'turpam', 'turSvar', 'hall', 'romliste', 'ansvar', 'ansvarMal', 'praktisk'];
async function kall(url, b) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ v: 13, ...b }) });
  const j = await r.json();
  if (j.feil) throw new Error(j.feil);
  return j;
}
async function hentAlt(url, kode, hvor) {
  try {
    const admin = await kall(url, { a: 'admin', kode });
    if (admin.rolle !== 'redaktor') throw new Error('Det er admin-koden. Bruk redaktørkoden.');
    const { svar } = await kall(url, { a: 'tilbakeSvar', kode }), data = {};
    for (let i = 0; i < NOKLER.length; i += 6) await Promise.all(NOKLER.slice(i, i + 6).map(async key => { data[key] = (await kall(url, { a: 'dataGet', key, kode })).verdi; }));
    return { admin, svar, data };
  } catch (e) { throw new Error(hvor + ': ' + e.message); }
}
// Som tekst, med feltene i fast rekkefølge, og uten plassen i regnearket («rad»)
const flat = x => JSON.stringify(x, (k, v) => k === 'rad' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const tomt = v => v == null || flat(v) === '[]' || flat(v) === '{}';
function deler(x) {
  const planer = x.data.planer || {};
  return [['Innstillinger', x.admin.ev], ['Deltakere', x.admin.deltakere], ['LAN', x.admin.lan.map(({ plan, ...l }) => l)], ['Tilbakemeldinger', x.svar], ['Admin-koden', x.admin.adminKode], ['Koden til storskjermen', x.admin.skjermKode],
    ...NOKLER.map(k => [k, k === 'planer' ? planer : x.data[k]])];
}
function vis(g, n) {
  const a = deler(g), b = deler(n), antall = v => Array.isArray(v) ? v.length : tomt(v) ? 'tomt' : typeof v === 'string' ? 'har' : Object.keys(v).length;
  let ulike = 0;
  $('tabell').replaceChildren(...[['', 'Arket', 'Firebase', ''], ...a.map(([navn, v], i) => {
    const lik = tomt(v) && tomt(b[i][1]) || flat(v) === flat(b[i][1]); if (!lik) ulike++;
    return [navn, antall(v), antall(b[i][1]), lik ? '✓ likt' : 'ulikt'];
  })].map(rad => { const tr = document.createElement('tr'); for (const c of rad) { const td = document.createElement('td'); td.textContent = c; tr.append(td); } return tr; }));
  return ulike;
}
const koder = () => [$('gammel').value.trim(), $('ny').value.trim()];
async function sammenlign() {
  const [gk, nk] = koder(), [g, n] = await Promise.all([hentAlt(AFK_GAMMEL, gk, 'Google-arket'), hentAlt('/api', nk, 'Firebase')]);
  return { g, ulike: vis(g, n) };
}
async function kjor(knapp, gjor) {
  $('se').disabled = $('flytt').disabled = true; $('status').textContent = 'Jobber …';
  let klar = false;
  try { klar = await gjor(); } catch (e) { $('status').textContent = e.message; }
  $('se').disabled = false; $('flytt').disabled = !klar;
}
$('se').addEventListener('click', () => kjor('se', async () => {
  const { ulike } = await sammenlign();
  $('status').textContent = ulike ? ulike + ' deler er ulike. Trykk «Flytt» for å hente dem fra arket.' : 'Alt er likt.';
  return ulike > 0;
}));
$('flytt').addEventListener('click', () => kjor('flytt', async () => {
  const [gk, nk] = koder(), alt = await hentAlt(AFK_GAMMEL, gk, 'Google-arket');
  await kall('/api', { a: 'flyttInn', kode: nk, alt });
  const { ulike } = await sammenlign();
  $('status').textContent = ulike ? 'Flyttet, men ' + ulike + ' deler er fortsatt ulike. Ikke bytt over før de er sjekket.' : 'Ferdig! Alt i Firebase er likt arket.';
  return false;
}));
