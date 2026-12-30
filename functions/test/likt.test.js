'use strict';
// Sender de samme kallene til den gamle serveren (Code.gs) og den nye, og krever at svarene er like.
const test = require('node:test');
const assert = require('node:assert/strict');
const { nyServer, person, barn, dag, START } = require('./hjelp');
const { gammelServer } = require('./gammel');

const NOKKEL = '123456789:' + 'A'.repeat(35);

// Et liksom-Telegram. Husker det som er sendt, og svarer at alle har trykket på lenken sin
function lagTelegram() {
  const t = { sendt: [], koder: {}, svar(url, data) {
    const metode = url.split('/').pop();
    if (metode === 'getMe') return { ok: true, result: { username: 'afk_bot' } };
    if (metode === 'getUpdates') return { ok: true, result: Object.entries(t.koder).map(([hvem, kode]) => ({ message: { text: '/start ' + kode, chat: hvem === 'gruppe' ? { id: -5, type: 'group', title: 'LAN-Masters' } : { id: 7, type: 'private', first_name: 'Kari' } } })) };
    if (metode === 'sendMessage') {
      if (data.chat_id === -5) return { ok: false, parameters: { migrate_to_chat_id: -500 } };
      t.sendt.push([data.chat_id, data.text]);
    }
    return { ok: true };
  } };
  return t;
}

/** Bytter tilfeldige ID-er og koder med navn etter rekkefølgen de dukker opp i, og tar bort det som skal være forskjellig. */
function lagUtjevner() {
  const kjent = new Map();
  const bytt = s => s.replace(/\bi[0-9a-f]{8}\b|\b[0-9a-f]{16}\b|\b[0-9a-f]{32}\b/g, x => { if (!kjent.has(x)) kjent.set(x, '#' + kjent.size); return kjent.get(x); });
  return svar => JSON.parse(bytt(JSON.stringify(svar)), function (k, v) {
    if (['versjon', 'naa', 'rad', 'url', 'rev'].includes(k)) return undefined; // «rad» er plassen i regnearket, og nettsiden bruker den ikke
    if (['tid', 'kom', 'sist'].includes(k)) return v ? 1 : 0;
    if (typeof v === 'string') v = v.replace(/^'(?=[=+@-])/, ''); // apostrofen den gamle setter foran, trengs bare i regnearket
    if (k === 'registrert' || k === 'sagt' && typeof v === 'string') return v && 'tid';
    if (v && typeof v === 'object' && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));
    return v;
  });
}

