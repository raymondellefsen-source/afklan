# AFK LAN – nettside

Påmelding, deltakerliste og admin for AFK LAN.

- `docs/` – selve nettsiden (vanlig HTML/CSS/JS, publiseres med GitHub Pages)
- `docs/CNAME` – domenet siden ligger på, https://afklan.no. Slettes filen, flytter siden tilbake til github.io-adressen. DNS ligger hos Domeneshop
- `docs/app.js` – sidene for deltakere, og felles kode
- `docs/start.js` – det som må kjøres før siden tegnes. Vises siden inni en annen nettside, stopper den her. `docs/index.html` har en Content-Security-Policy som ikke tillater skript inni siden, så all kode må ligge i egne filer
- `docs/tools.js` – bordoppsett, turneringer, premier og storskjerm
- `docs/meldinger.js` – ferdige meldinger til Telegram. Banneret er `docs/banner.jpg` med overskrift og dato tegnet oppå i nettleseren
- `docs/admin.js` – skjemaene i admin, sjekkliste, pengeoversikt, utskrift, avslutning og erfaringer
- `docs/mer.js` – «Min side» (stemmer, turneringspåmelding og eget rom), siden for foreldre og nye, Hall of fame, anonym tilbakemelding, romlister og ansvarsområder. Alt er skjult til `Code.gs` er `VERSJON` 9 eller nyere, så siden virker som før til den nye koden er limt inn
- `docs/rediger.js` – redaktøren endrer tekster rett på siden. Alt med `data-text` i `docs/index.html` kan endres, og teksten i HTML-en er standardteksten. Nøkkelen skal aldri byttes, for den endrede teksten ligger under den i «tekster». `{pris}`, `{frist}`, `{lan}`, `{dato}` og `{sted}` byttes ut (`FYLL` i `docs/app.js`)
- `docs/spill.js` – påskeegg for admins. Hentes bare når noen er logget inn, og husker fremgangen i nettleseren (`afk-spill`). Fra `VERSJON` 7 av `Code.gs` lagres også spillernavn, fremgang og rekord i fanen «Kabelkaos» i regnearket. Løsningen står i filen
- `docs/404.html` – vises når adressen ikke finnes. Sender /Admin og /admin/ til /admin
- `docs/deling.jpg` – bildet i kortet når lenken deles. Adressen i `og:image` i `docs/index.html` må byttes hvis domenet endres
- `docs/app.webmanifest`, `docs/admin.webmanifest` og `docs/ikoner/` – siden som app på hjemskjermen. Legges den til fra `/admin`, åpner den i admin. Alle adresser er relative, så de følger domenet. Det er med vilje ingen service worker, så nye utgaver når fram (`sjekkUtgave()` i `docs/app.js`)
- `tester/` – åpner sidene i `docs/` i Chrome på mobil- og PC-størrelse, med eksempeldata. Se «Test og publisering»
- `docs/robots.txt` – lar søkemotorer lese siden. Hovedadressen (`canonical`) står i `docs/index.html` og må byttes hvis domenet endres
- `docs/config.js` – URL til Apps Script-nettappen. Tom = demomodus.
- `apps-script/Code.gs` – API som lagrer i Google-regnearket «AFK LAN – Påmeldinger (nettside)»

Oppsettet og admin-fanene følger xzklatring.no (repoet `xercize-klatring`), men med AFK LANs farger og uten poengføring.

## Admin
Adressen er https://afklan.no/admin. Gamle lenker med `#admin` virker fortsatt. `docs/admin.html` sender videre til siden, og `docs/start.js` viser `/admin` i adressefeltet. Deltakersiden skal ikke ha noen lenke dit. Det finnes to koder, og begge står i fanen «Innstillinger» i regnearket:
- `admin_kode` – LAN-Masters.
- `redaktor_kode` – bare redaktøren. `Code.gs` lager en tilfeldig kode første gang. Den gir i tillegg tilgang til fanene Nettsiden, Tilgang og Arkiv, Vipps-lenken og sletting av LAN som har vært.

`Code.gs` sjekker rollen selv (`BARE_REDAKTOR`, `REDAKTOR_FELT` og `krevRedaktor`). Klassen `red-only` på nettsiden er bare for oversiktens skyld. Skriv aldri kodene i repoet.

Når noen er logget inn, vises forsiden øverst på adminsiden, og deltakersidene får en linje tilbake til admin (`visning()` i `docs/app.js`). Andre ser ingen av delene.

