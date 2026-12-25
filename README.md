# AFK LAN – nettside

Påmelding, deltakerliste og admin for AFK LAN.

- `docs/` – selve nettsiden (vanlig HTML/CSS/JS, publiseres med GitHub Pages)
- `docs/app.js` – sidene for deltakere, og felles kode
- `docs/tools.js` – bordoppsett, turneringer, premier og storskjerm
- `docs/admin.js` – skjemaene i admin, sjekkliste, pengeoversikt, utskrift, avslutning og erfaringer
- `docs/config.js` – URL til Apps Script-nettappen. Tom = demomodus.
- `apps-script/Code.gs` – API som lagrer i Google-regnearket «AFK LAN – Påmeldinger (nettside)»

Oppsettet og admin-fanene følger xzklatring.no (repoet `xercize-klatring`), men med AFK LANs farger og uten poengføring.

## Data
Regnearket har disse fanene:
- **Deltakere** – én rad per påmelding. Møtt, betalt og vask kan krysses av her eller på admin-siden.
- **Innstillinger** – neste LAN, påmelding, kontaktinformasjon og admin-koden.
- **LAN** – tidligere og kommende LAN.
- **Data** – bordoppsett, turneringer, premier, sjekkliste, pengeoversikt og erfaringer (JSON, ikke rediger for hånd).
- **Arkiv** – deltakere fra avsluttede LAN, uten telefonnumre, foresatte og allergier.

## Når Code.gs endres
Øk `VERSJON` i `Code.gs` og `SERVER` i `docs/app.js` sammen. Da viser admin en beskjed til den nye koden er distribuert som «Ny versjon» i Apps Script.

## Sette opp Apps Script
1. Åpne regnearket > Utvidelser > Apps Script.
2. Lim inn `apps-script/Code.gs`, lagre.
3. Distribuer > Ny distribusjon > Nettapp. Kjør som: Meg. Tilgang: Alle.
4. Lim URL-en (slutter på /exec) inn i `docs/config.js`.