test('den nye serveren svarer likt som den gamle, gjennom et helt LAN', async t => {
  const tgG = lagTelegram(), tgN = lagTelegram(), ekte = globalThis.fetch;
  globalThis.fetch = async (url, o) => String(url).startsWith('https://api.telegram.org/') ? { json: async () => tgN.svar(String(url), JSON.parse(o.body)) } : ekte(url, o);
  t.after(() => { globalThis.fetch = ekte; });
  const ny = await nyServer(), gammel = gammelServer({ innstillinger: START, telegram: tgG.svar });
  const sider = [{ kall: gammel, id: {}, tg: tgG, jevn: lagUtjevner() }, { kall: ny, id: {}, tg: tgN, jevn: lagUtjevner() }];
  let antall = 0;
  /** lag(s) gir kallet. s.id har ID-ene på denne serveren, for de er forskjellige. */
  async function begge(lag, etter) {
    const svar = [], raa = [];
    for (const s of sider) {
      const b = typeof lag === 'function' ? lag(s) : lag, r = await s.kall(b);
      if (b.a === 'register' || b.a === 'adminRegister') { if (r.id) s.id[b.data.navn] = r.id; }
      if (etter) etter(s, r);
      raa.push(r); svar.push(s.jevn(r));
    }
    antall++;
    assert.deepEqual(svar[1], svar[0], 'Ulikt svar på ' + JSON.stringify(typeof lag === 'function' ? lag(sider[1]) : lag).slice(0, 300));
    return raa[1];
  }
  const admin = (a, x) => s => ({ a, kode: START.admin_kode, v: 13, ...(typeof x === 'function' ? x(s) : x) });
  const red = (a, x) => s => ({ ...admin(a, x)(s), kode: START.redaktor_kode });
  const alt = async () => {
    await begge({ a: 'public' }); await begge(admin('alt')); await begge(admin('admin')); await begge(red('admin'), (s, r) => { s.skjerm = r.skjermKode; });
    await begge(s => ({ a: 'skjerm', k: s.skjerm })); await begge({ a: 'skjerm', k: 'feil' });
  };
  const reg = data => begge({ a: 'register', data });

  await alt();
  // Innlogging, roller og ukjente kall
  for (const kode of ['', 'feil', 'ADMIN-KODE', 'toString']) await begge({ a: 'admin', kode });
  for (const a of ['koder', 'kopier', 'slettPrivat', 'besokTall', 'spillOversikt']) await begge(admin(a));
  await begge(admin('finnesIkke')); await begge(admin('constructor')); await begge({ a: 'constructor' }); await begge({});
  await begge(admin('dataSet', { key: 'tekster', verdi: { tittel: 'x' } })); await begge(admin('dataGet', { key: 'kode' }));
  await begge(admin('settings', { ev: { vipps: 'https://ondt' } })); await begge(admin('settings', { v: 5, ev: { info: '' } }));

  // Påmeldingen er ikke åpnet, er stengt og er åpen
  const ev = { fra: dag(20), til: dag(22), apner: dag(3), frist: dag(10), open: true, agenda: 'Fredag\n18:00 Oppstart', info: 'Ta med pute\nTelegram-kontakt: @kari\nTelegram-gruppe: https://t.me/+hemmelig', kontaktnavn: 'Kari', kontakttlf: '90000000', ansvarlige: 'Kari' };
  await begge(admin('settings', { ev })); await reg(person('For Tidlig', '90000009'));
  await begge(admin('settings', { ev: { apner: '', frist: dag(-1) } })); await reg(person('For Sent', '90000009')); await alt();
  await begge(admin('settings', { ev: { frist: dag(10), maks: 9 } }));

  await reg(barn('Ola Nordmann', '900 00 001', '+47 911 00 001', { info: 'Nøtter' }));
  await reg(barn('Oline Nordmann', '90000002', '91100001'));
  await reg(person('Jonas Berg', '0047 900 00 003')); await reg(person('Per Ole Ås', '90000004')); await reg(person('=SUM(A1)', '90000005'));
  for (const feil of [{}, person('', '90000009'), person('Kort Nummer', '123'), person('Uten Kryss', '90000009', { regler: false }), person('Robot', '90000009', { nettside: 'x' }),
    { ...barn('Uten Foresatt', '90000009', ''), fnavn: '' }, person('jonas berg', '90000003'), person('Rar Alder', '90000009', { alder: '' })]) await reg(feil);
  await begge(admin('adminRegister', { data: { navn: 'Lagt Inn', tlf: '1', alder: 25, betalt: true } }));
  await alt();

  // Uten betaling er man ikke påmeldt
  const meg = navn => begge(s => ({ a: 'meg', id: s.id[navn] }));
  const altSom = navn => begge(s => ({ a: 'alt', ider: [s.id[navn]] }));
  await meg('Jonas Berg'); await altSom('Jonas Berg'); await begge({ a: 'meg', id: 'i00000000' }); await begge({ a: 'meg', id: '__proto__' });
  await begge(s => ({ a: 'stem', id: s.id['Jonas Berg'], s: [], t: [] }));

  // Telegram og «Jeg har betalt»
  await begge(admin('varsel', { gjor: 'bot', nokkel: NOKKEL })); await begge(red('varsel', { gjor: 'bot', nokkel: 'tull' })); await begge(admin('varsel', { gjor: 'kobling', hvem: 'hoved' }));
  await begge(red('varsel', { gjor: 'bot', nokkel: NOKKEL }));
  for (const hvem of ['hoved', 'gruppe', 'pamelding']) {
    await begge(admin('varsel', { gjor: 'kobling', hvem }), (s, r) => { s.tg.koder = { [hvem]: r.lenke.split('=')[1] }; });
    await begge(admin('varsel', { gjor: 'sjekk', hvem }));
  }
  await begge(admin('varsel', { gjor: 'slaa', hvem: 'kontakt', pa: true })); await begge(admin('varsel', { gjor: 'kobling', hvem: 'tull' })); await begge(admin('varsel', { gjor: 'prove' }));
  await begge(s => ({ a: 'sagtBetalt', ider: [s.id['Jonas Berg'], s.id['Per Ole Ås']] })); await begge(s => ({ a: 'sagtBetalt', ider: [s.id['Jonas Berg']] }));
  await begge({ a: 'sagtBetalt', navn: 'Ola', tlf: '91100001' }); await begge({ a: 'sagtBetalt', ider: ['tull'] }); await begge({ a: 'sagtBetalt' });
  await begge(admin('update', s => ({ id: s.id['Per Ole Ås'], felt: 'sagt', verdi: '' })));
  await begge(admin('varsel', { gjor: 'slaa', hvem: 'gruppe', pa: false })); await begge(admin('varsel', { gjor: 'fjern', hvem: 'pamelding' })); await begge(admin('varsel', { gjor: 'prove' }));
  assert.ok(tgN.sendt.length > 5); assert.deepEqual(tgN.sendt, tgG.sendt);

  for (const navn of ['Ola Nordmann', 'Jonas Berg', 'Oline Nordmann']) await begge(admin('update', s => ({ id: s.id[navn], felt: 'betalt', verdi: true })));
  await begge(admin('update', s => ({ id: s.id['Ola Nordmann'], felt: 'navn', verdi: 'x' }))); await begge(admin('update', { id: 'tull', felt: 'betalt', verdi: true }));
  await begge(admin('update', s => ({ id: s.id['Jonas Berg'], felt: 'kommentar', verdi: '-ringte' }))); await begge(admin('update', s => ({ id: s.id['Jonas Berg'], felt: 'mott', verdi: true })));
  await begge(admin('deltaker', s => ({ id: s.id['Jonas Berg'], data: { navn: 'Jonas Bergh', tlf: '+46 700 000 000', alder: '18+', utstyr: 'Konsoll', info: 'Vegetar', kommentar: 'ok' } })));
  await altSom('Ola Nordmann'); await meg('Ola Nordmann');

  // «Finn meg» og «Se ditt barn», med skrivefeil
  for (const [navn, tlf] of [['Ola', '91100001'], ['Olla', '91100001'], ['Oline', '+47 911 00 001'], ['Olne', '91100001'], ['Kari', '91100001'], ['', ''], ['Ola', '90000001']]) await begge({ a: 'barn', navn, tlf });
  for (const [navn, tlf] of [['Per Ole', '90000004'], ['Perole', '90000004'], ['per-ole as', '90000004'], ['Jonsa', '+46700000000'], ['Ola', '90000001']]) await begge({ a: 'finnMeg', navn, tlf });
  await begge({ a: 'alt', navn: 'Ola', tlf: '91100001' }); await begge({ a: 'alt', navn: 'Per', tlf: '91100001' });

  // Data: samtidig lagring, stemmer, turneringer, premier og rom
  await begge(admin('dataGet', { key: 'turneringer' }), (s, r) => { s.rev = r.rev; });
  await begge(admin('dataSet', s => ({ key: 'turneringer', verdi: [{ id: 't1', navn: 'CS', publisert: true }, { id: 't2', navn: 'Skjult' }], rev: s.rev })));
  await begge(admin('dataSet', s => ({ key: 'turneringer', verdi: [], rev: s.rev })));
  await begge(admin('dataSet', { key: 'premier', verdi: { melding: 'Hei', trekning: { id: 'x', ny: true, premie: 'Mus', vinner: 'Ola Nordmann', widx: 0, kandidater: ['Ola Nordmann', 'Jonas Bergh'] }, liste: [{ id: 'p1', navn: 'Mus', vinner: 'Ola Nordmann', vist: true }, { id: 'p2', navn: 'Pokal', kilde: 't:t1', vinner: 'Team Rocket', vist: true }, { id: 'p3', navn: 'Skjult', vinner: 'Jonas Bergh' }] } }));
  await begge(red('dataSet', { key: 'tekster', verdi: { tittel: 'Hei' } })); await begge(red('dataSet', { key: 'praktisk', verdi: { foMat: 'Pizza' } }));
  await begge(admin('dataSet', { key: 'avstemning', verdi: { apen: true, spill: [{ id: 'g1', navn: 'CS' }, { id: 'g2', navn: 'Rocket League' }] } }));
  await begge(admin('dataSet', { key: 'turpam', verdi: [{ id: 'a', navn: 'CS', str: 2, apen: true }, { id: 'b', navn: 'RL', str: 1, apen: true }, { id: 'c', navn: 'Stengt', str: 1, apen: false }] }));
  await begge(s => ({ a: 'stem', id: s.id['Ola Nordmann'], s: ['g2', 'g1', 'tull'], t: ['g1'], f: ' Noe\nannet ' })); await begge(s => ({ a: 'stem', id: s.id['Per Ole Ås'], s: ['g1'] }));
  const tur = (navn, x) => begge(s => ({ a: 'turMeld', id: s.id[navn], ...x, lag: x.lag && s.lag }), s => s);
  await tur('Ola Nordmann', { tur: 'a', gjor: 'nytt', navn: 'Fiberfolket' }); await altSom('Ola Nordmann');
  for (const s of sider) s.lag = (await s.kall({ a: 'alt', ider: [s.id['Ola Nordmann']] })).turpam[0].lag[0].id;
  await tur('Oline Nordmann', { tur: 'a', gjor: 'bli', lag: true }); await tur('Jonas Berg', { tur: 'a', gjor: 'bli', lag: true }); await tur('Jonas Berg', { tur: 'a', gjor: 'nytt', navn: 'fiberfolket' });
  await tur('Jonas Berg', { tur: 'a', gjor: 'leter' }); await tur('Jonas Berg', { tur: 'b', gjor: 'alene' }); await tur('Jonas Berg', { tur: 'c', gjor: 'alene' }); await tur('Jonas Berg', { tur: 'tull', gjor: 'av' });
  await tur('Per Ole Ås', { tur: 'a', gjor: 'leter' }); await begge(admin('turRett', s => ({ tur: 'a', gjor: 'fjernLag', lag: s.lag }))); await begge(admin('turRett', { tur: 'a', gjor: 'fordel' }));
  await begge(admin('dataGet', { key: 'turSvar' }));
  await begge(admin('dataSet', s => ({ key: 'romliste', verdi: { vis: true, ekstra: [], sov: { rom: [{ id: 'r1', navn: 'Festsalen', ansv: 'Kari' }], hvem: { [s.id['Ola Nordmann']]: 'r1' } }, vask: { rom: [], hvem: {} } } })));
  await meg('Ola Nordmann'); await begge({ a: 'barn', navn: 'Ola', tlf: '91100001' }); await alt();

  // Kabelkaos
  for (const [a, x] of [[admin, { id: 'sabcdefgh', navn: "'Lagg", steg: 3 }], [admin, { id: 'sabcdefgh', navn: 'Lagg', steg: 6, best: 300, nett: 9 }], [red, { id: 'sxxxxxxxx', navn: 'Ping', steg: 6, best: 900 }], [admin, { id: 'sabcdefgh', navn: 'Lagg', steg: 1, best: 10 }], [admin, { id: 'tull', navn: 'x' }]]) await begge(a('spill', x));
  await begge(red('spillOversikt'));

  // Kommende LAN med plan
  await begge(admin('lanSave', { lan: { navn: 'LAN Høst', status: 'kommende', fra: dag(200), til: dag(202), sted: 'Dal', plan: { skjult: true, pris: '250', agenda: 'Fredag', premier: '2 Mus\nTastatur', apner: dag(150) } } }), (s, r) => { s.host = r.lan[0].id; });
  await begge(admin('lanSave', { lan: { navn: 'LAN 2020', status: 'tidligere', periode: 'Høst 2020', deltakere: '30' } }), (s, r) => { s.gammelt = r.lan[1].id; });
  await begge(admin('lanSave', { lan: { navn: '' } })); await begge(admin('lanSave', { lan: { id: 'tull', navn: 'x' } })); await begge(admin('lanDelete', s => ({ id: s.gammelt })));
  await begge(admin('lanSave', s => ({ lan: { id: s.gammelt, navn: 'x', status: 'kommende' } }))); await begge(admin('lanStart', s => ({ id: s.host }))); await alt();

  // Siste dag, tilbakemeldinger og avslutning
  await begge(red('slettPrivat')); await begge({ a: 'tilbake', karakter: 5, kode: 'x' });
  await begge(admin('settings', { ev: { fra: dag(-2), til: dag(0), frist: dag(-5) } }));
  await begge(admin('alt'), (s, r) => { s.svarkode = r.tilbake.kode; });
  await begge(s => ({ a: 'tilbake', karakter: 5, bra: '=Alt', bedre: '', kode: s.svarkode })); await begge(s => ({ a: 'tilbake', karakter: 9, kode: s.svarkode })); await begge({ a: 'tilbake', karakter: 4, kode: 'feil' });
  await begge(admin('dataSet', { key: 'sjekkliste', verdi: [{ t: 'Handle', ok: true }] })); await begge(admin('dataSet', { key: 'budsjett', verdi: { mat: 100 } }));
  await begge(admin('dataSet', { key: 'ansvar', verdi: [{ id: 'm', navn: 'Mat', hvem: 'Kari', opp: [{ id: '1', t: 'Handle', ok: true }], vite: [] }] }));
  await alt();
  await begge(admin('avslutt', { vinnere: [{ hva: 'CS', hvem: 'Ola Nordmann' }, { hva: 'RL', hvem: 'Team Rocket' }] })); await begge(admin('avslutt', {}));
  await alt(); await altSom('Ola Nordmann'); await meg('Ola Nordmann'); await begge(admin('tilbakeSvar'));
  for (const key of ['erfaringer', 'hall', 'sjekkliste', 'budsjett', 'romliste', 'ansvar', 'ansvarMal', 'avstemning', 'stemmer', 'turpam', 'turSvar', 'premier', 'turneringer', 'planer']) await begge(admin('dataGet', { key }));

  // Neste LAN startes fra planen
  await begge(admin('lanStart', s => ({ id: s.host }))); await begge(admin('dataGet', { key: 'premier' })); await alt();
  await reg(person('Ny Deltaker', '90000008')); await begge(admin('settings', { ev: { apner: '', fra: dag(5), til: dag(6), pris: 0 } })); await reg(person('Ny Deltaker', '90000008')); await alt();
  await begge(admin('delete', s => ({ id: s.id['Ny Deltaker'] }))); await begge(admin('delete', { id: 'tull' }));

  // Bytte koder
  await begge(red('koder', { admin: 'kort' })); await begge(red('koder', { admin: START.redaktor_kode })); await begge(red('koder', {})); await begge(red('koder', { admin: 'ny-admin-kode' }));
  await begge(admin('admin')); await begge({ a: 'admin', kode: 'ny-admin-kode' });
  t.diagnostic(antall + ' kall ga likt svar');
});
