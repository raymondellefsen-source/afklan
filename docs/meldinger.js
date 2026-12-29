// Ferdige meldinger til Telegram, med banner. Ingen bot: admin deler selv fra mobilen, eller kopierer på PC.
(() => {
const { api, S, $, esc, toast, copy, parseAgenda, today, range, fd, daysTo, rules, PACK, lanKontakt, genKontakt, SERVER, sortKey, hvemKan } = window.AFK;
const BILDE = "banner.jpg"; // logo og gaming-tilbehør. Overskriften tegnes oppå, så dato og tekst kan endres
// Lenken har med koden som trengs for å svare (Code.gs VERSJON 13)
const svarLenke = () => {
  if (S.versjon < 9 || S.versjon >= 13 && !S.tilbake?.kode) return "";
  const u = new URL(side("#tilbakemelding")); if (S.versjon >= 13) u.searchParams.set("svar", S.tilbake.kode);
  return "📝 Hva synes du om LANet? Svar anonymt her: " + u.href;
};
const side = h => AFK_RUTE.url() + (h || "");

/* ---------- Tekstene ---------- */
const linjer = t => String(t || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const punkt = l => l.map(x => "• " + x).join("\n");
const dager = () => parseAgenda(S.ev.agenda).filter(d => d[1].length);
const program = l => l.map(([d, p]) => (d.trim() ? d.trim().toUpperCase() + "\n" : "") + p.map(([t, x]) => t + " " + x).join("\n")).join("\n\n");
// Klokkeslettet for et punkt på den siste dagen i programmet, f.eks. når vasken starter
const kl = re => dager().at(-1)?.[1].find(([, x]) => re.test(x))?.[0] || "";
const tid = () => S.ev.fra ? "📅 " + range() : "📅 Datoen kommer";
const sted = () => S.ev.sted ? "📍 " + S.ev.sted : "";
const pris = () => +S.ev.pris ? "💰 " + S.ev.pris + " kr, betales med Vipps" : "";
// Kontakten for LANet, eller den generelle når LANet ikke har noen
const person = k => [k.navn, k.tlf].filter(Boolean).join(", ");
const kontakt = () => { const p = person(lanKontakt()) || person(genKontakt()); return p ? "📞 Kontaktperson: " + p : ""; };
const generell = () => { const k = genKontakt(), p = [person(k), k.epost].filter(Boolean).join(", "); return p ? "✉️ Kontakt: " + p : ""; };
const frist = () => S.ev.frist ? "⏰ Påmeldingsfrist: " + fd(S.ev.frist) : "";
const hvem = () => "⚠️ Hvem kan bli med? " + hvemKan();
const T = (...l) => l.filter(x => x !== "").join("\n").replace(/\n{3,}/g, "\n\n").trim();
const LUFT = "\n";
const DEL = "Deltakere", FOR = "Foreldre", MAS = "LAN-Masters";
const start = () => S.ev.fra ? daysTo(S.ev.fra) : null, slutt = () => S.ev.fra ? daysTo(S.ev.til || S.ev.fra) : null, fr = () => S.ev.frist ? daysTo(S.ev.frist) : null;
const mellom = (n, a, b) => n != null && n >= a && n <= b;
const apen = () => S.status === "apen";
let sjekk = [];

// nøkkel, hvem den er til, navn, når, overskrift og linje på banneret, tekst, og om den passer akkurat nå
const M = [
  ["Før LANet",
    ["dato", DEL, "Sett av datoen", "Når datoen er klar", "Sett av helgen!", () => S.ev.sted ? "LAN på " + S.ev.sted : "Snart er det LAN", () => T("🎮 Sett av helgen!", LUFT, "Da blir det " + S.ev.navn + ".", LUFT, tid(), sted(), pris(), LUFT, (S.ev.apner && S.ev.apner > today() ? "Påmeldingen åpner " + fd(S.ev.apner) : "Påmeldingen åpner snart") + " her: " + side()), () => start() > 0 && S.status === "snart"],
    ["apen", DEL, "Påmeldingen er åpen", "Minst én måned før", "Påmeldingen er åpen!", () => "Du melder deg på via nettsiden.", () => T("🎉 Hjertelig velkommen til LAN-party!", LUFT, tid(), sted(), pris(), frist(), LUFT, "👉 Meld deg på her: " + side("#pamelding"), LUFT, "Du får Vipps-lenken når du har fylt ut skjemaet. Er du under 18, må en foresatt være med på påmeldingen.", LUFT, hvem()), () => start() >= 14 && apen()],
    ["mote", MAS, "Møte for LAN-Masters", "Noen uker før", "Møte for LAN-Masters", () => "Vi planlegger neste LAN.", () => T("📋 Møte før " + S.ev.navn, LUFT, "🕕 [dag og klokkeslett]", "📍 [sted]", LUFT, "Vi går gjennom:", punkt(["Hvem som har ansvar for hva", "Program og turneringer", "Mat, rigg, nett og strøm", "Romfordeling og brannsikkerhet", "Vask og henting"]), LUFT, "Skriv her om du kommer."), () => mellom(start(), 21, 45)],
    ["ansvar", MAS, "Hvem gjør hva?", "Noen uker før", "Hvem gjør hva?", () => "Ta en oppgave før LANet.", () => T("🙋 Vi trenger ansvarlige til " + S.ev.navn + " (" + range() + ").", LUFT, (S.ev.kontaktnavn || S.ev.ansvarlige) ? "Ansvarlig nå: " + (S.ev.kontaktnavn || S.ev.ansvarlige) + LUFT : "", "Skriv hvilken oppgave du tar:", punkt(["Hovedansvarlig", "Påmelding og betaling", "Kommunikasjon", "Mat", "Rigg og nett", "Romfordeling og brannsikkerhet", "Trivsel og turneringer"])), () => mellom(start(), 14, 45)],
    ["frist", DEL, "Siste dag for påmelding", "Den dagen fristen går ut", "Siste dag for påmelding!", () => "Meld deg på før fristen går ut.", () => T("❗️ VIKTIG ❗️", LUFT, (fr() === 0 || fr() == null ? "I kveld" : fd(S.ev.frist)) + " er fristen for å melde seg på " + S.ev.navn + ".", LUFT, "Vil du være med, men har ikke meldt deg på? Gjør det nå 👇", side("#pamelding"), LUFT, tid(), sted(), pris()), () => apen() && mellom(fr(), 0, 1)],
    ["betaling", DEL, "Husk å betale", "Når noen mangler betaling", "Husk å betale!", () => "Du er påmeldt når du har betalt.", () => T("💸 Har du meldt deg på " + S.ev.navn + ", men ikke betalt ennå? Da er du ikke påmeldt.", LUFT, "Betal " + (+S.ev.pris ? S.ev.pris + " kr " : "") + "med Vipps her:", S.ev.vipps || "[Vipps-lenke]", LUFT, "Skriv navnet ditt i meldingen i Vipps, så vi ser hvem som har betalt.", LUFT, "Får du det ikke til, så ta kontakt med en i LAN-Masters."), () => mellom(start(), 0, 14) && S.adm.deltakere.some(p => !window.AFK.erPameldt(p))],
    ["foreldre", FOR, "Info til foreldre", "Uken før", "Info til foreldre", () => "Dette må dere vite før LANet.", () => { const v = kl(/vask/i), h = kl(/hent|slutt/i); return T("👋 Hei, alle foreldre!", LUFT, "Snart er det " + S.ev.navn + ".", LUFT, tid(), sted(), kontakt(), LUFT, "🧹 Alle er med på vasken før de drar" + (v ? ". Vi starter " + (/^\d/.test(v) ? "kl. " : "") + v + " den siste dagen" : "") + ".", "🚗 " + (h ? "Vi regner med å være ferdige rundt kl. " + h + ". " : "") + "Vent med å hente til vi sier fra at vasken er ferdig.", "🙏 Må noen dra tidligere, så gi oss beskjed på forhånd. Da vasker de en sone før de drar.", LUFT, "Program, pakkeliste og regler: " + side("#lan")); }, () => mellom(start(), 3, 9)],
    ["program", DEL, "Program", "Uken før", "Programmet er klart!", () => "Se hva som skjer på LANet.", () => T("🗓 Program for " + S.ev.navn, LUFT, program(dager()) || "[program]", LUFT, "Programmet kan endre seg. Det nyeste ligger alltid her: " + side("#lan")), () => mellom(start(), 1, 9) && dager().length > 0],
    ["pakk", DEL, "Pakkeliste", "Uken før", "Husk å pakke!", () => "Dette må du ha med.", () => { const l = linjer(S.ev.pakkeliste); return T("🎒 Pakkeliste for " + S.ev.navn, LUFT, punkt(l.length ? l : PACK), LUFT, "Du finner listen her også: " + side("#lan")); }, () => mellom(start(), 1, 7)],
    ["regler", "Deltakere og foreldre", "Regler for alle", "Før LANet", "Regler for LAN", () => "Les dem før du kommer.", () => T("📜 Regler for alle på LAN", LUFT, rules().map((r, i) => (i + 1) + ". " + r).join("\n"), LUFT, "Reglene ligger her: " + side("#info")), () => mellom(start(), 1, 7)],
    ["status", MAS, "Status for LAN-Masters", "Uken før", "Status før LANet", () => "Dette gjenstår.", () => { const A = S.adm.deltakere, P = A.filter(window.AFK.erPameldt), u = A.length - P.length, rest = sjekk.filter(x => !x.ok).map(x => x.t); return T("📊 Status for " + S.ev.navn + (start() > 0 ? ", " + start() + (start() === 1 ? " dag" : " dager") + " igjen" : ""), LUFT, "👥 " + P.length + " påmeldt, " + P.filter(p => p.alder === "Under 18").length + " av dem under 18", "💰 " + (u ? u + " venter på betaling og er ikke påmeldt ennå" : "Alle har betalt"), "🖥 " + P.filter(p => /pc|begge/i.test(p.utstyr)).length + " med PC, " + P.filter(p => /konsoll|begge/i.test(p.utstyr)).length + " med konsoll", LUFT, rest.length ? "Gjenstår:\n" + punkt(rest) : "", LUFT, "Allergier, foresatte og resten ligger i admin: " + side("#admin")); }, () => mellom(start(), 1, 10)],
    ["snart", DEL, "Snart klart", "Dagen før", "Snart klart!", () => "Pakk utstyret og lad opp.", () => { const d = dager()[0]; return T("🔥 Nå er det like før " + S.ev.navn + "!", LUFT, tid(), sted(), d ? "🕕 Vi starter " + (d[0].trim() ? d[0].trim().toLowerCase() + " " : "") + "kl. " + d[1][0][0] : "", kontakt(), LUFT, "Husk skjøteledning, nettverkskabel og liggeunderlag, og last ned spill og oppdateringer hjemme.", LUFT, "Program og pakkeliste: " + side("#lan")); }, () => mellom(start(), 1, 2)]],
  ["Under LANet",
    ["velkommen", DEL, "Velkommen til LAN", "Når LANet starter", "Velkommen til LAN!", () => "Finn plassen din og koble til.", () => { const d = dager()[0]; return T("🎮 Velkommen til " + S.ev.navn + "!", LUFT, "Finn plassen din, koble til strøm og nett, og si fra til en av de ansvarlige for LANet hvis noe ikke virker.", LUFT, d ? "I dag:\n" + d[1].map(([t, x]) => t + " " + x).join("\n") : "", LUFT, "📱 Program og turneringer: " + side()); }, () => start() === 0],
    ["turnering", DEL, "Turneringen starter", "Rett før turneringen", "Turnering!", () => "Gjør deg klar.", () => T("🏆 [spill] starter kl. [klokkeslett]!", LUFT, "Møt opp ved [sted], og ha spillet oppdatert og klart.", LUFT, "Kamper og resultater: " + side("#turneringer")), () => S.ev.fra && start() <= 0 && slutt() >= 0],
    ["mat", DEL, "Maten er klar", "Når maten er klar", "Maten er klar!", () => "Ta en pause fra skjermen.", () => T("🍕 Maten er klar! Ta en pause fra skjermen og kom og spis.", LUFT, "Husk å rydde etter deg."), () => S.ev.fra && start() <= 0 && slutt() >= 0],
    ["kveld", MAS, "Kveldssjekk", "Hver kveld", "Kveldssjekk", () => "Hvem er våken i natt?", () => T("🌙 Kveldssjekk", LUFT, punkt(["Hvem er våken til alle under 18 har lagt seg?", "Ligger alle i riktig rom etter romfordelingen?", "Er rømningsveiene frie?", "Er det noe vi må ta opp før i morgen?"]), LUFT, "Skriv her hvem som tar natten. Unntak og avgjørelser tar vi i denne gruppa, så alle er oppdatert."), () => S.ev.fra && start() <= 0 && slutt() > 0],
    ["sondag", FOR, "Siste dag, til foreldre", "Siste dag om morgenen", "Siste dag på LAN", () => "Vi sier fra når dere kan hente.", () => { const v = kl(/vask/i), h = kl(/hent|slutt/i); return T("☀️ God morgen, alle foreldre!", LUFT, "I dag avslutter vi " + S.ev.navn + ".", LUFT, "🧹 Alle ungdommene er med på rydding og vask" + (v ? " fra kl. " + v : "") + ", og vasken må godkjennes før de drar.", "🚗 " + (h ? "Vi regner med å være ferdige rundt kl. " + h + ". " : "") + "Vi sender melding når det er klart for henting.", kontakt()); }, () => slutt() === 0],
    ["vask", DEL, "Nå vasker vi", "Når vasken starter", "Nå vasker vi!", () => "Alle er med til vi er ferdige.", () => T("🧹 Nå rydder og vasker vi!", LUFT, "1. Pakk sammen utstyret ditt.", "2. Gå til sonen du har fått.", "3. Få vasken godkjent av en av de ansvarlige for LANet før du drar.", LUFT, "Jo flere som hjelper til, jo fortere er vi ferdige."), () => slutt() === 0],
    ["henting", FOR, "Klart for henting", "Når vasken er godkjent", "Klart for henting!", () => "Vasken er ferdig.", () => T("🚗 Vasken er ferdig, og dere kan hente nå!", LUFT, S.ev.sted ? "📍 " + S.ev.sted : "", kontakt(), LUFT, "Sjekk at skjerm, kabler, lader og klær blir med hjem. Takk for lånet av ungdommene!"), () => slutt() === 0]],
  ["Etter LANet",
    ["takk", "Deltakere og foreldre", "Takk for denne gangen", "Dagen etter", "Takk for denne gang!", () => "Vi ses på neste LAN.", () => { const n = S.lan.filter(l => l.status === "kommende" && !l.plan?.skjult && (!l.fra || l.fra > (S.ev.til || ""))).sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1)[0]; return T("🎉 Takk til alle som var med på " + S.ev.navn + "!", LUFT, "Vi håper dere hadde det gøy. Takk også til alle som hjalp til med mat, rigg og vask.", LUFT, n ? "Neste gang: " + n.navn + "." : "", "Neste LAN og påmelding kommer her: " + side(), LUFT, svarLenke(), LUFT, "Har du glemt igjen noe? Skriv her."); }, () => mellom(slutt(), -4, 0)],
    ["erfaring", MAS, "Hva kan bli bedre?", "Noen dager etter", "Hva kan bli bedre?", () => "Del det du husker nå.", () => T("📝 Takk for innsatsen på " + S.ev.navn + "!", LUFT, "Skriv kort før vi glemmer det:", "1. Hva gikk bra?", "2. Hva må bli bedre?", "3. Hva må kjøpes eller fikses til neste gang?", LUFT, "Svar her, så samler vi det under Erfaringer i admin."), () => mellom(slutt(), -10, 0)]],
  ["Når som helst",
    ["egen", "Alle", "Egen beskjed", "Skriv det du vil", "Viktig beskjed", () => "Les meldingen under.", () => "", null, false],
    ["endring", "Deltakere og foreldre", "Endring", "Når tid, sted eller program er endret", "Ny informasjon", () => "Noe er endret.", () => T("📣 Ny informasjon om " + S.ev.navn, LUFT, "[hva som er endret]", LUFT, tid(), sted(), LUFT, "Det nyeste ligger alltid her: " + side("#lan"))],
    ["gruppe", "Deltakere og foreldre", "Velkommen til gruppa", "Fest den øverst i gruppa", "Velkommen til gruppa!", () => "Her får du vite om alt som skjer.", () => T("👋 Velkommen til gruppa for AFK LAN!", LUFT, "Her kommer all viktig informasjon før, under og etter LANet.", LUFT, "🌐 Program, pakkeliste, regler og deltakerliste: " + side(), generell(), LUFT, "🔔 Ha gjerne varsler på, så går du ikke glipp av noe."), null, false],
    ["nettside", "Alle", "Ny nettside", "Når den nye siden er klar", "Ny nettside!", () => "Alt om LANet på ett sted.", () => T("🎉 AFK LAN har fått ny nettside!", LUFT, "👉 " + side(), LUFT, "Der finner du:", punkt(["Dato, sted og påmelding", "Program, pakkeliste og regler", "Turneringer og resultater", "Hvem som er påmeldt"]), LUFT, "Ta en titt, og si fra her hvis noe er uklart."), null, false]]
].map(([navn, ...l]) => ({ navn, l: l.map(([k, til, tittel, nar, hode, under, tekst, na, dato]) => ({ k, til, tittel, nar, hode, under, tekst, na, dato: dato !== false })) }));
const ALLE = M.flatMap(g => g.l), finn = k => ALLE.find(m => m.k === k);

/* ---------- Banneret ---------- */
let grunn = null;
const lastBilde = () => grunn ||= new Promise((ok, feil) => { const b = new Image(); b.onload = () => ok(b); b.onerror = () => { grunn = null; feil(new Error("Fikk ikke hentet bildet.")); }; b.src = BILDE; });
async function tegn(c, hode, under, dato) {
  const [b] = await Promise.all([lastBilde(), document.fonts.load("italic 90px 'Archivo Black'", hode), document.fonts.load("600 34px Inter", under + dato)]);
  const g = c.getContext("2d"), W = c.width = 1600, H = c.height = 900, X = 72;
  g.drawImage(b, 0, 0, W, H); g.textBaseline = "alphabetic";
  let hoyre = W - X;
  if (dato) {
    g.font = "700 40px Inter"; const w = g.measureText(dato).width + 72;
    hoyre -= w + 48; g.fillStyle = "#c4161c"; g.beginPath(); g.roundRect(W - X - w, 724, w, 92, 20); g.fill();
    g.fillStyle = "#fff"; g.fillText(dato, W - X - w + 36, 784);
  }
  const passe = (t, f, px, min) => { do g.font = f.replace("#", px); while (g.measureText(t).width > hoyre - X && (px -= 2) > min); g.fillText(t, X, 0, hoyre - X); };
  g.fillStyle = "#c4161c"; g.save(); g.translate(0, under ? 780 : 806); passe(hode.toUpperCase(), "italic #px 'Archivo Black'", 92, 40); g.restore();
  g.fillStyle = "#2a2022"; g.save(); g.translate(0, 842); passe(under, "500 #px Inter", 38, 24); g.restore();
}

/* ---------- Listen ---------- */
const kanKopiereBilde = !!(navigator.clipboard?.write && window.ClipboardItem);
const tilstand = {}; // utkast og ferdig bilde for hver melding. Utkast blir stående til siden lastes på nytt
let delt = {}, lastet = false;
const lanId = () => S.ev.fra || S.ev.navn;
const st = m => tilstand[m.k] ||= { tekst: m.tekst(), std: m.tekst(), hode: m.hode, under: m.under(), stdUnder: m.under(), med: true, fil: null, png: null, nr: 0 };
const node = (m, s) => document.querySelector('#meld-liste [data-m="' + m.k + '"] ' + s);
const merke = m => delt[m.k] ? '<span class="badge b-ok">Delt ' + esc(fd(delt[m.k])) + "</span>" : m.na?.() ? '<span class="badge b-wait">Passer nå</span>' : "";

function bygg() {
  $("meld-liste").innerHTML = M.map(g => '<div class="panel"><h3>' + g.navn + "</h3>" + g.l.map(m => '<details class="fold meld" data-m="' + m.k + '"><summary><span><b>' + m.tittel + '</b><small>Til: ' + m.til + " · " + m.nar + '</small></span><span class="m-merke"></span></summary><div class="m-inn"></div></details>').join("") + "</div>").join("");
}
function apne(m) {
  const s = st(m), n = node(m, ".m-inn");
  n.innerHTML = '<label class="switch-row"><span><strong>Med banner</strong></span><input type="checkbox" class="switch" data-f="med"></label>' +
    '<div class="m-bilde"><canvas role="img"></canvas><div class="f2"><label>Overskrift på banneret<input data-f="hode" maxlength="40"></label><label>Linjen under<input data-f="under" maxlength="70"></label></div></div>' +
    '<label>Melding<textarea data-f="tekst" rows="12"></textarea></label><p class="hint m-hint"></p>' +
    '<div class="actions"><button type="button" class="red" data-g="del">Del bilde og tekst</button><button type="button" class="sm" data-g="bilde">1. Kopier bildet</button><button type="button" class="sm" data-g="tekst"></button><button type="button" class="sm" data-g="last">Last ned bildet</button><button type="button" class="sm" data-g="nullstill">Bruk standardteksten</button><button type="button" class="sm" data-g="merk"></button></div>';
  for (const f of ["hode", "under", "tekst"]) node(m, '[data-f="' + f + '"]').value = s[f];
  node(m, '[data-f="med"]').checked = s.med; tegnPa(m); knapper(m);
}
async function tegnPa(m) {
  const s = st(m), c = node(m, "canvas"), nr = ++s.nr; if (!c) return;
  c.setAttribute("aria-label", "Banner: " + s.hode); s.fil = s.png = null; knapper(m);
  try {
    await tegn(c, s.hode.trim(), s.under.trim(), m.dato && S.ev.fra ? range() : "");
    if (nr !== s.nr) return;
    // Bildene lages på forhånd, for nettleseren krever at deling og kopiering skjer rett etter trykket
    const lag = (t, q) => new Promise(ok => c.toBlob(ok, t, q)), [j, p] = await Promise.all([lag("image/jpeg", .9), lag("image/png")]);
    if (nr !== s.nr) return;
    s.fil = new File([j], "afk-lan-" + m.k + ".jpg", { type: "image/jpeg" }); s.png = p; knapper(m);
  } catch (err) { if (nr === s.nr) toast(err.message); }
}
const kanDele = f => !!navigator.share && matchMedia("(pointer: coarse)").matches && (!f || !!navigator.canShare?.({ files: [f] }));
function knapper(m) {
  const s = st(m), b = k => node(m, '[data-g="' + k + '"]'); if (!b("del")) return;
  const mobil = navigator.share && matchMedia("(pointer: coarse)").matches, del = s.med ? (s.fil ? kanDele(s.fil) : mobil) : mobil, kopi = s.med && kanKopiereBilde && !del;
  node(m, ".m-bilde").classList.toggle("hide", !s.med);
  b("del").classList.toggle("hide", !del); b("del").disabled = s.med && !s.fil; b("del").textContent = s.med ? "Del bilde og tekst" : "Del teksten";
  b("bilde").classList.toggle("hide", !kopi); b("bilde").disabled = !s.png;
  b("tekst").textContent = kopi ? "2. Kopier teksten" : "Kopier teksten";
  b("last").classList.toggle("hide", !s.med); b("last").disabled = !s.fil;
  b("nullstill").classList.toggle("hide", s.tekst === s.std && s.hode === m.hode && s.under === s.stdUnder);
  b("merk").classList.toggle("hide", S.versjon < SERVER); b("merk").textContent = delt[m.k] ? "Fjern «Delt»" : "Merk som delt";
  node(m, ".m-hint").textContent = s.med && s.tekst.trim().length > 1024 ? "Teksten er på " + s.tekst.trim().length + " tegn. Telegram har bare plass til 1024 under et bilde, så send bildet først og teksten etterpå."
    : del ? (s.med ? "Trykk «Del bilde og tekst» og velg gruppa i Telegram. Kommer ikke teksten med, er den allerede kopiert, så du kan lime den inn under bildet." : "Trykk «Del teksten» og velg gruppa i Telegram.")
    : kopi ? "Kopier bildet og lim det inn i Telegram. Kopier så teksten, og lim den inn under bildet før du sender."
    : s.med ? "Last ned bildet, legg det ved i Telegram, og lim inn teksten under." : "Kopier teksten og lim den inn i Telegram.";
}
// Stopper deling så lenge noe i [klammer] ikke er fylt ut
function klar(m) {
  const t = node(m, '[data-f="tekst"]'), x = t.value.match(/\[[^\]\n]+\]/);
  if (!t.value.trim()) { toast("Skriv en melding først."); t.focus(); return false; }
  if (!x) return true;
  toast("Fyll ut " + x[0] + " først."); t.focus(); t.setSelectionRange(x.index, x.index + x[0].length); return false;
}
let ko = Promise.resolve();
function merk(m, pa) {
  if (S.versjon < SERVER) return;
  const for_ = delt; delt = { ...delt }; if (pa) delt[m.k] = today(); else delete delt[m.k]; oppdater();
  ko = ko.then(async () => { try {
    const n = (await api("dataGet", { kode: S.kode, key: "meldinger" })).verdi, d = n?.lan === lanId() ? { ...n.delt } : {};
    if (pa) d[m.k] = today(); else delete d[m.k];
    await api("dataSet", { kode: S.kode, key: "meldinger", verdi: { lan: lanId(), delt: d } }); delt = d; oppdater();
  } catch (err) { delt = for_; oppdater(); toast(err.message); } });
}
function oppdater() { for (const m of ALLE) { node(m, ".m-merke").innerHTML = merke(m); knapper(m); } }

$("meld-liste").addEventListener("toggle", e => { const d = e.target; if (d.open && !d.querySelector("canvas")) apne(finn(d.dataset.m)); }, true);
let vent;
$("meld-liste").addEventListener("input", e => {
  const f = e.target.dataset.f; if (!f) return;
  const m = finn(e.target.closest("[data-m]").dataset.m), s = st(m);
  s[f] = f === "med" ? e.target.checked : e.target.value;
  if (f === "hode" || f === "under") { s.fil = s.png = null; clearTimeout(vent); vent = setTimeout(() => tegnPa(m), 250); }
  knapper(m);
});
$("meld-liste").addEventListener("click", e => {
  const g = e.target.closest("[data-g]")?.dataset.g; if (!g) return;
  const m = finn(e.target.closest("[data-m]").dataset.m), s = st(m), t = s.tekst.trim();
  if (g === "merk") return merk(m, !delt[m.k]);
  if (g === "nullstill") { Object.assign(s, { tekst: s.std, hode: m.hode, under: s.stdUnder }); return apne(m); }
  if (g === "last") { const a = document.createElement("a"); a.href = URL.createObjectURL(s.fil); a.download = s.fil.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return; }
  if (g === "bilde") return navigator.clipboard.write([new ClipboardItem({ "image/png": s.png })]).then(() => toast("Bildet er kopiert. Lim det inn i Telegram."), () => toast("Nettleseren stoppet kopieringen. Last ned bildet i stedet."));
  if (!klar(m)) return;
  if (g === "tekst") return copy(t, "Teksten er kopiert.");
  // Noen telefoner tar bare med bildet. Da ligger teksten klar til å limes inn.
  if (s.med) navigator.clipboard?.writeText(t).catch(() => {});
  navigator.share(s.med ? { files: [s.fil], text: t } : { text: t }).then(() => merk(m, true), err => { if (err.name !== "AbortError") toast("Fikk ikke åpnet delingen. Kopier teksten i stedet."); });
});
$("til-meld").addEventListener("click", () => document.querySelector('.admin-nav [data-t="meld"]').click());

async function last() {
  lastet = true; if (S.versjon < SERVER) return;
  try {
    const [d, l] = await Promise.all(["meldinger", "sjekkliste"].map(key => api("dataGet", { kode: S.kode, key }).then(j => j.verdi)));
    delt = d?.lan === lanId() ? d.delt || {} : {}; sjekk = Array.isArray(l) ? l : []; render();
  } catch (err) { lastet = false; toast(err.message); }
}
bygg();
// Nye opplysninger (dato, pris, program) slår inn i alle meldinger som ikke er endret for hånd
function render() {
  for (const m of ALLE) {
    const s = tilstand[m.k]; if (!s) continue;
    const ny = m.tekst(), u = m.under(), dato = range();
    if (s.tekst === s.std) { s.tekst = ny; const t = node(m, '[data-f="tekst"]'); if (t && t.value !== ny) t.value = ny; }
    if (s.under === s.stdUnder && u !== s.under) { s.under = u; const i = node(m, '[data-f="under"]'); if (i) i.value = u; s.dato = null; }
    s.std = ny; s.stdUnder = u;
    if (s.dato !== dato) { const forste = s.dato === undefined; s.dato = dato; if (!forste) tegnPa(m); }
  }
  oppdater();
}
window.AFK_M = { render() { if (S.tab !== "meld") { lastet = false; return; } if (!lastet) last(); render(); }, ALLE, tegn };
})();