«Husk meg» lagrer koden i nettleseren (`localStorage`) til man logger ut. Er koden byttet, glemmes den av seg selv.

Feil koder telles (`sjekkKode` i `Code.gs`). Nettlesere som har vært logget inn før, har en tilfeldig ID (`afk-enhet`) og sin egen teller, så ingen kan stenge LAN-Masters ute ved å gjette. «Logg ut» laster siden på nytt, så ingen opplysninger blir liggende.

## Påmeldt først når det er betalt
Et sendt skjema gir «Venter på betaling». Deltakeren er påmeldt når en admin krysser av «Betalt» (`erPameldt()` i `Code.gs` og `docs/app.js`). Er prisen 0, er alle påmeldt med en gang.
- Det åpne svaret har bare de påmeldte i `deltakere` og `antall`. `fullt` regner med dem som venter, så de holder av plassen.
- Ingen slettes av seg selv når fristen går ut.
- «Jeg har betalt» bekrefter ingenting. Fra `VERSJON` 12 lagres tidspunktet i kolonnen «Sier betalt» (`sagtBetalt()`), og admin ser hvor mange som venter på bekreftelse. Finner ikke admin pengene, tar «Fant ikke betalingen» bort trykket, og deltakeren kan trykke på nytt. Et trykk som ikke kom fram, sendes neste gang siden åpnes (`sendBetalt()`). Siden spør `meg` om betalingen er bekreftet (`sjekkMine()`).
- Stemming og turneringspåmelding krever at man er påmeldt.
- Meldingen til foresatte (`foresattMelding()`) kopieres av admin. Ingenting sendes automatisk.
- Dette krever `VERSJON` 10. Med eldre kode viser den åpne listen alle, og admin får beskjed om det under Deltakere.

## Varsel på Telegram
Når noen trykker «Jeg har betalt», sender `Code.gs` en melding med en Telegram-bot (`VERSJON` 12).
- Mottakerne velges under Neste LAN, «Varsel om betaling»: hovedansvarlig, ansvarlig for påmelding, kontaktperson og gruppa LAN-Masters. En mottaker kobles til med en engangslenke, og `Code.gs` finner chat-ID-en med `getUpdates`.
- Nøkkelen til boten og chat-ID-ene ligger i skriptegenskapene i Apps Script. De skal aldri i repoet, regnearket eller et svar til nettsiden. Bare redaktøren kan legge inn boten.
- Meldingen har bare fornavn og forbokstav. Ett varsel per påmelding, og høyst ti på ti minutter (`MAKS_VARSLER`).
- Feiler Telegram, lagres trykket likevel, og admin ser at varselet ikke kom fram.
- Når LANet avsluttes, fjernes personene, men ikke gruppa.
- Første gang må `godkjennTelegram` kjøres i Apps Script før den nye versjonen distribueres, så Google gir lov til å kontakte Telegram.

