'use strict';
// Åpner sidene i docs/ i en ekte nettleser, på mobil og PC, og ser at de kommer i gang uten feil.
// Alle sidene ligger i samme index.html, så en feil i koden for admin kan stoppe forsiden for alle.
// Testen når aldri den ekte siden eller Google. Svarene kommer fra eksempeldataene på testsiden (?test=1).
const { describe, before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright-core');

const DOCS = process.env.DOCS || path.join(__dirname, '..', 'docs');
const TYPER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const ENHETER = {
  mobil: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  PC: { viewport: { width: 1280, height: 900 } }
};
const VENT = 10000;

// Som GitHub Pages: /admin gir admin.html
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const fil = path.join(DOCS, pathname === '/' ? 'index.html' : path.extname(pathname) ? pathname : pathname + '.html');
  if (!fil.startsWith(DOCS + path.sep) || !fs.existsSync(fil)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPER[path.extname(fil)] || 'application/octet-stream' });
  res.end(fs.readFileSync(fil));
});

let browser, base;
before(async () => {
  await new Promise(ferdig => server.listen(0, '127.0.0.1', ferdig));
  base = 'http://127.0.0.1:' + server.address().port;
  // Chrome er installert på GitHub. CHROME kan peke på en annen nettleser lokalt.
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
});
after(async () => {
  if (browser) await browser.close();
  server.closeAllConnections();
  server.close();
});

// Svarer som Code.gs, med eksempeldataene fra testsiden
async function lagSvarer() {
  const context = await browser.newContext();
  await context.route(u => u.origin !== base, r => r.abort());
  const side = await context.newPage();
  await side.goto(base + '/?test=1');
  const svar = (a, body) => side.evaluate(async ([a, body]) => {
    try { const j = await AFK.api(a, body); return j.ev ? { ...j, ev: AFK.samleInfo(j.ev) } : j; }
    catch (e) { return { feil: e.message }; }
  }, [a, body]);
  return { svar, lukk: () => context.close() };
}

// Kjører gjor(side) i en ny nettleser, og krever at ingen kode stoppet og at ingen av sidens egne filer mangler
async function medSide(enhet, lager, gjor) {
  const google = await lagSvarer(), context = await browser.newContext({ ...ENHETER[enhet], ...(process.env.BILDER ? { deviceScaleFactor: 2 } : {}) }), feil = [];
  let underveis = 0;
  try {
    await context.route(u => u.origin !== base, async r => {
      const q = r.request(), u = new URL(q.url());
      if (u.hostname !== 'script.google.com') return r.abort();
      const { a, ...body } = q.method() === 'POST' ? JSON.parse(q.postData()) : Object.fromEntries(u.searchParams);
      underveis++;
      try {
        const j = await google.svar(a, body);
        await r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) });
      } finally { underveis--; }
    });
    await context.addInitScript(l => { for (const [k, v] of Object.entries(l)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, lager);
    const side = await context.newPage();
    // Stopper koden, er det ingen grunn til å vente på resten
    const stoppet = new Promise(ferdig => side.on('pageerror', e => { feil.push(e.stack || String(e)); ferdig(); }));
    side.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) feil.push(m.text()); });
    side.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) feil.push('Mangler filen ' + new URL(r.url()).pathname); });
    let stopp;
    try { await Promise.race([gjor(side, google.svar), stoppet]); } catch (e) { stopp = e; }
    // Svar som er på vei, kan også gi feil når de kommer fram
    do await side.waitForTimeout(100); while (underveis);
    // Feilen i koden er årsaken, så den vises før det den førte til
    assert.deepEqual(feil, [], 'Feil i koden');
    if (stopp) throw stopp;
  } finally { await context.close(); await google.lukk(); }
}

// Siden er ferdig når dataene er hentet, riktig del vises og det står noe der
async function vises(side, id) {
  try {
    await side.waitForFunction(id => {
      const n = document.getElementById(id);
      return !document.body.classList.contains('laster') && n && n.checkVisibility() && n.innerText.trim().length > 20;
    }, id, { timeout: VENT });
  } catch {
    const tekst = await side.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300));
    assert.fail(`#${id} kom ikke fram på ${side.url().replace(base, '')}. Siden viser: ${tekst}`);
  }
}

// Nedtellingen i admin skal stemme med når bildet forsvinner fra storskjermen
async function forsvinner(side, tv, linje, bilde) {
  await side.locator(linje, { hasText: 'Bildet forsvinner fra storskjermen om' }).waitFor({ timeout: 30000 });
  assert.ok(await tv.locator(bilde).isVisible(), 'Bildet skal stå mens admin teller ned');
  const slutt = Date.now() + 1000 * (await side.locator(linje).innerText()).match(/\d+/)[0];
  await tv.locator(bilde).waitFor({ state: 'hidden', timeout: 40000 });
  assert.ok(Math.abs(Date.now() - slutt) < 4000, 'Nedtellingen bommet med ' + (Date.now() - slutt) + ' ms');
  await side.locator(linje).waitFor({ state: 'hidden', timeout: 5000 });
}

const SIDER = ['hjem', 'lan', 'pamelding', 'info', 'deltakere', 'turneringer', 'min', 'foreldre', 'hall', 'tilbakemelding'];

