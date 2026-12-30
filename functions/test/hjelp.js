'use strict';
// Felles oppsett for testene. De kjøres mot databasen på egen maskin (emulatoren), aldri mot ekte data.
const { initializeApp, getApps } = require('firebase-admin/app');
if (!process.env.FIRESTORE_EMULATOR_HOST) throw Error('Testene må kjøres med emulatoren: npm test i rotmappen.');
const PROSJEKT = process.env.GCLOUD_PROJECT || 'demo-afklan';
if (!getApps().length) initializeApp({ projectId: PROSJEKT });
const { behandle, klargjor, DATA_NOKLER, tellere } = require('../src/server');
const { Lager } = require('../src/lager');
const { idag } = require('../src/tid');

const START = { navn: 'AFK LAN Vår', sted: 'Dal Gård', pris: '300', open: 'JA', admin_kode: 'admin-kode', redaktor_kode: 'redaktor-kode' };
const dag = n => new Date(Date.parse(idag() + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** En tom database med innstillingene over. */
async function nyServer(innstillinger = START) {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROSJEKT}/databases/(default)/documents`, { method: 'DELETE' });
  tellere.clear();
  const lager = new Lager(DATA_NOKLER, klargjor);
  await lager.lan.doc('innstillinger').set(innstillinger);
  const kall = b => behandle(lager, JSON.parse(JSON.stringify(b)));
  return Object.assign(kall, { lager, admin: (a, x) => kall({ a, kode: START.admin_kode, v: 13, ...x }), red: (a, x) => kall({ a, kode: START.redaktor_kode, v: 13, ...x }) });
}

const person = (navn, tlf, x = {}) => ({ navn, tlf, alder: '18+', utstyr: 'PC', camp: true, regler: true, vask: true, ...x });
const barn = (navn, tlf, ftlf, x = {}) => person(navn, tlf, { alder: 'Under 18', fnavn: 'Forelder til ' + navn, ftlf, ...x });

module.exports = { nyServer, person, barn, dag, START, PROSJEKT };
