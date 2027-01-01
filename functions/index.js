'use strict';
// Inngangen til serveren. Nettsiden sender de samme kallene som til Apps Script: GET ?a=public, eller POST { a, ... } som tekst.
const { initializeApp } = require('firebase-admin/app');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { behandle, dagligJobb, klargjor, DATA_NOKLER } = require('./src/server');
const { Lager } = require('./src/lager');

initializeApp();
let lager;
const mittLager = () => (lager ||= new Lager(DATA_NOKLER, klargjor));

exports.api = onRequest({
  region: 'europe-west1',
  invoker: 'public',
  memory: '512MiB',
  concurrency: 80,
  maxInstances: 1, // tak på kostnaden, og tellerne mot gjetting ligger i minnet (server.js)
  timeoutSeconds: 60
}, async (req, res) => {
  // Siden ligger på et annet domene. Det finnes ingen innlogging i informasjonskapsler, så dette gir ingen tilgang i seg selv
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  let b;
  if (req.method === 'GET') b = { a: req.query.a === 'skjerm' ? 'skjerm' : req.query.a == null || req.query.a === 'public' ? 'public' : 'ukjent-get', k: req.query.k };
  else if (req.method === 'POST') { try { b = JSON.parse(req.rawBody.toString('utf8')); } catch (e) { return res.json({ feil: 'Ugyldig forespørsel' }); } }
  else return res.status(405).json({ feil: 'Ugyldig forespørsel' });
  if (b && b.a === 'ukjent-get') return res.json({ feil: 'Ukjent handling' });
  res.json(await behandle(mittLager(), b));
});

// Går hvert tiende minutt. Kallet til api gjør at serveren alltid er våken, så den første som åpner siden, slipper å vente på at den starter.
exports.jobb = onSchedule({ schedule: 'every 10 minutes', timeZone: 'Europe/Oslo', region: 'europe-west1', maxInstances: 1, timeoutSeconds: 120 }, async () => {
  try { await dagligJobb(mittLager()); } catch (e) { console.error('Den daglige jobben feilet', e.message); }
  try { await fetch('https://europe-west1-' + process.env.GCLOUD_PROJECT + '.cloudfunctions.net/api?a=public'); } catch (e) { console.error('Fikk ikke vekket serveren', e.message); }
});