## Data
Regnearket har disse fanene:
- **Deltakere** – én rad per påmelding. Møtt, betalt og vask kan krysses av her eller på admin-siden.
- Påmeldingen: en åpningsdato fram i tid lagres alltid med `open` = JA, så den åpner av seg selv. «Åpne med en gang» setter datoen til i dag (`tilArk()` i `docs/admin.js`).
- Testsiden er samme side med `?test=1`. Den kontakter aldri Apps Script, men bruker eksempeldata og husker endringer i nettleseren (`localStorage`, `afk-test-v1`). Hver nettleser har sine egne testdata.
- Telegram-gruppa for ett LAN lagres som siste linje i `info` («Telegram-gruppe: https://t.me/…») og deles ut i `delInfo()` i `docs/app.js`. Den tømmes når LANet avsluttes.
- Telegram-navnet til kontaktpersonen for LANet ligger på linjen over («Telegram-kontakt: @navn», eller «ring» når nummeret bare skal ringes). For den generelle kontakten er det `gtg` og `gring` under `tekster`. Uten navn brukes `t.me/+nummer`, som bare virker når personen lar andre finne seg med nummeret.
- Navnet på den som er meldt på, huskes i nettleseren (`afk-mine`), så forsiden kan vise Vipps-lenken til man trykker «Jeg har betalt».
- Det åpne svaret fra forrige besøk (`afk-sist`) vises med en gang mens det nyeste hentes.
- Turneringer kan vises for alle, så påmeldte får korte navn (`forkort()` i `docs/tools.js`).
- Kontakt: den for ett LAN ligger i «Innstillinger» og tømmes når LANet avsluttes. Den generelle er e-post og info-gruppe i «Innstillinger» og navn og telefon (`gnavn`, `gtlf`) under `tekster` i «Data».
- **Innstillinger** – neste LAN, påmelding, kontaktinformasjon og de to kodene.
- **LAN** – tidligere og kommende LAN.
- **Data** – planer for kommende LAN, tekster på siden, hvilke meldinger som er delt, bordoppsett, turneringer, premier, sjekkliste, pengeoversikt og erfaringer (JSON, ikke rediger for hånd).
- Alt som skriver i regnearket, går gjennom `medLas()`, så to som endrer samtidig, ikke treffer feil rad.
- `dataGet` svarer med `rev`. Sendes den med i `dataSet`, og noen andre har lagret imens, svarer serveren med `konflikt`, og nettsiden slår sammen endringene (`slaSammen()` i `docs/tools.js`). Gjelder bordoppsett, turneringer og premier.
- Det åpne svaret mellomlagres i 30 sekunder. Endringer fra nettsiden vises med en gang, men det som skrives rett i regnearket, kan bruke et halvt minutt.
- Påmeldingen tar imot høyst 40 på ti minutter, 6 per mobilnummer og 200 totalt når `maks` er 0 (`sjekkSpam`).
- Sikkerhetskopier legges i papirkurven etter 30 dager (`ryddKopier`), og Drive sletter dem 30 dager senere.
- Knappene «Jeg er påmeldt» (`#min`, kalt «Min side» i koden) og «Jeg er foresatt» (`#foreldre`). Er noen meldt på fra enheten, viser forsiden det i stedet for å be dem melde seg på (`minStatus()` i `docs/app.js`).
- «Jeg er påmeldt» følger programmet dag for dag (`lanFase()` og `FASE` i `docs/mer.js`): før, under, siste dag fra tre timer før vasken, og etter. Vask og henting finnes på ord i programmet (`erVask`, `erHent`). Står det ikke vask siste dag, brukes den vanlige dagsvisningen. Tidene er norsk tid. Fasene kan prøves på testsiden med «Hopp til …».
- «Min side» har ingen innlogging. ID-en fra påmeldingen er nøkkelen, og den ligger bare i nettleseren til den påmeldte (`afk-mine`). På en ny enhet må fornavn og mobilnummer stemme (`finnMeg()`). ID-ene skal aldri være med i det åpne svaret.
- Det admin setter opp (`avstemning`, `turpam`, `romliste`) og det deltakerne svarer (`stemmer`, `turSvar`) ligger under hver sin nøkkel i «Data», så en admin som lagrer, aldri skriver over et svar.
- Ansvarsområdene (`ansvar`) gjelder ett LAN. Når det avsluttes, starter neste med de åtte standardområdene, og de forrige kan hentes fram igjen (`ansvarMal`).
- «Se ditt barn» på foreldresiden slår opp med barnets fornavn og mobilnummeret til den foresatte (`seBarn()`, `VERSJON` 11). Svaret er bare til å se på og har aldri ID, telefonnumre eller allergier. Feil forsøk telles sammen med `finnMeg()`, og bremsen sjekkes før oppslaget.
- **Skjult til man er påmeldt** (`VERSJON` 11): program, turneringer, premier, deltakerliste, Telegram-gruppa for LANet, oppmøte, soving, mat og henting. `?a=public` har det ikke med (`filtrer()`). `alt` gir hele svaret til den som har admin-koden, en ID som er påmeldt, eller navn og foresattes mobilnummer (`medTilgang()`, `nokkel()` i `docs/app.js`). Nye felt i `offentlig()` som bare påmeldte skal se, må tas bort i `filtrer()`.
- Hjulet før trekningen: admin trykker på «Vis hjulet på storskjermen» under Premier og storskjerm. Da lagres `trekning` uten vinner og med `widx: -1`, og storskjermen viser hjulet mens det venter (`tvVent()`). «Snurr hjulet» lagrer en vanlig trekning, og hjulet snurrer videre derfra. Hjulet tegnes bare på storskjermen. Admin får vinneren som tekst når det har stoppet. `forrige` er trekningen som sto der, og settes tilbake med «Ta bort hjulet». Krever ingen ny Code.gs.
- Premieutdeling: under Premier og storskjerm vises vinnere som er bestemt, én og én på storskjermen (`tvUtdel()`). Den lagres som `trekning` uten kandidater, med `widx` -2 (vinnerne kommer snart), -3 (vis vinneren, flere kommer) eller -4 (vis den siste). `valgt` og `delt` på premien er haken i lista og om vinneren er vist. Mellomrom i navnet sendes som «␣», fordi serveren ellers korter ned lagnavn. Krever ingen ny Code.gs.
- Beskjeden på storskjermen kan ha en slutt (`medSlutt()` og `beskjed()` i `docs/tools.js`). Den ligger bakerst i `melding` som «␞» og sekunder i base 36, fordi serveren bare sender teksten videre. Storskjermen tar beskjeden bort selv. `meldingMin` er valget i admin. Mens den vises, er feltet nederst gult med stor skrift (`.tv-hero.beskjed`).
- Planlagte beskjeder, nedtellingen og om avstemningen vises, ligger i `P.d.skjerm` i admin. De lagres som én rad i premielista uten navn, der `vinner` er «␞» og JSON med «␣» for mellomrom (`pakk()` og `pakkUt()` i `docs/tools.js`), fordi serveren bare slipper gjennom feltene den kjenner. Alt annet som leser premielista, må hoppe over raden uten navn. Krever ingen ny Code.gs.
  - Planlagte beskjeder har `tid` (ms) og `min`. Storskjermen viser dem selv når tiden er inne. Overlapper to beskjeder, vises den som startet sist (`beskjedNaa()`).
  - Nedtellingen vises i det gule feltet, og «… nå!» står i ett minutt etterpå (`NEDSLUTT`).
  - Avstemningen (`tvStem()`) tar plassen til turneringene og premievinnerne, og QR-koden går til `#min`. Den vises bare når «Stem på spill» er åpen.
- Neste kamp: `rop` på turneringen har kampene som spilles nå (`naa`) og de neste (`klar`). Oppropet fyller storskjermen i et halvt minutt (`tvRop()`), og står så blant bildene til resultatet er lagt inn (`ropt()`). Gjelder ikke «Poeng per runde», der alle spiller samtidig. Krever ingen ny Code.gs.
- QR-koden på storskjermen går til påmeldingen mens den er åpen. Mens LANet varer, går den til «Jeg er påmeldt» (`#min`), og teksten ved siden av følger programmet (`skjermQr()` i `docs/mer.js`).
- Nedtellingen i admin til bildet forsvinner (`visBorte()`) og storskjermen regner begge fra `tid` med `TVTID`, så de må endres samlet.
- Trekkes en premie på storskjermen, slås `vist` av på premien, så den ikke står under «Premievinnere» etterpå.
- Når topp 3 er vist, hopper storskjermen over turneringen (`tvSlides()`). Etter et minutt vises den heller ikke for deltakerne (`turSynlig()`), og admin slår av `publisert` (`ventFerdig()`).
- Turneringsformene ligger i `FORMER` i `docs/tools.js`, med navn, grenser og forklaringen man trykker seg inn på (i admin under valget, og på siden Turneringer). Alle resultatene ligger flatt i `res` på turneringen, så det krever ingen ny Code.gs:
  - `utslag`: `r0m0` (runde og kamp) er 0 eller 1 for den som vant. `gruppe`: `0-2` er `a`, `b` eller `u`.
  - `dobbel`: vinnertreet som utslag, «Andre sjanse» i `l0m0`, finalen i `f0` og omkampen i `f1` (`dobbel()`).
  - `sluttspill`: gruppene som `gruppe` og sluttspillet som `utslag`. Står noen helt likt om en plass videre, ligger valget til admin i `q0` for gruppe A (`gruppe()`).
  - `poeng`: `p0-3` er poengene til nummer 3 i første runde, og `runder` er antallet runder (`poengTab()`).
  - `endre()` fjerner resultater i kamper som får andre spillere når et tidligere resultat endres.
- Topp 3: admin trykker på «Vis topp 3 på storskjermen» i fanen Turnering. Da lagres `topp3: { id, tid }` på turneringen, og storskjermen viser 3., 2. og så 1. plass (`tvTopp()`). `hemmelig` skjuler vinneren på sidene til topp 3 er vist (`apenTur()`), men ikke i dataene som sendes. `bronse` er valgt 3. plass i utslag, ellers deles den. Alt ligger i turneringen, så det krever ingen ny Code.gs.
- Storskjermen henter `?a=skjerm` uten innlogging, men fra `VERSJON` 13 med en kode som ligger i lenken fra admin (`skjermKode()`). Koden huskes i nettleseren (`afk-skjerm`), tas bort fra adressefeltet og byttes når LANet avsluttes. Uten riktig kode er svaret som `?a=public`. Det svaret har program, turneringer og premier, men ikke deltakerlisten eller Telegram-lenken.
- «Finn meg» og «Se ditt barn»: nummeret må stemme helt, men én skrivefeil i fornavnet godtas, og to når det har minst seks bokstaver (`navnAvstand()`).
- Oppmøte, soving, mat og henting vises bare for påmeldte («Min side») og foresatte til påmeldte. Standardtekstene ligger i `PRAKTISK` i `Code.gs`, ikke i HTML-en, og det redaktøren endrer, ligger under `praktisk` i «Data». Testsiden har egne eksempeltekster. Rommet vises heller ikke før deltakeren er påmeldt.
- **Tilbakemeldinger** – anonyme svar etter LANet, uten navn og tidspunkt. Fra `VERSJON` 13 trengs en kode for å svare. Den er lik for alle, så svarene er fortsatt anonyme. De påmeldte får den av serveren, og den ligger i lenken i meldingen «Takk for denne gangen» (`tilbakeKode()`).
- **Arkiv** – deltakere fra avsluttede LAN, uten telefonnumre, foresatte og allergier.

## Test og publisering
`.github/workflows/test-og-publiser.yml` kjører `tester/sider.test.js` på hver pull request og hver endring på `main`. Den åpner alle deltakersidene, storskjermen, innloggingen, alle fanene i admin (begge rollene) og alle tidspunktene på testsiden. Stopper koden, mangler en fil, eller kommer en side ikke fram, blir testen rød.
- Er testen grønn på `main`, publiseres `docs/`. Er den rød, blir den forrige utgaven liggende.
- Dette krever at Settings > Pages > Source er «GitHub Actions». Med «Deploy from a branch» publiserer GitHub uten å vente på testen, og jobben `publiser` nøyer seg med en advarsel.
- Testen kontakter aldri Google eller den ekte siden, så feil i `Code.gs` oppdages ikke her.
- Lokalt: `npm --prefix tester ci`, så `npm --prefix tester test`. `CHROME` kan peke på en annen nettleser.
- Nye sider legges til i `SIDER`. Nye faner i admin blir med av seg selv.

## Når Code.gs endres
Øk `VERSJON` i `Code.gs`. Trenger nettsiden den nye koden, økes `SERVER` i `docs/app.js` til det samme. Da viser admin en beskjed til den nye koden er distribuert som «Ny versjon» i Apps Script.

## Ny server på Firebase (ikke i bruk ennå)
`functions/` svarer på de samme kallene som `Code.gs`, men lagrer i Firestore. Afklan.no bruker den gamle til `docs/config.js` og `connect-src` i `docs/index.html` peker på den nye. Oppsett, flytting og veien tilbake står i `firebase/oppsett.md`.
- `functions/src/server.js` – alle kallene. `lager.js` beskriver databasen, og `kopi.js` lager sikkerhetskopier og Excel-filen
- `firestore.rules` – ingen kan lese eller skrive rett i databasen. Alt går gjennom serveren
- `functions/test/likt.test.js` – sender de samme kallene til `Code.gs` og den nye serveren, og krever like svar. Endres reglene i den ene før flyttingen er ferdig, må de endres i den andre
- `firebase/bygg.js` – lager prøvesiden på `<prosjekt-ID>.web.app`: siden i `docs/`, koblet til den nye serveren, og `/flytt`
- `VERSJON` er 14 på Firebase. Da bytter admin ut tekstene som viser til regnearket (`data-fb` i `docs/index.html`)
- `npm run test:server` kjører testene (Java 25 og `firebase-tools` 16). `npm start` åpner alt på http://localhost:5000

## Sette opp Apps Script
1. Åpne regnearket > Utvidelser > Apps Script.
2. Lim inn `apps-script/Code.gs`, lagre.
3. Distribuer > Ny distribusjon > Nettapp. Kjør som: Meg. Tilgang: Alle.
4. Lim URL-en (slutter på /exec) inn i `docs/config.js`.
