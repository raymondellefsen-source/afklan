'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getFirestore } = require('firebase-admin/firestore');
const { unzipSync, strFromU8 } = require('fflate');
const { nyServer, person, barn, dag, START, PROSJEKT } = require('./hjelp');
const { dagligJobb, klargjor, DATA_NOKLER, tellere } = require('../src/server');
const { Lager } = require('../src/lager');

const apen = { fra: dag(20), til: dag(22), apner: '', frist: dag(10), open: true };

test('ingen kan lese eller skrive i databasen uten om serveren', async () => {
  const s = await nyServer();
  await s.admin('settings', { ev: apen }); await s({ a: 'register', data: barn('Ola Nordmann', '90000001', '91100001') });
  const rot = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${PROSJEKT}/databases/(default)/documents/`;
  const regler = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'firestore.rules'), 'utf8');
  const sett = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROSJEKT}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: regler }] } }) });
  assert.equal(sett.status, 200);
  for (const d of ['lan/deltakere', 'lan/innstillinger', 'lan/egenskaper', 'lan/versjon', 'data/tekster', 'kopier', 'arkiv']) assert.equal((await fetch(rot + d)).status, 403, d);
  assert.equal((await fetch(rot + 'lan/deltakere', { method: 'PATCH', body: JSON.stringify({ fields: {} }) })).status, 403);
});

test('det åpne svaret har aldri telefonnumre, foresatte, allergier, ID-er eller koder', async () => {
  const s = await nyServer();
  await s.admin('settings', { ev: { ...apen, agenda: 'HEMMELIG-PROGRAM', info: 'Telegram-gruppe: https://t.me/+HEMMELIG' } });
  const { id } = await s({ a: 'register', data: barn('Ola Nordmann', '90000001', '91100001', { info: 'Nøtter' }) });
  await s.admin('update', { id, felt: 'betalt', verdi: true });
  const ut = JSON.stringify([await s({ a: 'public' }), await s({ a: 'skjerm', k: 'x' }), await s({ a: 'alt', ider: ['i12345678'] }), await s({ a: 'barn', navn: 'Kari', tlf: '91100001' })]);
  for (const x of ['90000001', '91100001', 'Nøtter', 'Nordmann', 'Forelder', 'HEMMELIG', id, START.admin_kode, START.redaktor_kode]) assert.ok(!ut.includes(x), x);
  assert.equal(JSON.parse(ut)[0].antall, 1);
  // Den som er påmeldt, får programmet, men heller ikke mer om de andre
  const alt = JSON.stringify(await s({ a: 'alt', ider: [id] }));
  assert.ok(alt.includes('HEMMELIG-PROGRAM') && alt.includes('Ola N.'));
  for (const x of ['90000001', '91100001', 'Nøtter', 'Nordmann', id, START.admin_kode, START.redaktor_kode]) assert.ok(!alt.includes(x), x);
});

test('mange som melder seg på samtidig, kommer alle med', async () => {
  const s = await nyServer(); await s.admin('settings', { ev: apen });
  // To servere samtidig, som når en ny utgave publiseres
  const B = new Lager(DATA_NOKLER, klargjor), { behandle } = require('../src/server');
  const svar = await Promise.all([...Array(35)].map((_, i) => { const b = { a: 'register', data: person('Deltaker ' + i, String(90000100 + i)) }; return i % 2 ? s(b) : behandle(B, b); }));
  assert.deepEqual(svar.filter(x => !x.ok), []);
  const { deltakere } = await new Lager(DATA_NOKLER, klargjor).les();
  assert.equal(new Set(deltakere.map(p => p.navn)).size, 35);
});

test('grensene mot gjetting og spam', async () => {
  const s = await nyServer(); await s.admin('settings', { ev: apen, enhet: 'a'.repeat(32) });
  for (let i = 0; i < 40; i++) assert.ok((await s({ a: 'register', data: person('P ' + i, String(90000100 + i)) })).ok);
  assert.match((await s({ a: 'register', data: person('En til', '90000200') })).feil, /veldig mange/);
  for (let i = 0; i < 10; i++) await s({ a: 'finnMeg', navn: 'Feil', tlf: '90000100' });
  assert.match((await s({ a: 'finnMeg', navn: 'P', tlf: '90000100' })).feil, /For mange/);
  for (let i = 0; i < 60; i++) assert.match((await s({ a: 'admin', kode: 'feil' + i })).feil, /Feil kode/);
  assert.match((await s.admin('admin')).feil, /For mange/);
  assert.ok((await s.admin('admin', { enhet: 'a'.repeat(32) })).ok, 'en som har vært logget inn før, slipper inn');
  assert.match((await s({ a: 'alt', kode: 'feil' })).feil, /For mange/);
  tellere.clear();
});

test('bare redaktøren når det som gjelder kopier, koder og flytting', async () => {
  const s = await nyServer();
  for (const a of ['koder', 'kopier', 'kopiSlett', 'kopiFil', 'kopiTilbake', 'flyttInn', 'slettPrivat', 'besokTall', 'spillOversikt']) {
    assert.match((await s.admin(a)).feil, /Bare redaktøren/, a); assert.match((await s({ a })).feil, /Feil kode/, a);
  }
});

test('sikkerhetskopi: last ned, legg tilbake og rydd', async () => {
  const s = await nyServer(); await s.admin('settings', { ev: apen });
  const { id } = await s({ a: 'register', data: person('Ola Nordmann', '90000001', { info: '=1+1 <b>&' }) });
  await s.admin('dataSet', { key: 'tekster', verdi: {} }); await s.red('dataSet', { key: 'tekster', verdi: { tittel: 'Før' } });
  await s.lager.endre(T => { T.egenskaper.tgBot = { nokkel: 'TGNOKKEL', navn: 'x' }; });
  assert.match((await s.admin('backup')).navn, /^AFK LAN/);
  const { kopier } = await s.red('kopier'); assert.equal(kopier.length, 1);
  const fil = await s.red('kopiFil', { id: kopier[0].id }), zip = unzipSync(Buffer.from(fil.fil, 'base64')), alt = Object.values(zip).map(x => strFromU8(x)).join('');
  assert.ok(alt.includes('Ola Nordmann') && alt.includes('=1+1 &lt;b&gt;&amp;'));
  for (const x of [START.admin_kode, START.redaktor_kode, 'TGNOKKEL']) assert.ok(!alt.includes(x), x);
  await s.admin('delete', { id }); await s.red('dataSet', { key: 'tekster', verdi: { tittel: 'Etter' } });
  assert.ok((await s.red('kopiTilbake', { id: kopier[0].id })).ok);
  const etter = await s.red('admin'); assert.equal(etter.deltakere[0].id, id); assert.equal(etter.varsel.bot, 'x');
  assert.equal((await s({ a: 'public' })).tekster.tittel, 'Før');
  assert.equal((await s.red('kopier')).kopier.length, 2, 'det som var der, er også tatt vare på');
  await getFirestore().collection('kopier').doc(kopier[0].id).update({ tid: Date.now() - 31 * 864e5 });
  await dagligJobb(s.lager); await dagligJobb(s.lager);
  const igjen = (await s.red('kopier')).kopier; assert.equal(igjen.length, 2); assert.ok(!igjen.some(k => k.id === kopier[0].id));
  assert.equal((await s.red('kopiSlett', { id: igjen[0].id })).kopier.length, 1);
  assert.match((await s.red('kopiFil', { id: '../lan/x' })).feil, /Fant ikke/);
});

test('avslutning: arkivet har ikke telefonnumre, foresatte eller allergier', async () => {
  const s = await nyServer(); await s.admin('settings', { ev: { ...apen } });
  await s({ a: 'register', data: barn('Ola Nordmann', '90000001', '91100001', { info: 'Nøtter' }) }); await s.admin('avslutt', {});
  const arkiv = JSON.stringify((await s.lager.arkiv.get()).docs.map(d => d.data()));
  assert.ok(arkiv.includes('Ola Nordmann')); for (const x of ['90000001', '91100001', 'Nøtter', 'Forelder']) assert.ok(!arkiv.includes(x), x);
  assert.deepEqual((await s.red('admin')).deltakere, []);
});

test('besøkstelleren', async () => {
  const s = await nyServer(); await s({ a: 'besok', ny: true }); await s({ a: 'besok' });
  assert.deepEqual((await s.red('besokTall')).dager, { [dag(0)]: [1, 2] });
});

test('en endring gjort av en annen server, vises med en gang i admin, og etter fem sekunder for alle', async () => {
  const s = await nyServer(); await s({ a: 'public' });
  await new Lager(DATA_NOKLER, klargjor).endre(T => { T.innstillinger.navn = 'Nytt navn'; });
  assert.equal((await s.admin('admin')).ev.navn, 'Nytt navn');
  await new Lager(DATA_NOKLER, klargjor).endre(T => { T.innstillinger.navn = 'Nyere navn'; });
  s.lager.husket.sjekket -= 6000;
  assert.equal((await s({ a: 'public' })).ev.navn, 'Nyere navn');
});
