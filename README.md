# AFK LAN – nettside

Påmelding, deltakerliste og admin for AFK LAN.

- `site/` – selve nettsiden (vanlig HTML/CSS/JS, publiseres med GitHub Pages)
- `site/config.js` – URL til Apps Script-nettappen. Tom = demomodus.
- `apps-script/Code.gs` – API som lagrer i Google-regnearket «AFK LAN – Påmeldinger (nettside)»

## Data
Regnearket har to faner:
- **Deltakere** – én rad per påmelding. Betalt / Vask godkjent kan krysses av her eller på admin-siden.
- **Innstillinger** – dato, pris, frist, Vipps-lenke, åpen/stengt og admin-koden.

## Sette opp Apps Script
1. Åpne regnearket > Utvidelser > Apps Script.
2. Lim inn `apps-script/Code.gs`, lagre.
3. Distribuer > Ny distribusjon > Nettapp. Kjør som: Meg. Tilgang: Alle.
4. Lim URL-en (slutter på /exec) inn i `site/config.js`.
