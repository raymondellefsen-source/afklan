'use strict';
// All lesing og skriving mot Firestore går gjennom denne filen. Hele databasen er liten nok til å ligge i minnet:
//
// lan/innstillinger   neste LAN, kontaktinformasjon og de to kodene (admin_kode, redaktor_kode)
// lan/deltakere       { liste: [påmeldingene] }
// lan/lan             { liste: [tidligere og kommende LAN] }
// lan/tilbake         { liste: [anonyme svar] }
// lan/spill           { liste: [Kabelkaos] }
// lan/egenskaper      Telegram-nøkkelen, koden til storskjermen og annet som aldri er med i kopier eller sendes til nettsiden
// lan/versjon         { n } øker hver gang noe lagres, så serveren vet om det den husker er nytt nok
// lan/besok           { «2027-02-01»: { b: besøk, s: sidevisninger } }
// lan/jobb            når den daglige jobben sist gikk
// data/{nøkkel}       { json } bordoppsett, turneringer, stemmer, romlister og så videre (DATA_NOKLER i server.js)
// arkiv/{LAN-ID}      deltakere fra avsluttede LAN, uten telefonnumre, foresatte og allergier
// kopier/{id}         sikkerhetskopier (se kopi.js)
//
// Retter man noe rett i Firebase-konsollen, kan det ta fem minutter før siden viser det.
const { getFirestore } = require('firebase-admin/firestore');

const LISTER = ['deltakere', 'lan', 'tilbake', 'spill'];
const DOK = ['innstillinger', 'egenskaper', ...LISTER];
const HUSK_MS = 5 * 60000;

class Lager {
  /** nokler: alle nøklene i «data». klargjor(T): lager det som må finnes, og kjøres før alt annet. */
  constructor(nokler, klargjor) {
    this.db = getFirestore();
    this.nokler = nokler;
    this.klargjor = klargjor;
    this.lan = this.db.collection('lan');
    this.arkiv = this.db.collection('arkiv');
    this.kopier = this.db.collection('kopier');
    this.husket = null; // { T, n, lest, sjekket }
    this.ko = Promise.resolve();
  }

  async hentAlt(tx) {
    const refs = [this.lan.doc('versjon'), ...DOK.map(k => this.lan.doc(k)), ...this.nokler.map(k => this.db.collection('data').doc(k))];
    const [v, ...d] = await (tx || this.db).getAll(...refs);
    const T = { data: {} };
    DOK.forEach((k, i) => { T[k] = LISTER.includes(k) ? d[i].get('liste') || [] : d[i].data() || {}; });
    this.nokler.forEach((k, i) => { const j = d[DOK.length + i].get('json'); if (j) T.data[k] = j; });
    return { T, n: v.get('n') || 0 };
  }

  husk(T, n) {
    if (!this.husket || n >= this.husket.n) this.husket = { T, n, lest: Date.now(), sjekket: Date.now() };
  }

  /**
   * Alt i databasen, til å lese. Egen kopi for hvert kall, så ingen kan endre det andre ser.
   * alder: så mange millisekunder kan det gå uten å sjekke om en annen server har lagret noe. Google kan starte en ekstra en liten stund.
   */
  async les(alder = 0) {
    const h = this.husket, naa = Date.now();
    let fersk = h && naa - h.lest < HUSK_MS;
    if (fersk && naa - h.sjekket >= alder) {
      fersk = ((await this.lan.doc('versjon').get()).get('n') || 0) === h.n;
      if (fersk) h.sjekket = naa;
    }
    if (!fersk) {
      const { T, n } = await this.hentAlt();
      this.husk(T, n);
    }
    const T = structuredClone(this.husket.T);
    if (!this.klargjor(T)) return T;
    await this.endre(() => {}); // noe manglet, for eksempel fordi siste dag av LANet har begynt
    return structuredClone(this.husket.T);
  }

  /**
   * Kjører fn(T) mens ingen andre skriver. Det fn endrer i T, lagres samlet, eller ikke i det hele tatt hvis fn stopper med en feil.
   * fn kan kjøres flere ganger og må derfor ikke sende noe ut. T.nyttArkiv og T.nyKopi lagres i det samme.
   */
  endre(fn) {
    const jobb = this.ko.then(async () => {
      const r = await this.db.runTransaction(async tx => {
        const { T, n } = await this.hentAlt(tx);
        const for_ = structuredClone(T);
        this.klargjor(T);
        const svar = fn(T);
        const { nyttArkiv, nyKopi } = T;
        delete T.nyttArkiv; delete T.nyKopi;
        let endret = false;
        const lik = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        DOK.forEach(k => {
          if (lik(T[k], for_[k])) return;
          tx.set(this.lan.doc(k), LISTER.includes(k) ? { liste: T[k] } : T[k]); endret = true;
        });
        this.nokler.forEach(k => {
          if (T.data[k] === for_.data[k]) return;
          const ref = this.db.collection('data').doc(k);
          if (T.data[k]) tx.set(ref, { json: T.data[k], oppdatert: new Date() }); else tx.delete(ref);
          endret = true;
        });
        if (nyttArkiv) tx.set(this.arkiv.doc(nyttArkiv.id), nyttArkiv.innhold);
        if (nyKopi) tx.set(this.kopier.doc(), nyKopi);
        if (endret) tx.set(this.lan.doc('versjon'), { n: n + 1 });
        return { svar, T, n: endret ? n + 1 : n };
      });
      this.husk(r.T, r.n);
      return r.svar;
    });
    this.ko = jobb.catch(() => {}); // en feil skal ikke stoppe de neste i køen
    return jobb;
  }
}

module.exports = { Lager };
