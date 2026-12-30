# Flytte AFK LAN til Firebase

Dagens side går som før hele veien til steg 3. Nøkler og koder skal aldri i repoet, i en chat eller i e-post.

## 1. Sett opp Firebase (Raymond, på PC, som på klatresiden)

1. [Firebase-konsollen](https://console.firebase.google.com/): nytt prosjekt, for eksempel «AFK LAN». Eget prosjekt, ikke det til klatresiden: opplysningene holdes hver for seg, og gratisgrensene gjelder per prosjekt. Slå av Google Analytics. Noter prosjekt-ID-en.
2. «Upgrade» nederst til venstre → Blaze. Velg betalingskontoen fra klatresiden. Legg inn et budsjettvarsel på 50 kr. Varselet sender e-post, men stopper ikke bruken.
3. Build → Firestore Database → Create database: Standard, **europe-west1 (Belgium)**, produksjonsmodus. Plasseringen kan ikke endres senere.
4. Prosjektinnstillinger → General → Your apps → `</>`. Kall den «Nettside», og kryss av for Firebase Hosting.
5. Prosjektinnstillinger → Service accounts → Generate new private key.
6. [IAM i Google Cloud](https://console.cloud.google.com/iam-admin/iam): kontoen som begynner på `firebase-adminsdk` får rollene **Editor**, **Firebase Admin**, **Cloud Functions Admin** og **Cloud Run Admin**.
7. GitHub-repoet `afklan` → Settings → Secrets and variables → Actions: hemmeligheten `FIREBASE_SERVICE_ACCOUNT` (alt innholdet i filen fra punkt 5) og variabelen `FIREBASE_PROJECT_ID`. Slett filen etterpå.

Neste publisering fra `main` legger ut prøvesiden på `https://<prosjekt-ID>.web.app`. Afklan.no endres ikke.

## 2. Prøv

- Åpne prøvesiden én gang. Da lages redaktørkoden. Den står i Firebase: Firestore Database → `lan` → `innstillinger` → `redaktor_kode`.
- Åpne `/flytt` på prøvesiden, skriv inn begge redaktørkodene, trykk «Sammenlign» og så «Flytt». Arket endres ikke, og dette kan gjøres så mange ganger man vil.
- Prøv påmelding, admin og storskjerm. Alt som gjøres her, byttes ut ved neste «Flytt».
- Legg inn Telegram-boten under «Varsel om betaling», og send en prøve. En bot kan bare være koblet ett sted om gangen.

## 3. Bytt over (utenom tiden påmeldingen er åpen)

1. Trykk «Flytt» en siste gang. Alt må stå som «✓ likt».
2. Endre `docs/config.js` til `https://europe-west1-<prosjekt-ID>.cloudfunctions.net/api`, og legg `https://europe-west1-<prosjekt-ID>.cloudfunctions.net` til i `connect-src` i `docs/index.html`. `VERSJON`/`SERVER` trenger ingen endring.
3. Steng påmeldingen i det gamle arket (`open` = NEI), så en gammel fane ikke kan melde noen på der.
4. Alle i admin logger inn på nytt med redaktørkoden fra Firebase eller den samme admin-koden som før.

## Veien tilbake

Endre `docs/config.js` tilbake til `script.google.com`-adressen, og sett `open` = JA i arket. Det tar noen minutter å publisere. Det som er lagret i Firebase etter byttet, ligger ikke i arket og må legges inn for hånd (last ned kopien som Excel). Derfor bør byttet skje før påmeldingen åpner. Arket og Apps Script beholdes minst til LANet er over.