// Fire om gangen, så publiseringen ikke venter lenger enn nødvendig
describe('afklan.no', { concurrency: 4 }, () => { for (const enhet of Object.keys(ENHETER)) {
  test(`deltakersidene på ${enhet}`, async t => {
    for (const s of SIDER) await t.test(s, () => medSide(enhet, {}, async side => {
      await side.goto(base + (s === 'hjem' ? '/' : '/#' + s));
      await vises(side, 'v-' + s);
    }));
  });

  test(`en som er påmeldt på ${enhet}`, async t => {
    for (const s of ['hjem', 'min', 'lan', 'deltakere']) await t.test(s, () => medSide(enhet, {}, async (side, svar) => {
      const { ev, deltakere } = await svar('admin', { kode: 'demo' }), p = deltakere.find(x => x.betalt);
      await side.addInitScript(v => localStorage.setItem('afk-mine', v), JSON.stringify([{ navn: p.navn, id: p.id, lan: ev.navn, fra: ev.fra, pameldt: true }]));
      await side.goto(base + (s === 'hjem' ? '/' : '/#' + s));
      await vises(side, 'v-' + s);
    }));
  });

  // Linjen øverst på testsiden skal synes uansett hvor langt ned man er, uten å dekke det som ellers ligger fast
  test(`linjen på testsiden på ${enhet}`, async t => {
    for (const s of ['hjem', 'pamelding', 'admin']) await t.test(s, () => medSide(enhet, {}, async side => {
      await side.goto(base + '/?test=1#' + s);
      await vises(side, 'v-' + s);
      if (s === 'admin') await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
      await side.evaluate(() => scrollTo(0, 700)); await side.waitForTimeout(300);
      const m = await side.evaluate(() => {
        const r = document.getElementById('test-fast').getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const meny = [...document.querySelectorAll('.nav-valg,.admin-nav')].find(x => x.offsetHeight)?.getBoundingClientRect().top;
        return { y: scrollY, topp: r.top, bunn: r.bottom, synlig: !!n?.closest('#testbar'), meny };
      });
      assert.ok(m.y > 100 && m.topp >= 0 && m.synlig, 'Linjen synes ikke: ' + JSON.stringify(m));
      if (s === 'admin') assert.ok(m.meny >= m.bunn - 1, 'Linjen dekker menyen: ' + JSON.stringify(m));
    }));
  });

  test(`storskjermen på ${enhet}`, () => medSide(enhet, {}, async side => {
    await side.goto(base + '/?skjerm=eksempel#skjerm');
    await vises(side, 'v-skjerm');
  }));

  // Topp 3: admin holder vinneren hemmelig, og storskjermen i en annen fane viser 3., 2. og så 1. plass
  test(`topp 3 på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    const T = { id: 'x1', navn: 'Rocket League', type: 'utslag', names: ['Ola', 'Sara', 'Jonas', 'Emil'], res: { r0m0: 0, r0m1: 0, r1m0: 1 }, publisert: true };
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async T => { await AFK.api('dataSet', { kode: 'demo', key: 'turneringer', verdi: [T] }); }, T);
    await side.locator('.admin-nav [data-t="turn"]').dispatchEvent('click');
    await side.locator('#tu-hem').check({ force: true, timeout: VENT });
    const tv = await side.context().newPage();
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    const tekst = await tv.evaluate(async () => { const f = AFK_T; await new Promise(r => setTimeout(r, 1500)); f.renderPublic(); return document.getElementById('pub-tur').textContent; });
    assert.match(tekst, /Vinneren vises snart/);
    assert.match(tekst, /Vinner–Slik fungerer utslag/, 'Vinneren skal være skjult før topp 3 er vist');
    await side.locator('#tu-topp').click();
    await tv.locator('#tv-topp.vis3').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-topp .p3 .tv-pnavn').innerText(), 'Sara\nEmil');
    assert.equal(await tv.locator('#tv-topp .p1').evaluate(e => getComputedStyle(e).opacity), '0', 'Pallplass 1 kom for tidlig');
    assert.equal(await tv.locator('#tv-topp.vis1').count(), 0, 'Vinneren kom for tidlig');
    await tv.locator('#tv-topp.vis1').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-topp .p1 .tv-pnavn').innerText(), 'Jonas');
    assert.equal(await tv.locator('#tv-topp .p2 .tv-pnavn').innerText(), 'Ola');
    await forsvinner(side, tv, '#tu-borte', '#tv-topp');
  }));

  // Hjulet før trekningen: vises uten vinner, følger valgene i admin, kan tas bort, og snurrer når admin trekker
  test(`lykkehjulet før trekningen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.locator('.admin-nav [data-t="prem"]').dispatchEvent('click');
    await side.locator('#w-kilde').selectOption('egen', { timeout: VENT });
    await side.locator('#w-egen').fill('Ola\nSara\nJonas');
    const tv = await side.context().newPage(), hjul = tv.locator('#tv-wheel'), antall = n => tv.locator('#tv-wcat', { hasText: n + ' navn' }).waitFor({ timeout: 20000 });
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    await side.locator('#w-vis').click();
    await hjul.waitFor({ timeout: 20000 }); await antall(3);
    assert.equal(await tv.locator('#tv-won').innerText(), 'Trekningen starter snart');
    assert.equal(await tv.locator('#tv-wheel.won').count(), 0, 'Ingen vinner før trekningen');
    await side.locator('#w-egen').fill('Ola\nSara\nJonas\nEmil'); await side.locator('#w-egen').blur();
    await antall(4);
    await side.locator('#w-skjul').click();
    await hjul.waitFor({ state: 'hidden', timeout: 20000 });
    await side.locator('#w-vis').click();
    await hjul.waitFor({ timeout: 20000 });
    await side.locator('#w-spin').click();
    assert.equal(await side.locator('#t-prem canvas').count(), 0, 'Hjulet vises bare på storskjermen');
    await tv.locator('#tv-wheel.won').waitFor({ timeout: 30000 });
    assert.equal(await side.locator('#w-win').isVisible(), false, 'Vinneren kom i admin før hjulet stoppet');
    await side.locator('#w-win b').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-wwin').innerText(), await side.locator('#w-win b').innerText());
    assert.equal(await side.locator('#w-skjul').isVisible(), false, 'Hjulet venter ikke lenger etter trekningen');
  }));

  // Angre skal virke for alt som endrer bordoppsettet, også etter lagring, og ingenting er ulagret når alt er angret
  test(`angre i bordoppsettet på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.locator('.admin-nav [data-t="bord"]').dispatchEvent('click');
    await side.locator('#b-svg .b-it').first().waitFor({ timeout: VENT });
    const klikk = async v => { await side.locator(v).dispatchEvent('click'); };
    const ok = async () => { await side.locator('#mo-yes').click(); };
    const tegning = () => side.evaluate(() => document.querySelector('#b-rooms').textContent + [...document.querySelectorAll('#b-svg .b-it')].map(g => g.dataset.id + g.getAttribute('transform') + g.innerHTML).join());
    const ulagret = () => side.locator('#b-unsaved').isVisible(), sperret = v => side.locator(v).isDisabled();
    const forst = await tegning();
    assert.ok(await sperret('#b-undo') && await sperret('#b-redo') && !await ulagret());

    // Dra et bord, legg til, roter, skriv navn, endre mål, slett, rad med bord, nytt rom, slett rom og tilbakestill
    await side.locator('#b-stage').evaluate(n => n.scrollIntoView({ block: 'center' }));
    const boks = await side.locator('#b-svg .b-bord').first().boundingBox(), x = boks.x + boks.width / 2, y = boks.y + boks.height / 2;
    await side.mouse.move(x, y); await side.mouse.down(); await side.mouse.move(x + 20, y + 30, { steps: 4 }); await side.mouse.up();
    const steg = [forst, await tegning()];
    const gjor = async f => { await f(); steg.push(await tegning()); };
    await gjor(() => klikk('[data-add="bord"]'));
    await gjor(() => klikk('#b-rot'));
    await gjor(() => side.locator('#b-label').pressSequentially('Ola'));
    await gjor(async () => { await side.locator('#b-w').fill('3'); await side.locator('#b-w').blur(); });
    await gjor(() => klikk('#b-w + button'));
    await gjor(async () => {
      const h = await side.locator('.b-hank').boundingBox(), hx = h.x + h.width / 2, hy = h.y + h.height / 2;
      await side.mouse.move(hx, hy); await side.mouse.down(); await side.mouse.move(hx + 15, hy + 15, { steps: 4 }); await side.mouse.up();
    });
    await gjor(() => klikk('#b-dup'));
    await gjor(() => klikk('#b-del'));
    await gjor(() => klikk('#b-row'));
    await gjor(async () => { await klikk('#b-reset'); await ok(); });
    await gjor(() => klikk('[data-room="ny"]'));
    await gjor(async () => { await klikk('#b-rdel'); await ok(); });
    await gjor(() => klikk('[data-add="stol"]'));
    for (let i = 1; i < steg.length; i++) assert.notEqual(steg[i], steg[i - 1], 'Steg ' + i + ' endret ingenting');

    await klikk('#b-save');
    await side.waitForFunction(() => !document.querySelector('#b-save').disabled, null, { timeout: VENT });
    assert.equal(await ulagret(), false, 'Skal være lagret');
    for (let i = steg.length - 2; i >= 0; i--) { await klikk('#b-undo'); assert.equal(await tegning(), steg[i], 'Angre til steg ' + i); }
    assert.ok(await sperret('#b-undo') && await ulagret());
    for (let i = 1; i < steg.length; i++) { await klikk('#b-redo'); assert.equal(await tegning(), steg[i], 'Gjør om til steg ' + i); }
    assert.ok(await sperret('#b-redo'));
    assert.equal(await ulagret(), false, 'Likt det som er lagret');

    // Rommet fyller bredden, og objektene har samme størrelse i forhold til bordene i alle rommene
    const forhold = [];
    for (const i of [0, 1, 2]) {
      await klikk(`[data-room="${i}"]`);
      for (const k of ['bord', 'sopp', 'pant', 'strom']) await klikk(`[data-add="${k}"]`);
      forhold.push(await side.evaluate(() => {
        const px = k => [...document.querySelectorAll('#b-svg .b-' + k + '>rect')].at(-1).getBoundingClientRect().width;
        return [document.getElementById('b-svg').clientWidth / document.getElementById('b-stage').clientWidth > 0.95, ...['sopp', 'pant', 'strom'].map(k => (px(k) / px('bord')).toFixed(2))].join();
      }));
      for (let n = 0; n < 4; n++) await klikk('#b-undo');
    }
    assert.deepEqual(new Set(forhold), new Set(['true,0.56,0.44,0.33']));
    await klikk('[data-room="0"]');

    // Forkast alt går tilbake til det lagrede, og kan selv angres
    await klikk('[data-room="0"]'); await klikk('[data-add="sofa"]');
    await klikk('#b-svg'); const med = await tegning();
    await klikk('#b-forkast'); await ok();
    assert.equal(await ulagret(), false);
    await klikk('#b-undo');
    assert.equal(await tegning(), med);
    await side.locator('body').press('Control+z');
    assert.equal(await ulagret(), false, 'Ctrl+Z virker');
  }));

  test(`turneringer på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    const tur = (id, navn, mer) => ({ id, navn, type: 'utslag', names: ['Ola', 'Sara', 'Jonas', 'Emil'], res: { r0m0: 0, r0m1: 0, r1m0: 1 }, publisert: true, ...mer });
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async l => { await AFK.api('dataSet', { kode: 'demo', key: 'turneringer', verdi: l }); },
      [tur('x1', 'Ferdig vist', { topp3: { id: 'q', tid: Date.now() - 100000 } }), tur('x2', 'Ikke vist')]);
    const tv = await side.context().newPage();
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    await tv.locator('#tv-slide:not(.hide)').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-fit h2').innerText(), 'IKKE VIST', 'Turneringen skal bort fra storskjermen når topp 3 er vist');
    assert.doesNotMatch(await tv.locator('#pub-tur').textContent(), /Ferdig vist/, 'Turneringen skal bort for deltakerne også');
    await side.locator('.admin-nav [data-t="turn"]').dispatchEvent('click');
    await side.locator('#tu-topp').waitFor({ timeout: VENT });
    assert.equal(await side.locator('#tu-pub').isChecked(), false, 'Haken skal slås av når topp 3 er vist');
    assert.equal(await side.locator('#tu-topp').innerText(), 'Vis topp 3 på nytt');
    await tv.locator('#tv-slide.hide').waitFor({ state: 'attached', timeout: 20000 });
    // Selv om haken er av, kan topp 3 vises på nytt
    await side.locator('#tu-topp').click();
    assert.equal(await side.locator('#tu-pub').isChecked(), true);
    await tv.locator('#tv-topp.vis3').waitFor({ timeout: 20000 });
  }));

  // Alle turneringsformene lages i admin og spilles ferdig med det første navnet som vinner. Deltakerne ser dem, med forklaring.
  test(`turneringsformene på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.locator('.admin-nav [data-t="turn"]').dispatchEvent('click');
    await side.locator('#tu-new').waitFor({ timeout: VENT });
    const trykk = (s, i = 0) => side.evaluate(([s, i]) => document.querySelectorAll('#tu-view ' + s)[i].click(), [s, i]);
    const ny = async (type, antall) => {
      if (await side.locator('[data-tu="ny"]').count()) await side.locator('[data-tu="ny"]').click();
      await side.locator('#tu-navn').fill('Prøve ' + type);
      await side.locator('#tu-type').selectOption(type);
      await side.locator('#tu-names').fill(Array.from({ length: antall }, (_, i) => 'Lag ' + (i + 1)).join('\n'));
      await side.locator('#tu-shuffle').uncheck();
      await side.locator('#tu-new [type=submit]').click();
      await side.locator('#tu-view h3', { hasText: 'Prøve ' + type }).waitFor({ timeout: VENT });
    };
    // Kamper der begge er klare, og ingen har vunnet
    const spill = async (maks = 99) => { for (let i = 0; i < maks; i++) if (!await side.evaluate(() => { const m = [...document.querySelectorAll('#tu-view .b-match')].find(m => m.querySelectorAll('[data-m]').length === 2 && !m.querySelector('.win')); m?.querySelector('[data-m]').click(); return !!m; })) return; };
    const klar = () => side.locator('#tu-topp3 .hint', { hasText: 'Slå på' }).waitFor({ timeout: VENT });

    await side.locator('#tu-type').selectOption('dobbel');
    await side.locator('#tu-form summary').click();
    assert.match(await side.locator('#tu-form').innerText(), /Slik fungerer dobbel utslag[^]*tape to kamper/);

    await ny('dobbel', 5);
    await spill(); await klar();
    assert.equal(await side.locator('.b-champ').innerText(), 'Lag 1');
    await trykk('[data-m="f0"]', 1);
    assert.equal(await side.locator('[data-m="f1"]').count(), 2, 'Taper den ubeseirede finalen, skal det bli omkamp');
    await trykk('[data-m="f1"]', 1); await klar();
    assert.notEqual(await side.locator('.b-champ').innerText(), 'Lag 1');
    await trykk('#tu-pub');

    await ny('sluttspill', 6);
    for (const k of ['0-2', '0-4', '2-4', '1-3', '1-5']) await trykk(`[data-g="${k}"][data-v="${k === '2-4' ? 'u' : 'a'}"]`);
    await trykk('[data-g="3-5"][data-v="a"]');
    assert.equal(await side.locator('[data-lodd]').count(), 1, 'Lag 3 og Lag 5 står helt likt');
    await trykk('[data-q="0"][data-hvem="4"]');
    assert.equal(await side.locator('.tu-table .videre').count(), 4);
    await spill(); await klar();
    // Et nytt resultat i gruppa gir andre kamper i sluttspillet, og da må admin svare ja først
    await trykk('[data-g="2-4"][data-v="a"]');
    await side.locator('#modal:not(.hide)').waitFor({ timeout: VENT });
    await side.locator('#modal button.red').click();
    await side.waitForFunction(() => document.querySelector('#tu-view .b-champ').textContent === '–', null, { timeout: VENT });
    assert.match(await side.locator('.tu-slutt').innerText(), /Lag 3/);
    await trykk('#tu-pub');

    await side.locator('[data-tu="ny"]').click();
    await side.locator('#tu-type').selectOption('poeng'); await side.locator('#tu-runder').fill('2');
    await ny('poeng', 3);
    for (const [r, l] of [[10, 5, 0], [1, 8, 0]].entries()) {
      await side.locator(`[data-runde="${r}"]`).click();
      for (const [i, p] of l.entries()) await side.locator(`[data-poeng="p${r}-${i}"]`).fill(String(p));
      await side.locator(`[data-poeng="p${r}-2"]`).press('Tab');
    }
    await klar();
    assert.match((await side.locator('#tu-stilling tbody tr').first().innerText()).replace(/\s+/g, ' '), /^1 Lag 2 5 8 13/);
    await trykk('#tu-pub');

    await side.evaluate(() => { location.hash = '#turneringer'; });
    await vises(side, 'v-turneringer');
    await side.locator('#pub-tur .panel').nth(2).waitFor({ timeout: VENT });
    assert.equal(await side.locator('#former details').count(), 5);
    assert.equal(await side.locator('#former details > svg.form-bilde').count(), 5, 'Hver form skal ha et minibilde');
    const f = side.locator('#pub-tur details').first();
    await f.locator('summary').click();
    assert.match(await f.innerText(), /omkamp/);
  }));

  test(`trekning av en premie på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async () => { await AFK.api('dataSet', { kode: 'demo', key: 'premier', verdi: { liste: [{ id: 'g1', navn: 'Gavekort', kilde: 'hjul', vinner: '', vist: true }], trekning: null, melding: '' } }); });
    const tv = await side.context().newPage();
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    await side.locator('.admin-nav [data-t="prem"]').dispatchEvent('click');
    await side.locator('[data-p="g1"]').waitFor({ timeout: VENT });
    await side.locator('#w-spin').click();
    await tv.locator('#tv-wheel.won').waitFor({ timeout: 40000 });
    const d = await side.evaluate(async () => (await AFK.api('dataGet', { kode: 'demo', key: 'premier' })).verdi.liste[0]);
    assert.ok(d.vinner, 'Vinneren skal være lagret');
    assert.equal(d.vist, false, 'Haken skal slås av når trekningen er vist');
    await side.locator('#w-win:not(.hide)').waitFor({ timeout: 20000 });
    assert.equal(await side.locator('[data-p="g1"] [data-pf="vist"]').isChecked(), false);
    await forsvinner(side, tv, '#w-borte', '#tv-wheel');
  }));

  // Premieutdeling: storskjermen sier fra først, og viser så de valgte vinnerne én og én
  test(`premieutdeling på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    const p = (id, navn, vinner, kilde = 'egen') => ({ id, navn, kilde, vinner, vist: true });
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async liste => {
      await AFK.api('dataSet', { kode: 'demo', key: 'turneringer', verdi: [{ id: 'x1', navn: 'CS', type: 'utslag', names: ['Team Rocket', 'Team Blå'], res: { r0m0: 0 }, publisert: false }] });
      await AFK.api('dataSet', { kode: 'demo', key: 'premier', verdi: { liste, trekning: null, melding: '' } });
    }, [p('g1', 'Gavekort', 'Ola Nordmann'), p('g2', 'Mus', 'Sara Hansen'), p('g3', 'Pokal', 'Team Rocket', 't:x1:1'), p('g4', 'Uten vinner', '')]);
    await side.locator('.admin-nav [data-t="prem"]').dispatchEvent('click');
    await side.locator('[data-u="g1"]').waitFor({ timeout: VENT });
    assert.equal(await side.locator('[data-u]').count(), 3, 'Bare premier med vinner kan vises');
    await side.locator('[data-u="g2"]').uncheck();
    const tv = await side.context().newPage(), sier = x => tv.locator('#tv-usier', { hasText: x }).waitFor({ timeout: 20000 });
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    await side.locator('#u-snart').click();
    await sier('Først ut: Gavekort');
    const sendt = await tv.evaluate(async () => JSON.stringify((await AFK.hentAapent()).premier));
    assert.doesNotMatch(sendt, /Ola/, 'Vinneren skal ikke sendes til storskjermen før den vises');
    await side.locator('#u-neste').click();
    await sier('Og vinneren er');
    assert.equal(await tv.locator('#tv-unavn').isVisible(), false, 'Vinneren kom for tidlig');
    await tv.locator('#tv-utdel.apen').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-unavn').innerText(), 'Ola N.');
    assert.equal(await side.locator('#u-neste').isDisabled(), true, 'Neste skal vente til vinneren er vist');
    await side.locator('#u-neste:enabled', { hasText: 'Pokal' }).click({ timeout: 20000 });
    await sier('Og vinneren er');
    await tv.locator('#tv-utdel.apen').waitFor({ timeout: 20000 });
    assert.equal(await tv.locator('#tv-unavn').innerText(), 'Team Rocket', 'Lagnavn skal ikke kortes ned');
    await forsvinner(side, tv, '#u-borte', '#tv-utdel');
    assert.deepEqual(await side.evaluate(async () => (await AFK.api('dataGet', { kode: 'demo', key: 'premier' })).verdi.liste.map(x => !!x.delt)), [true, false, true, false]);
    // Kan tas bort før noen er vist
    await side.locator('[data-u="g2"]').check({ timeout: 20000 });
    await side.locator('#u-snart:enabled').click({ timeout: 20000 });
    await sier('Først ut: Mus');
    await side.locator('#u-skjul').click();
    await tv.locator('#tv-utdel').waitFor({ state: 'hidden', timeout: 20000 });
  }));

  // Beskjeden: står til den fjernes, eller forsvinner av seg selv når tiden er ute
  test(`beskjed på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.locator('.admin-nav [data-t="prem"]').dispatchEvent('click');
    await side.locator('#p-rows > *').first().waitFor({ timeout: VENT });
    const tv = await side.context().newPage(), status = x => side.locator('#p-mstatus', { hasText: x }).waitFor({ timeout: 5000 });
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    const sier = async x => { await tv.locator('#tv-msg', { hasText: x }).waitFor({ timeout: 20000 }); assert.equal(await tv.locator('#tv-msg').innerText(), x); };
    await side.locator('#p-melding').fill('Pizzaen er klar!');
    await side.locator('#p-msave').click();
    await status('til du fjerner den'); await sier('Pizzaen er klar!');
    const str = id => tv.evaluate(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize), id);
    assert.ok(await str('tv-msg') > 1.5 * await str('tv-name'), 'Beskjeden skal være det tydeligste i feltet');
    await side.locator('#p-melding').fill('Turneringen starter');
    await side.locator('#p-mtid').selectOption('5');
    await side.locator('#p-msave').click();
    await status('om 5 minutter'); await sier('Turneringen starter');
    // Klokka på begge stilles fem minutter fram
    for (const s of [side, tv]) await s.evaluate(() => { const n = Date.now; Date.now = () => n() + 301000; });
    await tv.locator('#tv-msg').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await tv.locator('#tv-hero.beskjed').count(), 0, 'Det gule feltet skal bort med beskjeden');
    await status('Tiden er ute');
    assert.equal(await side.locator('#p-melding').inputValue(), 'Turneringen starter', 'Teksten skal stå, så den kan vises igjen');
    await side.locator('#p-msave').click();
    await status('om 5 minutter'); await sier('Turneringen starter');
    await side.locator('#p-mclear').click();
    await tv.locator('#tv-msg').waitFor({ state: 'hidden', timeout: 20000 });
    await side.locator('#p-mstatus').waitFor({ state: 'hidden', timeout: 5000 });
  }));

  // Neste kamp, planlagte beskjeder, avstemning og nedtelling. Alt styres fra admin, og storskjermen følger med selv
  test(`nyhetene på storskjermen på ${enhet}`, () => medSide(enhet, { 'afk-kode': 'demo' }, async side => {
    const bilde = async (s, navn, valg) => { if (process.env.BILDER) { await s.waitForTimeout(1500); await (valg ? s.locator(valg) : s).screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-${navn}.png` }); } };
    await side.goto(base + '/?test=1#hjem');
    await Promise.all([side.waitForEvent('load'), side.locator('#test-fase').selectOption('mdag')]);
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async () => {
      const send = (key, verdi) => AFK.api('dataSet', { kode: 'demo', key, verdi });
      await send('turneringer', [{ id: 'x1', navn: 'Rocket League', type: 'utslag', names: ['Ola N.', 'Sara H.', 'Jonas B.', 'Emil J.'], res: {}, publisert: true }]);
      await send('premier', { liste: [{ id: 'g1', navn: 'Gavekort', kilde: 'egen', vinner: 'Nora', vist: true }], trekning: null, melding: '' });
    });
    const tv = await side.context().newPage();
    await tv.goto(base + '/?test=1&skjerm=' + await side.evaluate(() => AFK.S.adm.skjermKode) + '#skjerm');
    const fane = t => side.locator(`.admin-nav [data-t="${t}"]`).dispatchEvent('click'), tekst = async id => (await tv.locator(id).innerText()).replace(/\s+/g, ' ').trim();

    // Neste kamp: forslaget er de to første kampene. Når resultatet kommer, faller kampen bort, og de som sto klare, er de neste
    await fane('turn');
    await side.locator('#tu-rop').click();
    await tv.locator('#tv-rop:not(.hide)').waitFor({ timeout: 20000 });
    assert.equal(await tekst('#tv-rinn'), 'Spiller nå Ola N. mot Sara H. Gjør dere klare Jonas B. mot Emil J.');
    await bilde(tv, 'neste-kamp-storskjerm'); await bilde(side, 'neste-kamp-admin', '#tu-view .topp3-boks:has(#tu-rop)');
    await tv.evaluate(() => { const n = Date.now; Date.now = () => n() + 20000; }); // rotasjonen går fortere
    await side.locator('#tu-view [data-m="r0m0"]').first().click();
    assert.equal(await side.locator('[data-rop="naa"][aria-pressed="true"]').getAttribute('data-k'), 'r0m1');
    await tv.locator('#tv-rop.hide').waitFor({ state: 'attached', timeout: 40000 });
    await tv.locator('#tv-fit .rop-klar').waitFor({ timeout: 40000 });
    assert.equal(await tv.locator('#tv-fit .rop-naa').count(), 0, 'Kampen som er ferdig, skal bort');
    await side.locator('#tu-ropbort').click();
    await side.locator('#tu-ropbort').waitFor({ state: 'detached' });

    // Planlagt beskjed: kommer når tiden er inne, og en beskjed som vises etterpå, går foran
    await fane('prem');
    await side.locator('[data-p="g1"]').waitFor({ timeout: VENT });
    await side.locator('#f-plan summary').click();
    const legg = async (t, kl) => { await side.locator('#pl-tekst').fill(t); await side.locator('#pl-kl').fill(kl); await side.locator('#pl-lagre').click(); await side.locator('#pl-liste li', { hasText: t }).waitFor(); };
    await side.locator('#pl-tekst').fill('For sent'); await side.locator('#pl-kl').fill('10:00'); await side.locator('#pl-lagre').click();
    assert.match(await side.locator('#pl-msg').innerText(), /passert/);
    await legg('Maten er klar!', '17:33'); await legg('Nå er det kveldsmat', '21:00');
    assert.equal(await side.locator('#pl-liste li').count(), 2);
    await tv.waitForTimeout(9000);
    assert.ok(await tv.locator('#tv-msg').isHidden(), 'Beskjeden skal ikke komme før tiden');
    for (const s of [side, tv]) await s.evaluate(() => { const n = Date.now; Date.now = () => n() + 180000; });
    await tv.locator('#tv-msg', { hasText: 'Maten er klar!' }).waitFor({ timeout: 20000 });
    await side.locator('#pl-liste .naa', { hasText: 'Vises nå' }).waitFor({ timeout: 5000 });
    await bilde(tv, 'planlagt-storskjerm'); await bilde(side, 'planlagt-admin', '#f-plan');
    await side.locator('#p-melding').fill('Husk å drikke vann'); await side.locator('#p-msave').click();
    await tv.locator('#tv-msg', { hasText: 'Husk å drikke vann' }).waitFor({ timeout: 20000 });
    await side.locator('#p-mclear').click();
    await tv.locator('#tv-msg', { hasText: 'Maten er klar!' }).waitFor({ timeout: 20000 });
    // Det som er lagret, skal være likt når fanen hentes på nytt, og ikke ligge som en premie
    await tv.reload(); // klokka tilbake på begge
    await side.reload(); await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT }); await fane('prem');
    await side.locator('#pl-liste li').nth(1).waitFor({ state: 'attached', timeout: VENT });
    assert.equal(await side.locator('#p-rows .p-row').count(), 1);
    await side.locator('#f-plan summary').click();
    while (await side.locator('[data-pl="slett"]').count()) { const n = await side.locator('[data-pl="slett"]').count(); await side.locator('[data-pl="slett"]').first().click(); await side.locator('#mo-yes').click(); await side.waitForFunction(n => document.querySelectorAll('[data-pl="slett"]').length < n, n); }
    await tv.locator('#tv-msg').waitFor({ state: 'hidden', timeout: 20000 });

    // Nedtellingen
    await side.locator('#f-ned summary').click();
    await side.locator('#ne-min').fill('10'); await side.locator('#ne-start').click();
    await tv.locator('#tv-ned:not(.hide)').waitFor({ timeout: 20000 });
    assert.match(await tekst('#tv-ned'), /^Turneringen starter om (9|10):\d\d$/);
    await bilde(tv, 'nedtelling-storskjerm'); await bilde(side, 'nedtelling-admin', '#f-ned');
    await tv.evaluate(() => { const n = Date.now; Date.now = () => n() + 601000; });
    await tv.waitForFunction(() => document.getElementById('tv-ned').innerText.trim() === 'Turneringen starter nå!', null, { timeout: 5000 });
    await tv.evaluate(() => { const n = Date.now; Date.now = () => n() + 61000; });
    await tv.locator('#tv-ned').waitFor({ state: 'hidden', timeout: 5000 });
    await side.locator('#ne-stopp').click();

    // Avstemningen
    await side.locator('#f-avst summary').click();
    assert.ok(await side.locator('#as-vis').isDisabled(), 'Kan ikke vises når avstemningen er stengt');
    await fane('turn'); await side.locator('#f-stem summary').click(); await side.locator('#av-apen').check();
    await side.waitForFunction(() => AFK.S.avstemning, null, { timeout: VENT });
    await fane('prem'); await side.locator('#as-vis').click();
    await tv.locator('#tv-stem:not(.hide) li').first().waitFor({ timeout: 20000 });
    const stolpe = () => tv.evaluate(() => { const li = [...document.querySelectorAll('#tv-stemmer li')].find(x => x.textContent.startsWith('Brawlhalla')); return [+li.querySelector('.s em').textContent, +li.style.getPropertyValue('--nr')]; });
    const for_ = await stolpe(); await bilde(tv, 'avstemning-storskjerm'); await bilde(side, 'avstemning-admin', '#f-avst');
    await side.evaluate(async () => { for (const p of AFK.S.adm.deltakere.filter(AFK.erPameldt)) await AFK.api('stem', { id: p.id, s: ['g5'], t: ['g5'], f: '' }); });
    await tv.waitForFunction(n => [...document.querySelectorAll('#tv-stemmer li')].some(x => x.textContent.startsWith('Brawlhalla') && +x.querySelector('.s em').textContent > n), for_[0], { timeout: 20000 });
    assert.equal((await stolpe())[1], 0, 'Spillet med flest stemmer skal øverst');
    assert.equal(await tv.locator('#tv-jtext').innerText(), 'Skann og stem på spill!');
    await side.locator('#as-skjul').click();
    await tv.locator('#tv-stem').waitFor({ state: 'hidden', timeout: 20000 });
  }));

  test(`innloggingen til admin på ${enhet}`, () => medSide(enhet, {}, async side => {
    await side.goto(base + '/admin');
    await vises(side, 'v-admin');
    assert.equal(new URL(side.url()).pathname, '/admin');
  }));

  for (const [rolle, kode] of [['admin', 'demo'], ['redaktør', 'redaktor']])
    test(`alle fanene for ${rolle} på ${enhet}`, () => medSide(enhet, { 'afk-kode': kode }, async side => {
      await side.goto(base + '/admin');
      await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
      const faner = await side.$$eval('.admin-nav [data-t]', (l, red) => l.filter(b => red || !b.classList.contains('red-only')).map(b => b.dataset.t), rolle === 'redaktør');
      assert.ok(faner.length > 5, 'Fant ikke fanene i admin');
      for (const f of faner) {
        // På mobil ligger fanene i grupper, så knappen kan være skjult
        await side.locator(`.admin-nav [data-t="${f}"]`).dispatchEvent('click');
        await vises(side, 't-' + f);
      }
    }));

  test(`forsiden når LANet er over på ${enhet}`, async t => {
    const hopp = async (side, f) => {
      await side.goto(base + '/?test=1#hjem');
      await Promise.all([side.waitForEvent('load'), side.locator('#test-fase').selectOption(f)]);
      await vises(side, f[0] === 'm' ? 'v-min' : 'v-hjem');
      await side.evaluate(() => { location.hash = '#hjem'; });
      await vises(side, 'v-hjem');
    };
    const knapper = side => side.$$eval('nav.tiles a:not(.hide)', l => l.map(a => a.hash));
    await t.test('en som var med', () => medSide(enhet, {}, async side => {
      await hopp(side, 'metter');
      assert.equal(await side.locator('#h-title').textContent(), 'LANet er ferdig!');
      assert.deepEqual(await knapper(side), ['#info', '#hall'], 'Bare det som gjelder hele året');
      assert.equal(await side.locator('#h-cta').innerText(), 'Gi tilbakemelding');
      await side.locator('#h-cta').click();
      await side.locator('[name=ti-k][value="5"]').check();
      await side.locator('#ti-send').click();
      await side.locator('#ti-takk').waitFor();
      // Når svaret er sendt, spør ikke forsiden mer
      await side.evaluate(() => { location.hash = '#hjem'; });
      await vises(side, 'v-hjem');
      assert.ok(await side.locator('#h-cta').isHidden());
      assert.equal(await side.locator('#h-status').innerText(), 'Du har svart');
    }));
    await t.test('en som ikke var med', () => medSide(enhet, {}, async side => {
      await hopp(side, 'etter');
      assert.equal(await side.locator('#h-title').textContent(), 'LANet er ferdig!');
      assert.ok(await side.locator('#h-cta').isHidden() && await side.locator('#h-pill').isHidden());
      // Når neste LAN har fått dato, er alt tilbake
      await hopp(side, 'apen');
      assert.equal(await side.locator('#h-cta').getAttribute('href'), '#pamelding');
      assert.ok((await knapper(side)).includes('#deltakere'));
    }));
    await t.test('når neste LAN har fått dato', () => medSide(enhet, {}, async side => {
      await hopp(side, 'neste');
      assert.equal(await side.locator('#h-title').textContent(), 'LANet er ferdig!');
      assert.equal(await side.locator('#h-navn').textContent(), 'AFK LAN Høst 2026');
      assert.match(await side.locator('#h-neste').innerText(), /^Neste LAN blir \d/);
      assert.equal(await side.locator('#h-cta').getAttribute('href'), '#tilbakemelding');
      assert.ok(await side.locator('#h-neste-cta').isHidden());
      assert.deepEqual(await knapper(side), ['#info', '#hall']);
      // Åpner påmeldingen i de tre ukene, kan man fortsatt melde seg på fra forsiden
      await hopp(side, 'nesteapen');
      assert.ok(await side.locator('#h-cta').isVisible());
      assert.deepEqual(await knapper(side), ['#info', '#min', '#foreldre', '#hall']);
      await side.locator('#h-neste-cta').click();
      await side.locator('#reg').waitFor();
    }));
    await t.test('etter tre uker', () => medSide(enhet, {}, async side => {
      await hopp(side, 'lenge');
      assert.equal(await side.locator('#h-title').textContent(), 'Klar for neste LAN?');
      assert.ok(await side.locator('#h-card').isHidden());
      // Grensen er 21 dager etter siste dag, som i Code.gs
      const er = n => side.evaluate(n => { const d = new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' }); AFK.S.ev.fra = AFK.S.ev.til = d; return !!AFK.ferdigLan(); }, n);
      assert.deepEqual([await er(1), await er(21), await er(22)], [true, true, false]);
    }));
    await t.test('når en admin har avsluttet LANet', () => medSide(enhet, {}, async side => {
      await hopp(side, 'metter');
      await side.evaluate(() => AFK.api('avslutt', { kode: 'demo', vinnere: [] }));
      await side.reload();
      await vises(side, 'v-hjem');
      assert.equal(await side.locator('#h-navn').textContent(), 'AFK LAN Vår 2027');
      assert.equal(await side.locator('#h-cta').innerText(), 'Gi tilbakemelding');
    }));
  });

  // Mat: antallet fra påmeldingen gir handlelista, det lagres sammen med pengeoversikten, og mengdene følger med til neste LAN
  test(`mat og handleliste på ${enhet}`, () => medSide(enhet, {}, async side => {
    const bilde = async (navn, valg) => { if (process.env.BILDER) { await side.waitForTimeout(400); await (valg ? side.locator(valg) : side).screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-${navn}.png` }); } };
    const fane = t => side.locator(`.admin-nav [data-t="${t}"]`).dispatchEvent('click'), tekst = async v => (await side.locator(v).innerText()).replace(/\s+/g, ' ').trim();
    const vare = id => tekst(`.vare:has(#ma-k-${id})`), lagret = async f => { for (let i = 0; i < 50; i++) { if (f(await side.evaluate(async () => (await AFK.api('dataGet', { kode: 'demo', key: 'budsjett' })).verdi) || {})) return; await side.waitForTimeout(200); } assert.fail('Ikke lagret: ' + f); };
    const vis = async v => { const k = side.locator(`#t-mat [data-vis="${v}"]`); await side.waitForFunction(() => !document.querySelector('#t-mat .penger').inert && document.getElementById('ma-ant').textContent); if (await k.isVisible()) await k.click(); }; // på PC vises menyen og lista sammen
    const apne = async () => { await side.reload(); await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT }); await fane('mat'); await vis('liste'); await side.locator('#ma-k-storpizza').waitFor(); };
    side.setDefaultTimeout(VENT);
    await side.goto(base + '/?test=1#admin');
    await side.waitForFunction(() => window.AFK?.S.adm, null, { timeout: VENT });
    await side.evaluate(async () => { // 40 påmeldte: 3 av de 5 i eksemplet har betalt, og 32 av de 35 nye
      for (let i = 0; i < 35; i++) await AFK.api('adminRegister', { kode: 'demo', data: { navn: 'Test ' + i, alder: '18+', tlf: '', utstyr: 'PC', fnavn: '', ftlf: '', info: i === 1 ? 'Har cøliaki' : i === 2 ? 'Tåler ikke laktose eller gluten' : '', betalt: i > 2 } });
    });
    await apne();
    assert.match(await vare('storpizza'), /12 pizzaer/); // (40 − 2) ÷ 3,5 + 5 %
    assert.match(await vare('gfpizza'), /2 pizzaer/);
    await bilde('6-liste', '#t-mat'); await vis('plan');
    assert.equal(await tekst('#ma-ant'), '40'); assert.equal(await tekst('#ma-delt-t'), '35 har betalt, 5 har ikke betalt');
    assert.equal(await side.locator('#ma-gluten').inputValue(), '2'); assert.equal(await side.locator('#ma-laktose').inputValue(), '1');
    assert.match(await side.locator('#shop').inputValue(), /35 påmeldt[\s\S]*cøliaki/, 'Handlehjelp skal være med');
    // Det som går til dem som ikke har betalt, og at delene blir summen
    const tab = await side.$$eval('#ma-fordel tr', l => l.map(r => [...r.cells].map(c => c.textContent.replace(/[^\dA-Za-zÅåø ]/g, '').trim())));
    assert.deepEqual(tab.map(r => r.slice(0, 2)), [['Har betalt', '35'], ['Har ikke betalt', '5'], ['Til sammen', '40']]);
    const n = tab.map(r => +r[2].replace(/\D/g, '')); assert.ok(Math.abs(n[0] + n[1] - n[2]) <= 2 && Math.abs(n[1] - n[2] / 8) <= 2, JSON.stringify(tab));
    await bilde('1-topp'); await bilde('0-hele', '#t-mat');

    // Kjøpt, og så kommer det flere
    await vis('liste'); await side.locator('#ma-k-storpizza').check(); await vis('plan');
    await side.locator('#ma-minst').fill('50');
    assert.equal(await tekst('#ma-ant'), '50'); assert.match(await tekst('#ma-fordel'), /Ikke meldt seg på ennå 10/);
    await vis('liste'); assert.match(await vare('storpizza'), /Dere har 12\. Kjøp 3 til/); await bilde('7-mer', '.vare:has(#ma-k-storpizza)'); await vis('plan');
    await side.locator('#ma-minst').fill('');
    assert.ok(await side.locator('#ma-k-storpizza').isChecked());

    // Mengde, egen rett med egen vare, og noe annet på lista
    await side.locator('#ma-d-fre summary').click();
    await side.locator('#ma-i-fre-kjott').fill('200');
    await bilde('2-mengde', '#ma-meny .panel:has(#ma-d-fre)');
    await side.locator('#ma-m-sonM').selectOption('egen_sonM');
    await side.locator('#ma-rn-sonM').fill('Lasagne');
    for (const [k, v] of [['navn', 'Lasagne <b>'], ['per', '300'], ['pk', '1500'], ['pris', '90']]) await side.locator(`#ma-d-sonM [name=${k}]`).fill(v);
    await side.locator('#ma-d-sonM [name=enhet]').selectOption('g');
    await bilde('3-egen-rett', '#ma-meny .panel:has(#ma-d-sonM)');
    await side.locator('#ma-d-sonM .ny-vare button').click();
    await vis('liste'); assert.match(await vare('kjott'), /21 pakker/); // 40 × 200 g + 5 % = 8,4 kg
    assert.match(await tekst('#ma-liste'), /Lasagne <b> Trenger 12,6 kg 9 pakker ca\. 810 kr/);
    await side.locator('#ma-ny-t').fill('Kaffefilter'); await side.locator('#ma-ny button').click();
    await side.locator('#ma-liste [data-hvem="Drikke"]').fill('Kari');
    await lagret(d => d.plan?.hvem.Drikke === "Kari" && d.plan.ekstra.length === 1);

    // Endre og fjerne varer som sto der fra før, både på lista og i en rett, og ta dem tilbake
    await side.locator('#ma-e-chips').click(); const skjema = side.locator('#ma-red');
    await skjema.locator('[name=navn]').fill('Popcorn'); await skjema.locator('[name=antall]').fill('3'); await skjema.locator('[name=pris]').fill('20');
    await side.evaluate(() => AFK_MAT.render()); // en ny påmelding skal ikke tømme skjemaet
    assert.equal(await skjema.locator('[name=navn]').inputValue(), 'Popcorn');
    await bilde('8-endre', '#ma-liste .panel:has(#ma-red)'); await skjema.locator('[type=submit]').click();
    assert.match(await vare('chips'), /Popcorn.*Utregnet: 7 3 poser ca\. 60 kr/); // 40 × 40 g + 5 % = 1,68 kg
    await side.locator('#ma-e-sekk').click(); await side.locator('#ma-red [data-ut]').click();
    await side.locator('#ma-e-serv').click(); await side.locator('#ma-red [data-ut]').click();
    assert.equal(await side.locator('#ma-k-sekk').count(), 0); await bilde('9-fjernet', '#ma-liste .panel:has(.fjernet)');
    await side.locator('#ma-liste [data-tilbake="serv"]').click(); assert.equal(await side.locator('#ma-k-serv').count(), 1);
    await side.locator('#ma-liste .rad:has([data-ekstra]) [data-endre]').click(); await side.locator('#ma-red [name=navn]').fill('Kaffefilter nr. 4'); await side.locator('#ma-red [type=submit]').click();
    await vis('plan'); await side.locator('#ma-meny [data-fjern="mais"]').click(); await side.locator('#ma-meny [data-fjern="agurk"]').click();
    await bilde('10-rett', '#ma-meny .panel:has(#ma-d-fre)');
    await side.locator('#ma-meny [data-tilbake="taco|agurk"]').click();
    await vis('liste'); assert.equal(await side.locator('#ma-k-mais').count(), 0); assert.equal(await side.locator('#ma-k-agurk').count(), 1);
    await lagret(d => d.plan?.fast.chips === 3 && d.plan.om.chips.navn === 'Popcorn' && d.plan.borte.sekk && !d.plan.borte.serv && d.plan.borte['taco|mais'] && !d.plan.borte['taco|agurk']);

    // Pengeoversikten ligger på samme sted, og skal ikke slette menyen
    await fane('pam'); await side.locator('#g-hent-mat').click();
    await side.waitForFunction(() => +document.getElementById('g-mat').value > 5000, null, { timeout: VENT });
    await side.locator('#budget button.red[type=submit]').first().click();
    await lagret(d => d.mat > 5000 && d.plan?.per.taco.kjott === 200);
    await apne();
    assert.match(await vare('kjott'), /21 pakker/); assert.ok(await side.locator('#ma-k-storpizza').isChecked());
    assert.match(await tekst('#ma-liste'), /Kaffefilter nr\. 4/); assert.match(await vare('chips'), /Popcorn/); assert.equal(await side.locator('#ma-k-sekk').count() + await side.locator('#ma-k-mais').count(), 0); assert.equal(await side.locator('#ma-liste [data-hvem="Drikke"]').inputValue(), 'Kari');
    await side.locator('#t-mat [data-sort="rett"]').click(); assert.match(await tekst('#ma-liste'), /Brukes til flere måltider/);
    await side.locator('#t-mat [data-sort="hylle"]').click();
    assert.ok(await side.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Siden er for bred');

    // Etter LANet: 11 av 21 pakker kjøttdeig til overs gir 100 g per person, og brusen tok slutt
    await side.locator('#t-mat [data-vis="etter"]').click();
    await side.locator('#ma-r-kjott').fill('11'); await side.locator('#ma-t-brus').check();
    assert.match(await tekst('#ma-ny-kjott'), /^100 g nå 200 g$/);
    await bilde('4-etter', '#ma-etter');
    await lagret(d => d.plan?.tomt.brus && d.plan.rest.kjott === 11);
    await fane('slutt'); await side.locator('#avslutt').click();
    await side.locator('#mo-yes').click();
    await side.waitForFunction(() => !AFK.S.adm.deltakere.length, null, { timeout: VENT });
    await fane('mat'); await side.locator('#ma-ingen').waitFor();
    await bilde('5-tom');
    await vis('plan'); await side.locator('#ma-minst').fill('40');
    assert.equal(await side.locator('#ma-i-fre-kjott').inputValue(), '100'); assert.equal(await side.locator('#ma-i-helg-brus').inputValue(), '0.862');
    assert.equal(await side.locator('#ma-rn-sonM').inputValue(), 'Lasagne');
    await vis('liste'); assert.ok(!await side.locator('#ma-k-storpizza').isChecked() && !/Kaffefilter/.test(await tekst('#ma-liste')), 'Avkrysningene gjelder bare ett LAN');
    assert.match(await vare('chips'), /Popcorn(?!.*Utregnet)/); assert.equal(await side.locator('#ma-k-sekk').count(), 0);
  }));

  // Kalenderknappen: riktig dato og sted, på forsiden og «Jeg er påmeldt», og borte når LANet er i gang eller over
  test(`legg i kalenderen på ${enhet}`, async t => {
    const KAL = ':is(#h-card .kal,#mi-kal):visible [data-kal]';
    const etter = s => new Date(Date.parse(s + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10).replace(/-/g, ''), uten = s => s.replace(/-/g, '');
    await t.test('innholdet', () => medSide(enhet, {}, async side => {
      await side.goto(base + '/?test=1#hjem'); await vises(side, 'v-hjem');
      await side.locator(KAL).click();
      const ev = await side.evaluate(() => AFK.S.ev), g = new URL(await side.locator('#kal-google').getAttribute('href')).searchParams;
      assert.equal(g.get('dates'), uten(ev.fra) + '/' + etter(ev.til)); assert.equal(g.get('text'), ev.navn); assert.equal(g.get('location'), ev.sted);
      if (process.env.BILDER) await side.screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-2-boks.png` });
      const [fil] = await Promise.all([side.waitForEvent('download'), side.locator('#kal-fil').click()]), ics = fs.readFileSync(await fil.path(), 'utf8');
      assert.equal(fil.suggestedFilename(), 'afk-lan.ics');
      assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics));
      for (const l of ['DTSTART;VALUE=DATE:' + uten(ev.fra), 'DTEND;VALUE=DATE:' + etter(ev.til), 'SUMMARY:' + ev.navn, 'LOCATION:' + ev.sted]) assert.ok(ics.includes('\r\n' + l + '\r\n'), 'Mangler ' + l);
      assert.equal(await side.locator('#kal').isVisible(), false);
      if (process.env.BILDER) await side.screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-1-forsiden.png` });
    }));
    await t.test('kommende LAN', () => medSide(enhet, {}, async side => {
      await side.goto(base + '/?test=1#hjem'); await vises(side, 'v-hjem');
      await side.evaluate(() => { AFK.S.lan.push({ id: 'k2', status: 'kommende', navn: 'AFK LAN Høst 2099', periode: '', fra: '2099-10-30', til: '2099-11-01', sted: 'Sletta', notat: '' }); AFK.render(); });
      const knapp = side.locator('#lan-kommende [data-kal]');
      assert.equal(await knapp.count(), 1, 'Bare LAN med dato skal ha knappen');
      await knapp.click();
      assert.match(await side.locator('#kal').innerText(), /AFK LAN Høst 2099\s+30\. oktober – 1\. november 2099 · Sletta/);
      const g = new URL(await side.locator('#kal-google').getAttribute('href')).searchParams;
      assert.deepEqual([g.get('text'), g.get('dates'), g.get('location')], ['AFK LAN Høst 2099', '20991030/20991102', 'Sletta']);
    }));
    await t.test('når den vises', () => medSide(enhet, {}, async side => {
      for (const [fase, antall] of [['mfor', 1], ['mdag', 0], ['metter', 0], ['nesteapen', 0]]) {
        await side.goto(base + '/?test=1#hjem');
        await Promise.all([side.waitForEvent('load'), side.locator('#test-fase').selectOption(fase)]);
        for (const s of ['min', 'hjem']) {
          await side.evaluate(s => { location.hash = '#' + s; }, s); await vises(side, 'v-' + s);
          // Er LANet over, viser forsiden kortet for det, men «Jeg er påmeldt» handler om neste LAN
          assert.equal(await side.locator(KAL).count(), fase === 'nesteapen' && s === 'min' ? 1 : antall, fase + ' ' + s);
          if (process.env.BILDER && fase === 'mfor') await side.screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-${s === 'min' ? '3-min' : '4-forsiden-pameldt'}.png` });
        }
      }
    }));
  });

  // Før LANet går QR-koden til påmeldingen, og mens det varer, til «Jeg er påmeldt»
  test(`QR-koden på storskjermen på ${enhet}`, () => medSide(enhet, {}, async side => {
    for (const [fase, tekst, til] of [['apen', /^Skann og meld deg på!$/, '#pamelding'], ['mdag', /^Skann og se program.*!$/, '#min'], ['mvask', /^Skann og se (vasken|hva du skal vaske).*!$/, '#min']]) {
      await side.goto(base + '/?test=1#hjem');
      await Promise.all([side.waitForEvent('load'), side.locator('#test-fase').selectOption(fase)]);
      await side.goto(base + '/?test=1&skjerm=' + await side.evaluate(async () => (await AFK.api('admin', { kode: 'demo' })).skjermKode) + '#skjerm');
      await side.locator('#tv-qr svg').waitFor({ timeout: VENT });
      assert.match(await side.locator('#tv-jtext').innerText(), tekst);
      assert.equal(new URL(await side.locator('#tv-qr').getAttribute('data-url')).hash, til);
      if (process.env.BILDER) await side.screenshot({ path: `${process.env.BILDER}/${enhet.toLowerCase()}-${fase}.png` });
    }
  }));

  test(`testsiden på ulike tidspunkt på ${enhet}`, () => medSide(enhet, {}, async side => {
    await side.goto(base + '/?test=1');
    const faser = await side.$$eval('#test-fase option:not([disabled])', l => l.map(o => o.value));
    assert.ok(faser.length > 5, 'Fant ikke tidspunktene på testsiden');
    for (const f of faser) {
      await side.goto(base + '/?test=1#hjem');
      await Promise.all([side.waitForEvent('load'), side.locator('#test-fase').selectOption(f)]);
      await vises(side, f[0] === 'm' ? 'v-min' : 'v-hjem');
      await side.evaluate(() => { location.hash = '#hjem'; });
      await vises(side, 'v-hjem');
    }
  }));
} });
