'use strict';
// Lager public/ til prøvesiden på Firebase: den samme siden som i docs/, men koblet til den nye serveren, og med flytteverktøyet.
// afklan.no publiseres fortsatt fra docs/ og påvirkes ikke.
const fs = require('node:fs');
const path = require('node:path');
const rot = path.join(__dirname, '..'), ut = path.join(rot, 'public');
fs.rmSync(ut, { recursive: true, force: true });
fs.cpSync(path.join(rot, 'docs'), ut, { recursive: true });
fs.rmSync(path.join(ut, 'CNAME'), { force: true });
const gammel = fs.readFileSync(path.join(rot, 'docs', 'config.js'), 'utf8').match(/https:\/\/script\.google\.com\/[^"]+/);
fs.writeFileSync(path.join(ut, 'config.js'), 'window.AFK_API_URL = "/api";\n');
for (const f of ['flytt.html', 'flytt.js']) fs.copyFileSync(path.join(__dirname, f), path.join(ut, f));
fs.writeFileSync(path.join(ut, 'flytt-fra.js'), 'window.AFK_GAMMEL = ' + JSON.stringify(gammel ? gammel[0] : '') + ';\n');
