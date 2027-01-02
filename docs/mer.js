// Min side (stemmer, turneringspåmelding, eget rom), foreldreside, Hall of fame og tilbakemelding for deltakerne,
// og det admin trenger til dette: avstemning, turneringspåmelding, romlister, ansvarsområder, vinnere og svar.
// Alt er skjult til Code.gs VERSJON 9 er i bruk (MER). På testsiden og i demomodus er det alltid på.
(() => {
const { api, S, $, esc, toast, ask, copy, phase, parseAgenda, lesMine, lagreMine, mine, sortKey, span, range, statusInfo, ferdigLan, pill, tx, fyll } = window.AFK;
const { hentFane, lagrer, slaSammen, forkort, plass, brukNavn, uid } = window.AFK_T;
const { printHtml } = window.AFK_A;
const MER = 9, paa = () => S.versjon >= MER;
const linjer = t => String(t || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
const vis = (id, ja) => $(id).classList.toggle("hide", !ja);

/* =================== DELTAKERSIDENE =================== */
const D = { barn: null, meg: null, bytt: false, ferdig: "" };
const mineMedId = () => mine().filter(x => x.id);
const harValg = () => paa() && phase() !== "ingen" && (S.avstemning?.spill.length || S.turpam?.length || S.romVis);
// Fra Code.gs VERSJON 11 finner de påmeldte oppmøte, mat, soving og henting under «Jeg er påmeldt», og foresatte har «Se ditt barn»
const harBarn = () => S.versjon >= 11 && phase() !== "ingen", harMinSide = () => harValg() || harBarn();
// Var påmeldt fra denne enheten på LANet som er over. Etter at det er avsluttet, er navnet det eneste som er igjen
const varMed = () => { const l = S.versjon >= 11 && ferdigLan(); return l ? lesMine().find(x => x.pameldt && (x.fra === l.fra || x.lan === l.navn)) : null; };
const TIL = new URLSearchParams(location.search).get("test") === "1" ? "afk-test-svart" : "afk-svart";
// Fra Code.gs VERSJON 13 trengs en kode for å svare. De påmeldte får den av serveren, og andre som var med, har den i lenken fra de ansvarlige (?svar=…)
const TIK = TIL + "-kode";
{ const u = new URL(location.href), k = u.searchParams.get("svar"); if (k) { try { localStorage.setItem(TIK, k.slice(0, 40)); } catch {} u.searchParams.delete("svar"); history.replaceState(history.state, "", u.href); } }
const svarKode = () => { try { return S.tilbake?.kode || localStorage.getItem(TIK) || ""; } catch { return S.tilbake?.kode || ""; } };
const kanSvare = () => !!S.tilbake && (S.versjon < 13 || !!svarKode());
const svart = () => { try { return localStorage.getItem(TIL) || ""; } catch { return ""; } };
const skalSvare = () => kanSvare() && svart() !== S.tilbake.navn;

function renderPublic() {
  // I tre uker etter et LAN er bare det som gjelder hele året, på forsiden. Har påmeldingen til neste LAN åpnet, trenger de påmeldte og foresatte sine knapper
  const ro = !!ferdigLan(), apnet = !ro || ["apen", "fullt", "stengt"].includes(statusInfo().st), lan = phase() !== "ingen";
  vis("tile-min", harMinSide() && apnet); vis("d-min", harValg() && !(+S.ev?.pris > 0 && S.versjon >= 10));
  const gjor = [S.avstemning?.spill.length && "Stem på spill", S.turpam?.some(t => t.apen) && "Meld deg på turnering"].filter(Boolean).join(" · ") || (harBarn() ? S.romVis ? "Program og rom" : "Program og det praktiske" : "Se rommet ditt");
  $("tile-min-t").textContent = phase() === "pagar" && S.inne ? "Dagens program, rom og turneringer" : gjor + (S.inne && S.versjon >= 11 ? "" : ". Også hvis du venter på betaling");
  // Det som bare gjelder ett LAN, er ikke på forsiden før neste LAN har fått dato
  vis("tile-lan", lan && !ro); vis("tile-delt", lan && !ro);
  vis("tile-foreldre", paa() && lan && apnet);
  const h = hallLan(); vis("tile-hall", paa() && h.length);
  vis("tile-tilbake", paa() && skalSvare() && !ro); // ellers er det den store knappen i kortet
  if (S.tilbake) $("tile-tilbake-t").textContent = "Svar anonymt om " + S.tilbake.navn;
  renderForeldre(); renderHall(h); renderTilbake(); renderMin(); renderFerdig();
}
/** Forsiden når LANet er over: samme kort som under påmeldingen, men den store knappen er til tilbakemeldingen */
function renderFerdig() {
  const l = ferdigLan(); if (!l) return;
  const kan = paa() && skalSvare(), har = !!S.tilbake && svart() === S.tilbake.navn, kort = $("h-card");
  $("h-title").innerHTML = fyll(tx("ferdigt")); $("h-title").dataset.rt = "ferdigt";
  $("h-lead").innerHTML = fyll(tx("ferdig")); $("h-lead").dataset.rt = "ferdig";
  kort.classList.remove("hide"); kort.classList.add("ferdig"); kort.dataset.haster = 0;
  $("h-tile").innerHTML = window.AFK.dateTile(l.fra); $("h-navn").textContent = l.navn;
  kort.querySelector(".e-dato").textContent = span(l.fra, l.til); kort.querySelector(".e-sted").textContent = l.sted || "Dal Gård";
  vis("h-steps", !varMed());
  vis("h-status-wrap", paa() && S.tilbake); pill("h-pill", "apen"); vis("h-pill", kan || har);
  $("h-status").textContent = har ? "Du har svart" : "Du kan gi tilbakemelding";
  const b = $("h-cta"); vis("h-cta", kan); b.href = "#tilbakemelding"; b.textContent = "Gi tilbakemelding"; b.classList.add("red");
  $("n-text").textContent = kan ? "Svaret er anonymt." : har ? "Takk for svaret! Det hjelper oss å gjøre neste LAN bedre." : "Var du med? Åpne siden på mobilen du meldte deg på med, eller bruk lenken fra de ansvarlige for LANet, så kan du gi tilbakemelding.";
}

/* ---------- Følger programmet dag for dag ---------- */
const VASK_FOR = 3 * 36e5; // vasken kommer øverst tre timer før den starter
const erVask = x => /(^|\s)(vask|rydd|nedrigg)/i.test(x.txt), erHent = x => /hent|slutt/i.test(x.txt);
/** Hvor langt LANet er kommet: «for», «under», «vask» eller «etter», og dagens punkter i programmet. Natten til kl. 06 hører til dagen før. */
function lanFase() {
  const ph = phase(), n = window.AFK.naa(), tl = window.AFK_T.timeline();
  if (ph !== "pagar") return { f: ph === "ingen" ? "etter" : "for", n, tl, dag: [] };
  const dato = s => new Date(s + "T00:00:00"), dogn = d => { const x = new Date(d - 6 * 36e5); x.setHours(0, 0, 0, 0); return x; };
  const i = Math.max(0, Math.round((dogn(n) - dato(S.ev.fra)) / 864e5)), siste = Math.round((dato(S.ev.til || S.ev.fra) - dato(S.ev.fra)) / 864e5);
  const dag = tl.filter(x => x.i === i), vask = i === siste ? dag.find(x => /(^|\s)vask/i.test(x.txt)) || dag.find(erVask) : null, hent = i === siste ? dag.findLast(erHent) : null;
  return { f: vask && n >= vask.at - VASK_FOR ? "vask" : "under", n, tl, dag, vask, hent, i };
}
const punkt = (l, x, F) => x ? "<div><small>" + l + "</small><b>" + esc(x.txt) + '</b><span class="muted">' + esc((F && x.i !== F.i ? x.dag.trim() + " " : "") + x.tid) + "</span></div>" : "";
function naaNeste(F) {
  const c = F.tl.findLastIndex(x => x.at <= F.n);
  return '<div class="now-next">' + punkt(c >= 0 && F.n - F.tl[c].at > 2 * 36e5 ? "Sist" : "Nå", F.tl[c], F) + punkt("Neste", F.tl[c + 1], F) + "</div>";
}
/** Punktene for én dag. Det som er ferdig, er dempet, og det som pågår, er uthevet. */
function dagListe(l, F) {
  const c = F.tl.findLast(x => x.at <= F.n);
  return '<ul class="tider dagen">' + l.map(x => '<li class="' + (F.f === "for" ? "" : x === c ? "na" : x.at < F.n ? "forbi" : "") + '"><b>' + esc(x.tid) + "</b> " + esc(x.txt) + "</li>").join("") + "</ul>";
}
const ruter = l => '<div class="stats">' + l.filter(Boolean).map(([t, v, u]) => "<div><small>" + t + "</small><b>" + esc(v) + "</b>" + (u ? "<small>" + esc(u) + "</small>" : "") + "</div>").join("") + "</div>";
const vaskNaa = F => F.n >= F.vask.at;
// Hva som står øverst og hva som er lukket i hver fase. Ingenting fjernes, bortsett fra pakkelisten når LANet har startet
const FASE = {
  for: { topp: ["mi-start", "mi-rom", "mi-prog", "mi-pakk", "mi-praktisk", "mi-stem", "mi-tur"], mer: [], tittel: "" },
  under: { topp: ["mi-dag", "mi-rom", "mi-tur", "mi-stem", "mi-prog"], mer: ["mi-praktisk"], tittel: "Oppmøte, mat, soving og henting" },
  vask: { topp: ["mi-vask", "mi-dag"], mer: ["mi-rom", "mi-prog", "mi-tur", "mi-stem", "mi-praktisk"], tittel: "Program, rom, turneringer og resten" }
};
let sistFase = "";
const settHtml = (id, h) => { const n = $(id); if (n.sist !== h) { n.innerHTML = n.sist = h; } }; // uendret innhold tegnes ikke på nytt
function renderFase() {
  const F = lanFase(), jeg = phase() === "ingen" ? null : D.meg, med = !!jeg?.pameldt && S.inne !== false && harBarn(), P = FASE[med ? F.f : "for"] || FASE.for, navn = med ? F.f : "for";
  if (navn !== sistFase) {
    sistFase = navn; $("mi-mer").open = false;
    P.topp.forEach(id => $("mi-topp").append($(id))); P.mer.forEach(id => $("mi-mer-i").append($(id)));
    $("mi-mer-t").textContent = P.tittel;
  }
  vis("mi-mer", med && P.mer.length); vis("mi-start", med && F.f === "for"); vis("mi-vask", med && F.f === "vask"); vis("mi-dag", med && (F.f === "under" || F.f === "vask"));
  vis("mi-prog", med && F.tl.length); vis("mi-pakk", med && F.f === "for");
  if (!med) return;
  if (F.f === "vask") settHtml("mi-vask", "<h3>" + (vaskNaa(F) ? "Vasken er i gang" : "Snart er det vask") + "</h3>" + ruter([
    ["Du vasker", jeg.vask?.navn || "Spør en mentor", jeg.vask?.ansv ? "Ansvarlig: " + jeg.vask.ansv : jeg.vask ? "" : "Vaskelisten er ikke klar her"],
    ["Vasken starter", F.vask.tid], F.hent && F.hent !== F.vask && ["Du kan bli hentet", F.hent.tid, "Når vasken er ferdig"]]) + '<p class="muted">Alle er med på vasken før de drar.</p>' + (skalSvare() && F.hent && F.n >= F.hent.at ? '<div class="actions"><a class="btn red" href="#tilbakemelding">Hvordan var LANet?</a></div>' : ""));
  // Rett før vasken trengs bare det som skjer i tillegg til vask og henting
  const ekstra = F.f === "vask" ? F.dag.filter(x => x.at > F.n && x !== F.vask && x !== F.hent) : [];
  if (F.f === "vask") vis("mi-dag", ekstra.length);
  const forste = F.dag[0]?.dag.trim();
  settHtml("mi-dag", F.f === "vask" ? "<h3>Ellers i dag</h3>" + dagListe(ekstra, F) : "<h3>" + esc(forste ? "I dag, " + forste.toLowerCase() : "I dag") + "</h3>" + (F.tl.length ? naaNeste(F) + (F.dag.length ? dagListe(F.dag, F) : '<p class="muted">Det står ikke noe i programmet for i dag.</p>') : '<p class="muted">Programmet er ikke lagt inn ennå. Spør en mentor hva som skjer.</p>') + (S.tur.length ? '<div class="actions"><a class="btn sm" href="#turneringer">Se kampene</a></div>' : ""));
  $("mi-prog-t").textContent = F.f === "for" ? "Program" : "Hele programmet";
  settHtml("mi-prog-i", [...new Set(F.tl.map(x => x.i))].map(i => { const l = F.tl.filter(x => x.i === i); return "<h4>" + esc(l[0].dag) + "</h4>" + dagListe(l, F); }).join(""));
  if (F.f === "for") settHtml("mi-pakk-i", $("pack").innerHTML);
}
function renderTakk(m) {
  vis("mi-takk", m); vis("mi-h", !m); vis("mi-h-takk", m); if (!m) return;
  const t = skalSvare();
  settHtml("mi-takk", "<p style=\"margin-top:0\">Vi håper du hadde det gøy på " + esc(m.lan) + ". " + (t ? "Fortell oss gjerne hvordan det var. Svaret er anonymt." : "Neste LAN kommer på forsiden.") + '</p><div class="actions">' + (t ? '<a class="btn red" href="#tilbakemelding">Hvordan var LANet?</a>' : "") + (hallLan().length ? '<a class="btn" href="#hall">Hall of fame</a>' : "") + "</div>");
}
// Siden kan stå åpen hele helgen. Klokken følges hvert halve minutt, og er programmet eller rommet endret, hentes det innen to minutter
let hentet = Date.now();
async function folgMed() {
  if (document.hidden || !["#min", "#foreldre"].includes(location.hash) || !harBarn()) return;
  if (phase() === "pagar" && !S.adm && Date.now() - hentet > 12e4) {
    hentet = Date.now(); const jeg = D.meg?.id, barn = S.barn;
    try { if (jeg && location.hash === "#min") { const j = await api("meg", { id: jeg }); if (D.meg?.id === jeg) D.meg = j; } if (barn && D.barn) { const b = await api("barn", barn); if (S.barn === barn) D.barn = b; } } catch {} // uten nett vises det som var
    await window.AFK.loadPublic(true);
  }
  renderMin(); if (location.hash === "#foreldre") renderBarn();
}
setInterval(folgMed, 3e4); document.addEventListener("visibilitychange", folgMed);

/* ---------- Info til foreldre og nye ---------- */
// Tidene hentes fra programmet, så de stemmer når programmet endres
const MAT = /(^|\s)mat(?![a-zæøå])|frokost|lunsj|middag|kveldsmat|pizza|taco|burger|pølse|grill/i;
function renderForeldre() {
  const dager = parseAgenda(S.ev?.agenda).filter(d => d[1].length), dag = d => d[0].trim();
  const alle = dager.flatMap(d => d[1].map(([t, x]) => ({ d: dag(d), t, x })));
  const finn = re => alle.filter(p => re.test(p.x)), linje = p => "<li><b>" + esc([p.d, p.t].filter(Boolean).join(" ")) + "</b> " + esc(p.x) + "</li>";
  const sett = (id, l) => { $(id).innerHTML = l.map(linje).join(""); vis(id, l.length); };
  sett("fo-start", alle.slice(0, 1)); sett("fo-slutt", (dager.at(-1)?.[1] || []).filter(([, x]) => /vask|slutt|hent|nedrigg/i.test(x)).map(([t, x]) => ({ d: dag(dager.at(-1)), t, x })));
  sett("fo-mat", finn(MAT));
  // Maten er forskjellig fra LAN til LAN. Står det ingen mat første dagen, sier vi det rett ut
  const tom = dager.length > 1 && !dager[0][1].some(([, x]) => MAT.test(x));
  $("fo-spis").textContent = tom ? "Det står ikke noe mat i programmet for " + dag(dager[0]).toLowerCase() + ", så spis før du kommer." : ""; vis("fo-spis", tom);
  sett("fo-natt", finn(/leggetid|ro i/i));
  renderBarn();
}

/* ---------- Det praktiske, bare for påmeldte ---------- */
// Boksen flyttes til siden som er åpen. Tekstene i den kommer fra serveren først når den som ser på, har tilgang (nokkel() i app.js)
function renderPraktisk() {
  const min = location.hash === "#min", hvem = min ? D.meg : D.barn;
  const sted = $(min ? "mi-praktisk" : "fo-praktisk"); if ($("praktisk").parentNode !== sted) sted.append($("praktisk"));
  vis("praktisk", harBarn() && hvem?.pameldt && S.praktisk);
}

/* ---------- Se ditt barn ---------- */
function renderBarn() {
  const b = D.barn, e = S.ev; vis("fo-barn", harBarn()); vis("fb-finn", !b); vis("fb-svar", b);
  if (b) {
    const navn = esc(b.navn), dag = parseAgenda(e.agenda).filter(d => d[1].length).at(-1), hent = dag?.[1].findLast(([, x]) => /hent|slutt/i.test(x)), F = lanFase(), vask = b.pameldt && F.f === "vask";
    const vipps = /^https:/i.test(e.vipps || "") ? '<p><a class="btn vipps" data-vipps href="' + esc(e.vipps) + '" target="_blank" rel="noopener">Betal med Vipps</a></p>' : "";
    const rute = (l, v, u) => "<div><small>" + l + "</small><b>" + esc(v) + "</b>" + (u ? "<small>" + esc(u) + "</small>" : "") + "</div>", rom = (l, r) => r ? rute(l, r.navn, r.ansv && "Ansvarlig: " + r.ansv) : "";
    const topp = vask ? '<div class="viktig"><h4>' + (vaskNaa(F) ? "Vasken er i gang" : "Snart er det vask") + "</h4>" + ruter([F.hent && F.hent !== F.vask && ["Kan hentes", F.hent.tid, "Vent til vi sier fra"], ["Vasken starter", F.vask.tid], b.vask && ["Vasker", b.vask.navn, b.vask.ansv && "Ansvarlig: " + b.vask.ansv]]) + "</div>" : F.f === "under" && F.tl.length ? naaNeste(F) : "";
    $("fb-info").innerHTML = '<div class="fb-topp"><h3>' + navn + '</h3><span class="pill p-' + (b.pameldt ? "apen" : "snart") + '"><span class="dot"></span>' + (b.pameldt ? "Påmeldt" : b.sagt ? "Venter på at vi bekrefter" : "Venter på betaling") + "</span></div>" + (b.pameldt
      ? topp + '<div class="stats">' + rom("Sover i", b.sov) + (vask ? "" : rom("Vasker", b.vask) + (hent ? rute("Kan hentes", [dag[0].trim(), hent[0]].filter(Boolean).join(" "), "Vent til vi sier fra") : "")) + "</div>" + (b.sov ? "" : '<p class="muted">Rommet vises her når romlista er klar.</p>') +
        "<h4>Turneringer</h4>" + (b.tur.length ? '<ul class="tider">' + b.tur.map(t => "<li><b>" + esc(t.navn) + "</b> " + (t.lag ? "på laget «" + esc(t.lag) + "»" : t.str > 1 ? "mangler lag" : "påmeldt") + "</li>").join("") + "</ul>" : '<p class="muted">Ikke meldt på noen turnering.</p>') + '<div class="actions" id="fb-lenker"><a class="btn sm" href="#lan">Se programmet</a>' + (S.tur.length ? '<a class="btn sm" href="#turneringer">Se turneringene</a>' : "") + '<a class="btn sm" href="#deltakere">Se deltakerlisten</a></div>'
      : b.sagt ? "<p>Takk for beskjeden. " + navn + ' er påmeldt når vi har sett betalingen i Vipps.</p><p class="muted">Da ser du programmet, rommet, turneringene, oppmøte, mat, soving og henting her.</p>'
      : "<p>" + navn + " er ikke påmeldt før vi har bekreftet betalingen. Betal " + esc(e.pris) + " kr, og skriv navnet til barnet i meldingen.</p>" + vipps + (S.versjon < 12 ? "" : '<p><button type="button" class="sm" data-har-betalt="barn">Jeg har betalt</button></p>') + '<p class="muted">' + (S.versjon < 12 ? "Har dere nettopp betalt, trenger dere ikke gjøre noe mer. " : "") + 'Når barnet er påmeldt, ser du programmet, rommet, turneringene, oppmøte, mat, soving og henting her.</p>');
  }
  renderPraktisk();
}
$("fb-finn").addEventListener("submit", async e => {
  e.preventDefault(); $("fb-err").textContent = ""; $("fb-knapp").disabled = true;
  const hvem = { navn: $("fb-navn").value.trim(), tlf: $("fb-tlf").value.trim() };
  try { const b = await api("barn", hvem); S.barn = b.pameldt ? hvem : null; await window.AFK.loadPublic(); D.barn = b; D.barnHvem = hvem; renderBarn(); $("fb-svar").focus({ preventScroll: true }); }
  catch (err) { visFeil("fb-err", err, true); }
  finally { $("fb-knapp").disabled = false; }
});
$("fb-ny").addEventListener("click", () => { D.barn = D.barnHvem = S.barn = null; window.AFK.loadPublic(); $("fb-navn").value = ""; renderBarn(); $("fb-navn").focus(); });
// Svaret ligger bare i minnet, så foresatte kan se programmet og komme tilbake. Det blir borte når siden lukkes eller lastes på nytt
addEventListener("hashchange", renderPraktisk);
// «Jeg har betalt» på «Jeg er påmeldt» og «Se ditt barn». Gjelder bare den som vises der
document.addEventListener("click", async e => {
  const k = e.target.closest("[data-har-betalt]"); if (!k) return;
  const barn = k.dataset.harBetalt === "barn", hvem = barn ? D.barn : D.meg; if (!hvem || !await window.AFK.sporBetalt()) return;
  k.disabled = true;
  try {
    await api("sagtBetalt", barn ? D.barnHvem : { ider: [hvem.id] }); hvem.sagt = true;
    if (!barn) lagreMine(lesMine().map(x => x.id === hvem.id ? window.AFK.medSvar(x, hvem) : x));
    if (barn) renderBarn(); else { renderMin(); window.AFK.render(); }
  } catch (err) { toast(err.message); k.disabled = false; }
});
// Fant siden ingen, står det hva man kan sjekke og hvem man kan spørre. Aldri om det var navnet eller nummeret som var feil
function visFeil(id, err, barn) {
  if (!/^Fant ingen påmelding/.test(err.message)) { $(id).textContent = err.message; return; }
  $(id).innerHTML = esc(err.message) + " Sjekk at:<ul><li>" + (barn ? "du har skrevet fornavnet til barnet, ikke ditt eget" : "du har skrevet fornavnet ditt") + "</li><li>mobilnummeret er " + (barn ? "det som ble skrevet på foresatt i påmeldingen" : "det du brukte i påmeldingen") + "</li></ul>Kan noe være skrevet feil i påmeldingen? Vi kan rette det:" + (S.kontaktHtml ? '<div class="kontakt">' + S.kontaktHtml + "</div>" : " Ta kontakt med de ansvarlige for LANet.");
}

/* ---------- Hall of fame ---------- */
const hallLan = () => S.lan.filter(l => l.status === "tidligere" && S.hall?.[l.id]?.length).sort((a, b) => sortKey(a) > sortKey(b) ? -1 : 1);
function renderHall(L) {
  $("hall-liste").innerHTML = L.length ? L.map(l => '<article class="card"><h3>' + esc(l.navn) + '</h3><p class="muted">' + esc(span(l.fra, l.til, l.periode)) + '</p><ul class="hall">' +
    S.hall[l.id].map(v => "<li><span>" + esc(v.hva || "Vinner") + "</span><b>" + esc(v.hvem) + "</b></li>").join("") + "</ul></article>").join("") : '<p class="empty">Ingen vinnere er lagt inn ennå.</p>';
}

/* ---------- Tilbakemelding ---------- */
function renderTilbake() {
  const t = S.tilbake, har = !!t && svart() === t.navn;
  vis("ti-form", t && !har && kanSvare()); vis("ti-takk", har); vis("ti-stengt", !t); vis("ti-lenke", t && !har && !kanSvare());
  if (t) $("ti-navn").textContent = t.navn;
}
$("ti-form").addEventListener("submit", async e => {
  e.preventDefault();
  const k = +($("ti-form").querySelector("[name=ti-k]:checked")?.value || 0), b = $("ti-send");
  if (!k) { $("ti-err").textContent = "Velg en karakter fra 1 til 5."; return; }
  b.disabled = true; $("ti-err").textContent = "";
  try {
    await api("tilbake", { kode: svarKode(), karakter: k, bra: $("ti-bra").value.trim(), bedre: $("ti-bedre").value.trim(), nettside: $("ti-nettside").value });
    try { localStorage.setItem(TIL, S.tilbake.navn); } catch {}
    $("ti-form").reset(); renderPublic(); scrollTo(0, 0);
  } catch (err) { $("ti-err").textContent = err.message; }
  finally { b.disabled = false; }
});

/* ---------- Min side ---------- */
const TOM = { s: [], t: [], f: "", tur: {} };
function renderMin() {
  if (location.hash !== "#min") return;
  const ingen = phase() === "ingen", jeg = ingen ? null : D.meg, takk = ingen && varMed();
  vis("mi-ingen", ingen && !takk); renderTakk(takk); vis("mi-finn", !ingen && !jeg); vis("mi-jeg", !ingen && jeg);
  const andre = mineMedId(); vis("mi-venter", !ingen && venter(jeg)); vis("mi-betal", !ingen && venter(jeg));
  if (venter(jeg)) $("mi-betal").innerHTML = "<h3>Betalingen mangler</h3><p>Betal " + esc(S.ev.pris) + " kr, og skriv navnet ditt i meldingen. " + esc(window.AFK.fristTekst()) + "</p>" + (/^https:/i.test(S.ev.vipps || "") ? '<a class="btn vipps" data-vipps href="' + esc(S.ev.vipps) + '" target="_blank" rel="noopener">Betal med Vipps</a>' : "") + (S.versjon < 12 ? '<p class="muted small">Har du nettopp betalt, trenger du ikke gjøre noe mer. Vi bekrefter når vi har sett betalingen.</p>' : '<div class="actions" style="margin-top:12px"><button type="button" class="sm" data-har-betalt="meg">Jeg har betalt</button></div>');
  if (venter(jeg) && jeg.sagt) $("mi-betal").innerHTML = "<h3>Vi sjekker betalingen</h3><p>Takk for at du sa fra. Du er påmeldt når vi har sett betalingen i Vipps.</p>";
  if (jeg) {
    $("mi-navn").textContent = jeg.navn;
    $("mi-status").innerHTML = jeg.pameldt == null ? "" : '<span class="pill p-' + (jeg.pameldt ? "apen" : "snart") + '"><span class="dot"></span>' + (jeg.pameldt ? "Påmeldt" : jeg.sagt ? "Venter på at vi bekrefter" : "Venter på betaling") + "</span>";
    vis("mi-bytt", true); $("mi-velg").innerHTML = andre.filter(x => x.id !== jeg.id).map(x => '<button type="button" class="sm" data-hvem="' + esc(x.id) + '">' + esc(x.navn) + "</button>").join("");
    const rom = [["Du sover i", jeg.sov], ["Du vasker", jeg.vask]].filter(x => x[1]);
    vis("mi-rom", rom.length);
    $("mi-rom").innerHTML = "<h3>Rommet ditt</h3>" + '<div class="stats">' + rom.map(([l, r]) => "<div><small>" + l + "</small><b>" + esc(r.navn) + "</b>" + (r.ansv ? "<small>Ansvarlig: " + esc(r.ansv) + "</small>" : "") + "</div>").join("") + "</div>";
  } else vis("mi-rom", false);
  renderStem(ingen, jeg); renderTurpam(ingen, jeg); renderPraktisk(); renderFase();
}
// Fra Code.gs VERSJON 10 sier serveren om betalingen er bekreftet
const venter = jeg => jeg?.pameldt === false;
// Et valg som ikke er sendt ennå, skal ikke forsvinne når siden henter nye tall
let valg = null;
function renderStem(ingen, jeg) {
  const L = S.avstemning?.spill || []; vis("mi-stem", !ingen && L.length); if (!L.length) return;
  const v = valg || jeg || TOM, topp = Math.max(1, ...L.map(x => x.s));
  const kryss = (x, k, l) => '<label class="kryss"><input type="checkbox" data-st="' + k + '" value="' + esc(x.id) + '" aria-label="' + esc(l + ": " + x.navn) + '"' + (v[k].includes(x.id) ? " checked" : "") + (jeg && !venter(jeg) ? "" : " disabled") + "></label>";
  $("st-rader").innerHTML = L.slice().sort((a, b) => b.s + b.t - a.s - a.t).map(x => "<tr><td><b>" + esc(x.navn) + '</b><div class="meter"><i style="width:' + x.s / topp * 100 + '%"></i></div><small class="muted">' + x.s + " vil spille · " + x.t + " vil ha turnering</small></td><td>" + kryss(x, "s", "Vil spille") + "</td><td>" + kryss(x, "t", "Vil være med på turnering") + "</td></tr>").join("");
  if (document.activeElement !== $("st-f")) $("st-f").value = v.f || "";
  vis("st-bunn", jeg && !venter(jeg)); vis("st-logg", !jeg);
}
const lesValg = () => ({ ...Object.fromEntries(["s", "t"].map(k => [k, [...document.querySelectorAll('[data-st="' + k + '"]:checked')].map(x => x.value)])), f: $("st-f").value.trim() });
$("mi-stem").addEventListener("input", () => { valg = lesValg(); $("st-msg").textContent = "Husk å lagre stemmene."; });
$("mi-stem").addEventListener("submit", async e => {
  e.preventDefault(); if (!D.meg) return;
  $("st-msg").textContent = "Lagrer …"; $("st-lagre").disabled = true;
  try { D.meg = await api("stem", { id: D.meg.id, ...lesValg() }); valg = null; await window.AFK.loadPublic(); $("st-msg").textContent = "Stemmene er lagret. Du kan endre dem til avstemningen stenger."; }
  catch (err) { $("st-msg").textContent = err.message; }
  finally { $("st-lagre").disabled = false; }
});
function renderTurpam(ingen, jeg) {
  const L = S.turpam || []; vis("mi-tur", !ingen && L.length);
  const apen = L.some(t => t.apen); vis("tp-apen", apen); vis("tp-stengt", !apen);
  // Den som skriver et lagnavn, skal ikke miste det når tallene oppdateres
  const skriver = $("mi-tur").contains(document.activeElement) && document.activeElement.matches("input") && document.activeElement.value; if (skriver) return;
  $("tp-liste").innerHTML = L.map(t => {
    const min = jeg?.tur[t.id], lag = t.lag.find(l => l.id === min), kan = jeg && !venter(jeg) && t.apen, k = (g, txt, extra) => '<button type="button" class="sm" data-tp="' + g + '" data-tur="' + esc(t.id) + '"' + (extra || "") + ">" + txt + "</button>";
    const status = !t.apen ? "Påmeldingen er stengt." : min ? (lag ? "Du er på laget «" + esc(lag.navn) + "»." : t.str > 1 ? "Du står på lista over dem som mangler lag." : "Du er påmeldt.") : "";
    return '<div class="panel"><h3>' + esc(t.navn) + '</h3><p class="muted" style="margin-top:0">' + (t.str > 1 ? "Lag på " + t.str : "Alle spiller for seg selv") + "</p>" + (status ? '<p class="note">' + status + "</p>" : "") +
      (t.lag.length ? '<ul class="todo">' + t.lag.map(l => "<li><span><b>" + esc(l.navn) + "</b><br><small class=\"muted\">" + esc(l.m.join(", ")) + " · " + l.m.length + " av " + t.str + "</small></span>" + (kan && min !== l.id && l.m.length < t.str ? k("bli", "Bli med", ' data-lag="' + esc(l.id) + '"') : "") + "</li>").join("") + "</ul>" : "") +
      (t.leter.length ? "<h4>" + (t.str > 1 ? "Mangler lag" : "Påmeldte") + "</h4><p>" + esc(t.leter.join(", ")) + "</p>" : t.lag.length ? "" : '<p class="muted">Ingen påmeldte ennå.</p>') +
      (kan ? '<div class="actions" style="margin-top:14px">' + (min ? k("av", "Meld meg av") : t.str > 1 ? k("leter", "Jeg mangler lag") : k("alene", "Meld meg på")) + "</div>" +
        (t.str > 1 && !lag ? '<form class="nytt-lag" data-tur="' + esc(t.id) + '"><label>Lag et nytt lag<input maxlength="30" placeholder="Navn på laget" autocomplete="off"></label><button type="submit" class="sm">Lag laget</button></form>' : "") : "") + "</div>";
  }).join("");
}
async function turMeld(data, knapp) {
  knapp.disabled = true;
  try { D.meg = await api("turMeld", { id: D.meg.id, ...data }); document.activeElement?.blur?.(); $("mi-tur").querySelectorAll("input").forEach(i => { i.value = ""; }); await window.AFK.loadPublic(); toast("Lagret"); }
  catch (err) { toast(err.message); knapp.disabled = false; }
}
$("mi-tur").addEventListener("click", e => { const b = e.target.closest("[data-tp]"); if (b) turMeld({ tur: b.dataset.tur, gjor: b.dataset.tp, lag: b.dataset.lag }, b); });
$("mi-tur").addEventListener("submit", e => {
  e.preventDefault(); const f = e.target, navn = f.querySelector("input").value.trim();
  if (!navn) { toast("Skriv navnet på laget først."); return; }
  turMeld({ tur: f.dataset.tur, gjor: "nytt", navn }, f.querySelector("button"));
});
function huskMeg(j) { D.meg = j; D.bytt = false; valg = null; const l = lesMine(), x = l.find(x => x.id === j.id) || mine().find(x => !x.id && window.AFK.kort(x.navn) === j.navn); if (x) lagreMine(l.map(y => y.navn === x.navn && y.lan === x.lan ? { ...y, id: j.id } : y)); else lagreMine([...l, { navn: j.navn, id: j.id, lan: S.ev.navn, fra: S.ev.fra, ...(j.pameldt == null ? { betalt: true } : { pameldt: j.pameldt }) }]); }
$("mi-finn").addEventListener("submit", async e => {
  e.preventDefault(); $("mi-err").textContent = ""; $("mi-knapp").disabled = true;
  try { const j = await api("finnMeg", { navn: $("mi-fornavn").value.trim(), tlf: $("mi-tlf").value.trim() }); S.megId = j.id; huskMeg(j); await window.AFK.loadPublic(); $("mi-finn").reset(); renderMin(); }
  catch (err) { visFeil("mi-err", err); }
  finally { $("mi-knapp").disabled = false; }
});
$("mi-bytt").addEventListener("click", () => { D.meg = null; D.bytt = true; valg = null; renderMin(); $("mi-fornavn").focus(); });
$("mi-velg").addEventListener("click", e => { const id = e.target.dataset.hvem; if (id) { valg = null; hentMeg(id); } });
async function hentMeg(id) {
  try { D.meg = await api("meg", { id }); if (D.meg.pameldt != null) lagreMine(lesMine().map(x => x.id === id ? window.AFK.medSvar(x, D.meg) : x)); }
  catch (err) { D.meg = null; if (/Fant ikke/.test(err.message)) lagreMine(lesMine().filter(x => x.id !== id)); else toast(err.message); }
  renderMin();
}
async function apneMin() {
  if (location.hash !== "#min") { D.bytt = false; valg = null; return; }
  renderMin(); await window.AFK.klar();
  const l = mineMedId(); if (paa() && !D.bytt && l.length) await hentMeg(l.some(x => x.id === D.meg?.id) ? D.meg.id : l.at(-1).id); else renderMin();
}
addEventListener("hashchange", apneMin);

/* =================== ADMIN =================== */
const sperre = id => { const b = $(id); b.querySelectorAll(".mer-gammel").forEach(n => n.remove()); if (!paa()) b.insertAdjacentHTML("afterbegin", '<p class="note warn mer-gammel">Kan brukes når den nye Code.gs er lagt inn i regnearket.</p>'); for (const c of b.children) if (!c.matches(".mer-gammel,.page-head,h3")) c.classList.toggle("mer-skjul", !paa()); };
const hent = key => api("dataGet", { kode: S.kode, key });
/** Et sett med data som lagres av seg selv. L.d er det som vises. */
function lagre(key, fane, tom, rens, tegn) {
  const L = { d: null };
  L.lager = lagrer(key, fane, () => L.d, (for_, de) => { L.d = rens(slaSammen(for_ ?? tom(), L.d, de ?? tom())); tegn(); }, quiet => { if (!quiet) toast("Lagret"); if (L.etter) L.etter(); });
  L.hent = async () => { await L.lager.ferdig(); const n = L.lager.nr(), j = await hent(key); if (n === L.lager.nr() || !L.d) { L.d = rens(j.verdi ?? tom()); L.lager.hentet(j); } };
  L.save = (naa, stille) => L.lager.save(naa, stille !== false);
  lagrere.push(L.lager); return L;
}
const lagrere = [];

/* ---------- Avstemning og turneringspåmelding (fanen Turnering) ---------- */
const SPILL = ["CS 2", "Brawlhalla", "Minecraft", "Rocket League", "Fortnite", "Battlefield 2", "TrackMania", "Super Smash Bros", "Mecca Cameleon"];
const V = lagre("avstemning", "f-stem", () => ({ apen: false, spill: SPILL.map(navn => ({ id: uid(), navn })) }), d => ({ apen: !!d.apen, spill: Array.isArray(d.spill) ? d.spill : [] }), () => renderV());
const TP = lagre("turpam", "f-turpam", () => [], d => Array.isArray(d) ? d : [], () => renderTP());
let stemmer = {};
V.etter = TP.etter = () => window.AFK.loadPublic().then(renderTP);
function renderV() {
  if (!V.d) return;
  $("av-apen").checked = V.d.apen;
  const levende = new Set(S.adm.deltakere.filter(window.AFK.erPameldt).map(p => p.id)), st = Object.entries(stemmer).filter(([id]) => levende.has(id)).map(x => x[1]), n = (k, id) => st.filter(x => x[k]?.includes(id)).length;
  $("f-stem-t").textContent = (V.d.apen ? "Åpen" : "Stengt") + " · " + st.length + " har stemt";
  $("av-liste").innerHTML = V.d.spill.map(x => ({ ...x, s: n("s", x.id), t: n("t", x.id) })).sort((a, b) => b.s + b.t - a.s - a.t).map(x => "<li><span><b>" + esc(x.navn) + '</b><br><small class="muted">' + x.s + " vil spille · " + x.t + ' vil ha turnering</small></span><button type="button" class="sm" data-av="' + esc(x.id) + '">Fjern</button></li>').join("") || '<li class="muted">Ingen spill ennå.</li>';
  const har = new Set(V.d.spill.map(x => x.navn.toLowerCase())), f = [...new Set(st.map(x => x.f).filter(x => x && !har.has(x.toLowerCase())))];
  vis("av-forslag", f.length);
  $("av-forslag").innerHTML = "<h4>Forslag fra deltakerne</h4><p class=\"muted\">Bare admin ser dem før de er lagt til.</p><ul class=\"todo\">" + f.map(x => "<li><span>" + esc(x) + '</span><button type="button" class="sm" data-avf="' + esc(x) + '">Legg til</button></li>').join("") + "</ul>";
}
const nyttSpill = navn => { navn = navn.trim().slice(0, 60); if (!navn || V.d.spill.some(x => x.navn.toLowerCase() === navn.toLowerCase())) return; V.d.spill.push({ id: uid(), navn }); renderV(); V.save(true); };
$("av-apen").addEventListener("change", e => { V.d.apen = e.target.checked; renderV(); V.save(true, false); });
$("av-ny").addEventListener("submit", e => { e.preventDefault(); nyttSpill($("av-navn").value); $("av-navn").value = ""; });
$("f-stem").addEventListener("click", async e => {
  const id = e.target.dataset.av, f = e.target.dataset.avf;
  if (f) nyttSpill(f);
  if (id) { const x = V.d.spill.find(y => y.id === id); if (await ask("Fjerne " + x.navn + "?", "Stemmene på spillet forsvinner.")) { V.d.spill = V.d.spill.filter(y => y.id !== id); renderV(); V.save(true); } }
});
function renderTP() {
  if (!TP.d) return;
  $("f-turpam-t").textContent = TP.d.length ? TP.d.map(t => t.navn).join(", ") : "Ingen";
  $("tpa-liste").innerHTML = TP.d.map(t => {
    const p = S.turpam?.find(x => x.id === t.id) || { lag: [], leter: [] }, k = (g, txt, extra) => '<button type="button" class="sm" data-tpa="' + g + '" data-id="' + esc(t.id) + '"' + (extra || "") + ">" + txt + "</button>";
    return '<div class="p-row"><div class="p-top"><b>' + esc(t.navn) + "</b>" + '<span class="muted small">' + (t.str > 1 ? "Lag på " + esc(t.str) : "Enkeltspillere") + "</span></div>" +
      '<label class="switch-row"><span><strong>Åpen for påmelding</strong></span><input type="checkbox" class="switch" data-tpapen="' + esc(t.id) + '"' + (t.apen ? " checked" : "") + "></label>" +
      (p.lag.length ? '<ul class="todo" style="margin-top:10px">' + p.lag.map(l => "<li><span><b>" + esc(l.navn) + '</b><br><small class="muted">' + esc(l.m.join(", ")) + " · " + l.m.length + " av " + esc(t.str) + "</small></span>" + k("fjernLag", "Fjern laget", ' data-lag="' + esc(l.id) + '"') + "</li>").join("") + "</ul>" : "") +
      "<p>" + (p.leter.length ? "<b>" + (t.str > 1 ? "Mangler lag" : "Påmeldte") + " (" + p.leter.length + "):</b> " + esc(p.leter.join(", ")) : p.lag.length ? "Alle har lag." : '<span class="muted">Ingen påmeldte ennå.</span>') + "</p>" +
      '<div class="actions">' + k("bruk", "Lag turnering av påmeldingen") + (t.str > 1 && p.leter.length ? k("fordel", "Sett dem uten lag på lag") : "") + k("slett", "Slett") + "</div></div>";
  }).join("");
}
$("tpa-ny").addEventListener("submit", e => {
  e.preventDefault(); const navn = $("tpa-navn").value.trim(); if (!navn) { toast("Skriv navnet på spillet først."); return; }
  TP.d.push({ id: uid(), navn: navn.slice(0, 60), str: Math.min(10, Math.max(1, Math.round(+$("tpa-str").value) || 1)), apen: true }); $("tpa-ny").reset(); renderTP(); TP.save(true, false);
});
$("tpa-liste").addEventListener("change", e => { const t = TP.d.find(x => x.id === e.target.dataset.tpapen); if (t) { t.apen = e.target.checked; TP.save(true, false); } });
$("tpa-liste").addEventListener("click", async e => {
  const g = e.target.dataset.tpa, t = TP.d.find(x => x.id === e.target.dataset.id); if (!g || !t) return;
  if (g === "slett") { if (await ask("Slette påmeldingen til " + t.navn + "?", "Alle som har meldt seg på, forsvinner fra lista.")) { TP.d = TP.d.filter(x => x !== t); renderTP(); TP.save(true); } return; }
  if (g === "bruk") {
    const p = S.turpam?.find(x => x.id === t.id); if (!p || p.lag.length + p.leter.length < 2) { toast("Det må være minst to påmeldte."); return; }
    if (t.str > 1 && p.leter.length && !await ask("Noen mangler lag", p.leter.join(", ") + " er ikke på noe lag, og blir ikke med. Trykk «Sett dem uten lag på lag» først hvis de skal være med.")) return;
    brukNavn(t.navn, t.str > 1 ? p.lag.map(l => l.navn) : p.leter); return;
  }
  if (g === "fjernLag" && !await ask("Fjerne laget?", "De som var på laget, står igjen på lista over dem som mangler lag.")) return;
  e.target.disabled = true;
  try { await TP.lager.ferdig(); await api("turRett", { kode: S.kode, tur: t.id, gjor: g, lag: e.target.dataset.lag }); await window.AFK.loadPublic(); } catch (err) { toast(err.message); }
  renderTP();
});
async function lastTurnering() {
  if (!paa()) return;
  const [st] = await Promise.all([hent("stemmer"), V.hent(), TP.hent(), window.AFK.loadPublic()]); stemmer = obj(st.verdi); renderV(); renderTP();
}

/* ---------- Romlister ---------- */
const ROM = { sov: ["AK-avdeling", "BUK-rommet", "Festsalen", "Trapperommet"], vask: ["WC", "Garderobe og badstue", "Foajeen", "Festsalen", "Gymsalen", "Kjøkken", "AK-avdeling", "BUK-rommet", "Trapperommet", "Trappeoppgang", "Hovedsalen"] };
const RT = { sov: "Soving", vask: "Vask" };
const nyeRom = k => ({ rom: ROM[k].map(navn => ({ id: uid(), navn, ansv: "" })), hvem: {} });
const R = lagre("romliste", "t-rom", () => ({ vis: false, ekstra: [], sov: nyeRom("sov"), vask: nyeRom("vask") }),
  d => ({ vis: !!d.vis, ekstra: Array.isArray(d.ekstra) ? d.ekstra : [], ...Object.fromEntries(["sov", "vask"].map(k => [k, { rom: Array.isArray(d[k]?.rom) ? d[k].rom : [], hvem: obj(d[k]?.hvem) }])) }), () => renderR());
R.etter = () => window.AFK.loadPublic();
let liste = "sov";
const folk = () => [...S.adm.deltakere.map(p => ({ id: p.id, navn: p.navn, u18: p.alder === "Under 18", venter: !window.AFK.erPameldt(p) })), ...R.d.ekstra.map(x => ({ ...x, u18: false }))].sort((a, b) => a.navn.localeCompare(b.navn, "no"));
function renderR() {
  if (!R.d) return;
  const L = R.d[liste], F = folk(), i = id => F.filter(p => L.hvem[p.id] === id), uten = F.filter(p => !L.rom.some(r => r.id === L.hvem[p.id]));
  $("ro-vis").checked = R.d.vis;
  document.querySelectorAll("[data-ro]").forEach(b => { b.classList.toggle("on", b.dataset.ro === liste); b.setAttribute("aria-pressed", b.dataset.ro === liste); });
  $("ro-status").textContent = F.length ? uten.length ? uten.length + " av " + F.length + " mangler plass på lista." : "Alle " + F.length + " er fordelt." : "Ingen er påmeldt ennå.";
  $("ro-folk").innerHTML = F.map(p => "<li><span>" + esc(p.navn) + (p.u18 ? ' <small class="muted">under 18</small>' : "") + (p.venter ? ' <small class="venter">venter på betaling</small>' : "") + '</span><select data-rop="' + esc(p.id) + '" aria-label="' + esc(RT[liste] + ": " + p.navn) + '"><option value="">Velg rom</option>' + L.rom.map(r => '<option value="' + esc(r.id) + '"' + (L.hvem[p.id] === r.id ? " selected" : "") + ">" + esc(r.navn) + "</option>").join("") + "</select></li>").join("");
  $("ro-rom").innerHTML = L.rom.map(r => { const p = i(r.id); return '<div class="p-row"><div class="p-top"><b>' + esc(r.navn) + '</b><span class="muted small">' + p.length + " stk" + (p.length ? ", " + p.filter(x => x.u18).length + " under 18" : "") + '</span></div><p class="small">' + (esc(p.map(x => x.navn).join(", ")) || '<span class="muted">Ingen ennå</span>') + '</p><label>Ansvarlig for rommet<input data-roa="' + esc(r.id) + '" maxlength="80" value="' + esc(r.ansv || "") + '" autocomplete="off"></label></div>'; }).join("");
  if (document.activeElement !== $("ro-navn")) $("ro-navn").value = L.rom.map(r => r.navn).join("\n");
  if (document.activeElement !== $("ro-ekstra")) $("ro-ekstra").value = R.d.ekstra.map(x => x.navn).join("\n");
}
document.querySelector("#t-rom .chips").addEventListener("click", e => { const k = e.target.dataset.ro; if (k) { document.activeElement?.blur?.(); liste = k; renderR(); } });
$("ro-vis").addEventListener("change", e => { R.d.vis = e.target.checked; R.save(true, false); });
$("ro-folk").addEventListener("change", e => { const id = e.target.dataset.rop; if (!id) return; const h = R.d[liste].hvem; if (e.target.value) h[id] = e.target.value; else delete h[id]; renderR(); [...$("ro-folk").querySelectorAll("select")].find(s => s.dataset.rop === id)?.focus({ preventScroll: true }); R.save(); });
$("ro-rom").addEventListener("change", e => { const r = R.d[liste].rom.find(x => x.id === e.target.dataset.roa); if (r) { r.ansv = e.target.value.trim(); R.save(); } });
// Rommene og de ekstra navnene beholder ID-en når navnet er likt, så ingen mister plassen sin
const medId = (navn, gamle, lag) => [...new Set(navn)].slice(0, 60).map(n => gamle.find(x => x.navn === n) || lag(n.slice(0, 80)));
$("ro-endre").addEventListener("submit", e => {
  e.preventDefault(); const L = R.d[liste]; document.activeElement?.blur?.();
  L.rom = medId(linjer($("ro-navn").value), L.rom, navn => ({ id: uid(), navn, ansv: "" }));
  R.d.ekstra = medId(linjer($("ro-ekstra").value), R.d.ekstra, navn => ({ id: "x" + uid(), navn }));
  renderR(); R.save(true, false);
});
// Voksne og ungdom fordeles hver for seg, alltid til rommet med færrest av dem, så blandingen blir jevn
$("ro-fordel").addEventListener("click", () => {
  const L = R.d[liste], F = folk(), ledig = F.filter(p => !L.rom.some(r => r.id === L.hvem[p.id])); if (!L.rom.length || !ledig.length) { toast("Alle er allerede fordelt."); return; }
  for (let i = ledig.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ledig[i], ledig[j]] = [ledig[j], ledig[i]]; }
  for (const u of [false, true]) for (const p of ledig.filter(x => x.u18 === u)) {
    const n = r => F.filter(x => L.hvem[x.id] === r.id), best = L.rom.map(r => ({ r, a: n(r).length, b: n(r).filter(x => x.u18 === u).length })).sort((a, b) => a.a - b.a || a.b - b.b)[0];
    L.hvem[p.id] = best.r.id;
  }
  renderR(); R.save(true, false);
});
$("ro-tom").addEventListener("click", async () => { if (await ask("Tømme lista for " + RT[liste].toLowerCase() + "?", "Alle mister rommet sitt. Rommene og de ansvarlige blir stående.")) { R.d[liste].hvem = {}; renderR(); R.save(true, false); } });
const romNavn = (r, kort) => { const n = folk().filter(p => R.d[liste].hvem[p.id] === r.id).map(p => p.navn); return kort ? forkort(n) : n; };
$("ro-kopi").addEventListener("click", () => copy(RT[liste] + ", " + S.ev.navn + "\n\n" + R.d[liste].rom.filter(r => romNavn(r).length).map(r => r.navn + (r.ansv ? " (ansvarlig: " + r.ansv + ")" : "") + "\n" + romNavn(r, true).map(n => "• " + n).join("\n")).join("\n\n"), "Lista er kopiert."));
$("ro-print").addEventListener("click", () => printHtml("<h1>" + (liste === "sov" ? "Romliste" : "Vaskeliste") + "</h1><p>" + esc(S.ev.navn) + " · " + esc(range()) + "</p><table><thead><tr><th>Rom</th><th>Ansvarlig</th><th>Navn</th></tr></thead><tbody>" + R.d[liste].rom.map(r => "<tr><td><b>" + esc(r.navn) + "</b></td><td>" + esc(r.ansv || "") + "</td><td>" + esc(romNavn(r).join(", ")) + "</td></tr>").join("") + "</tbody></table>"));

/* ---------- Ansvarsområder (fanen Forberedelser) ----------
   Hentet fra dokumentene i mappen «Ansvarsområder» i Drive. Utdaterte punkter (vaskedepositum, gebyr og krav om camp) er tatt bort. */
const OMR = [
  ["hoved", "Hovedansvarlig", ["Sørg for at alle ansvarsområdene blir gjennomført", "Følg opp at meldingene som skal sendes, blir sendt", "Vær bindeledd mellom de ansvarlige", "Vær bindeledd for avgjørelser som skal tas", "Ha minst ett fysisk møte før LANet", "Få alle med på vaskingen"],
    ["Trengs én. Gjerne samme person hver gang", "Avslutt LANet senest kl. 18 på søndag. Kl. 20 blir for sent for de fleste", "Start vasken rundt kl. 16"]],
  ["pamelding", "Påmelding", ["Sjekk at alle som kommer på LAN, har betalt", "Følg regelen om at alle betaler full pris, uten unntak"],
    ["Trengs én. Kan også ha ansvar andre steder", "Kan noen ikke betale selv, må noen andre betale for dem"]],
  ["komm", "Kommunikasjon", ["Send ut påmeldingen minst én måned før LANet", "Hold foreldrene oppdatert på alt som skal skje", "Sjekk at alle foreldrene er med i foreldregruppa", "Send «Regler for alle» til infogruppene og foreldregruppa før LANet", "Send påminnelse den dagen fristen går ut", "Send info til foreldrene om vasken på søndag", "Send programmet samme dag som fristen, eller dagen etter", "Send melding til foreldrene søndag morgen om at alle er med på vasken", "Si fra til foreldrene når vasken er ferdig og de kan hente"],
    ["Trengs én", "De som må dra før LANet er ferdig, gir beskjed og vasker en sone før de drar", "Skriv kanskje når LANet er slutt i programmet, ikke når vasken starter. Vasken bør starte 1–2 timer før slutt", "Trengs det en egen Telegram-gruppe for mentorene som skal på LANet?"]],
  ["brann", "Brannsikkerhet", ["Meld fra til brannvesenet minst 5 uker før LANet", "Gå gjennom brannsikkerheten når LANet starter"],
    ["Trengs én. Kan også ha ansvar andre steder", "Er presentasjonen om brannsikkerhet oppdatert?", "Er HMS-planen oppdatert?", "Er risikovurderingen oppdatert?"]],
  ["trivsel", "Trivsel", ["Åpne turneringspåmeldingen i god tid før LANet", "Skaff premier til vinnerne av turneringene", "Skaff premie til beste outfit", "Ta bilder av outfits som kan vinne, og legg dem i gruppa", "Kår beste outfit, normalt lørdag kveld, gjerne sammen med andre mentorer", "Del ut premiene lørdag kveld eller etter frokost søndag", "Avslutt turneringene lørdag kveld", "Sett i gang samspill: start et felles spill over mikrofonen, og bruk LAN-pakka", "Vurder en kort LAN-hype-video"],
    ["Trengs én. Kan også ha ansvar andre steder", "Budsjett: maks 25 kr per deltaker", "Spill å vurdere: CS 2, Brawlhalla, Minecraft, Rocket League, Fortnite, Battlefield 2, TrackMania, Super Smash Bros og Mecca Cameleon", "En turnering på én felles konsoll gjør at ingen trenger eget utstyr", "En konkurranse om flest poeng, for eksempel i Battlefield 2, gir mer samspill", "Få med mentorer som kan og liker spillet", "Ikke bruk for mye på premier når det er få turneringer. Ha heller litt igjen i kassa", "Forslag til premier: gavekort, klær, BUK-merch og morsomme tech-leker. Unngå tastatur, headset og lignende"]],
  ["rigg", "Rigg", ["Rigg opp nok bord og stoler til alle", "Sett fram søppelbøtter og pantestasjoner. Merk pantestasjonen tydelig", "Ta strøm fra flere kurser, så det ikke blir for mange PC-er på én", "Hold rømningsveiene frie", "Spill musikk under opprigg og nedrigg", "Pant alt etter LANet, og legg pengene inn i LAN-kassa i Vipps"],
    ["Trengs én eller to", "Ikke rigg opp før et møte i salen", "Få tak i nok folk til opprigget, helst 2–3 uker før", "Spør også mentorer som ikke er i LAN-Masters", "Lag en tegning, og få BUK til å hjelpe med rigg etter ungdomsmøtet?"]],
  ["mat", "Mat", ["Lag matbudsjett for hele LANet", "Kjøp inn maten", "Ha ansvar for serveringen", "Sett opp grupper som lager, serverer og rydder", "Vask kjøkkenet", "Kjøp inn og lag goodiebags", "Send melding i LAN-gruppa når maten er klar"],
    ["Bør være minst tre", "Budsjett: 200 kr per deltaker", "Maks 50 kr per goodiebag", "Husk glutenfritt og laktosefritt", "Bestilling av pizza på RA: regn 3–4 personer per pizza", "Husk dressing til pizzaen, drikke og dessert", "Kan noen voksne lage middag på lørdag?", "Skal det være mat på fredag, og søndag etter frokost?", "Kan Rema 1000 Stokke sponse? Da må vi reklamere, for eksempel på Instagram", "Vanlig oppsett: frokost og middag lørdag, frokost søndag"]],
  ["rom", "Romfordeling", ["Lag romliste for soving", "Lag liste over hvem som vasker hvor", "Send melding dagen før om at rommene må vaskes i god tid før søndagsmøtet, og at folk må stå opp tidsnok", "Sørg for at alle følger listene, både for soving og vask", "Få alle med på vaskingen"],
    ["Trengs én", "Fordel mentorer og ungdom jevnt på begge listene", "Hvilke rom kan brukes til soving?", "Hvilke rom skal vaskes?", "Bør soverommene vaskes før møtet på søndag?"]]
];
const pkt = l => l.map((t, i) => ({ id: "p" + i, t, ok: false }));
const stdOmr = () => OMR.map(([id, navn, opp, vite]) => ({ id, navn, hvem: "", opp: pkt(opp), vite: pkt(vite) }));
const A = lagre("ansvar", "ansvar", stdOmr, d => Array.isArray(d) ? d.map(x => ({ id: x.id, navn: x.navn || "", hvem: x.hvem || "", opp: x.opp || [], vite: x.vite || [] })) : stdOmr(), () => renderA());
A.etter = () => { $("an-t").textContent = anStatus(); window.AFK_A.husk(); };
let mal = null;
const anStatus = () => { const m = A.d.filter(x => !x.hvem).length; return m ? m + " av " + A.d.length + " områder mangler navn." : "Alle områdene har navn."; };
const omrStatus = o => (o.hvem || "Mangler navn") + " · " + o.opp.filter(x => x.ok).length + "/" + o.opp.length;
function renderA() {
  if (!A.d) return;
  const apne = new Set([...document.querySelectorAll("#an-liste details[open]")].map(d => d.dataset.o));
  const kryss = (o, k) => '<ul class="checklist">' + o[k].map(x => '<li><label class="chk' + (x.ok ? " done" : "") + '"><input type="checkbox" data-ok="' + k + '" data-p="' + esc(x.id) + '"' + (x.ok ? " checked" : "") + "><span>" + esc(x.t) + "</span></label></li>").join("") + "</ul>";
  $("an-t").textContent = anStatus();
  $("an-liste").innerHTML = A.d.map(o => { const oid = esc(o.id); return '<details class="panel del-boks" data-o="' + oid + '"' + (apne.has(o.id) ? " open" : "") + "><summary><h3>" + esc(o.navn) + '</h3><span class="' + (o.hvem ? "" : "tom") + '">' + esc(omrStatus(o)) + "</span></summary>" +
    '<label>Hvem har ansvaret?<input data-hvem maxlength="120" value="' + esc(o.hvem) + '" placeholder="Navn, gjerne flere" autocomplete="off"></label>' +
    "<h4>Oppgaver</h4>" + (o.opp.length ? kryss(o, "opp") : '<p class="muted">Ingen oppgaver.</p>') + (o.vite.length ? "<h4>Ting å vite og vurdere</h4>" + kryss(o, "vite") : "") +
    '<details class="fold" data-o="' + oid + '-e"' + (apne.has(o.id + "-e") ? " open" : "") + '><summary>Endre området</summary><form data-omr="' + oid + '"><label>Navn på området<input name="navn" maxlength="60" value="' + esc(o.navn) + '"></label><label>Oppgaver, én per linje<textarea name="opp" rows="6">' + esc(o.opp.map(x => x.t).join("\n")) + '</textarea></label><label>Ting å vite, én per linje<textarea name="vite" rows="6">' + esc(o.vite.map(x => x.t).join("\n")) + '</textarea></label><div class="actions"><button type="submit" class="red">Lagre området</button><button type="button" class="danger" data-fjern>Slett området</button></div></form></details></details>'; }).join("");
  vis("an-mal", mal?.length);
}
const omr = n => A.d.find(o => o.id === n.closest("details.del-boks[data-o]")?.dataset.o);
$("an-liste").addEventListener("change", e => {
  const o = omr(e.target); if (!o) return;
  if ("hvem" in e.target.dataset) o.hvem = e.target.value.trim();
  else if (e.target.dataset.ok) { const x = o[e.target.dataset.ok].find(y => y.id === e.target.dataset.p); x.ok = e.target.checked; e.target.closest("label").classList.toggle("done", x.ok); }
  else return;
  const s = e.target.closest("details.del-boks").querySelector("summary span"); s.textContent = omrStatus(o); s.classList.toggle("tom", !o.hvem); A.save();
});
$("an-liste").addEventListener("submit", e => {
  e.preventDefault(); const o = omr(e.target), f = e.target.elements, navn = f.navn.value.trim(); if (!navn) { toast("Området må ha et navn."); return; }
  const punkter = (t, g) => [...new Set(linjer(t))].slice(0, 40).map(x => g.find(y => y.t === x) || { id: uid(), t: x.slice(0, 250), ok: false });
  o.navn = navn; o.opp = punkter(f.opp.value, o.opp); o.vite = punkter(f.vite.value, o.vite); e.target.closest(".fold").open = false; renderA(); A.save(true, false);
});
$("an-liste").addEventListener("click", async e => { if (!("fjern" in e.target.dataset)) return; const o = omr(e.target); if (await ask("Slette " + o.navn + "?", "Navnet, oppgavene og avkrysningene forsvinner for dette LANet.")) { A.d = A.d.filter(x => x !== o); renderA(); A.save(true); } });
$("an-ny").addEventListener("submit", e => { e.preventDefault(); const navn = $("an-navn").value.trim(); if (!navn) return; A.d.push({ id: uid(), navn, hvem: "", opp: [], vite: [] }); $("an-navn").value = ""; renderA(); A.save(true); [...document.querySelectorAll("#an-liste>details")].at(-1).open = true; });
$("an-kopi").addEventListener("click", () => copy("Ansvar på " + S.ev.navn + "\n\n" + A.d.map(o => o.navn + ": " + (o.hvem || "ingen ennå")).join("\n"), "Lista er kopiert."));
$("an-mal").addEventListener("click", async () => { if (await ask("Bruke områdene fra forrige LAN?", "Områdene og oppgavene byttes ut med dem fra forrige LAN. Navnene og avkrysningene du har nå, forsvinner.")) { A.d = JSON.parse(JSON.stringify(mal)); renderA(); A.save(true, false); } });
async function lastAnsvar() { if (!paa()) return; const [m] = await Promise.all([hent("ansvarMal"), A.hent()]); mal = Array.isArray(m.verdi) ? m.verdi : null; renderA(); window.AFK_A.husk(); }

/* ---------- Vinnere til Hall of fame, og svar fra deltakerne ---------- */
const tilLinje = v => (v.hva ? v.hva + ": " : "") + v.hvem;
const fraLinje = l => { const i = l.lastIndexOf(": "); return i < 0 ? { hva: "", hvem: l } : { hva: l.slice(0, i), hvem: l.slice(i + 2) }; };
let vinnereHentet = false;
async function lastVinnere() {
  if (!paa() || vinnereHentet) return;
  const [t, p] = await Promise.all([hent("turneringer"), hent("premier")]), T = t.verdi || [], v = T.map(x => ({ hva: x.navn, hvem: plass(x, 1) }));
  for (const x of p.verdi?.liste || []) if (x.vinner && x.kilde !== "hjul" && !/^t:.*:1$/.test(x.kilde)) v.push({ hva: x.navn, hvem: forkort([x.vinner])[0] });
  $("vinnere").value = v.filter(x => x.hvem).map(tilLinje).join("\n"); vinnereHentet = true;
}
async function lastSvar() {
  if (!paa()) return;
  const { svar } = await api("tilbakeSvar", { kode: S.kode }), g = new Map(); for (const x of svar) g.set(x.lan, [...(g.get(x.lan) || []), x]);
  const li = (t, l) => l.length ? "<h4>" + t + "</h4><ul class=\"mini\">" + l.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
  $("svar-liste").innerHTML = [...g.values()].reverse().map(l => { const snitt = l.reduce((n, x) => n + x.karakter, 0) / l.length; return '<details class="fold"><summary>' + esc(l[0].navn) + ": " + snitt.toLocaleString("no-NO", { maximumFractionDigits: 1 }) + " av 5 · " + l.length + " svar</summary>" + li("Hva var bra?", l.map(x => x.bra).filter(Boolean)) + li("Hva kan bli bedre?", l.map(x => x.bedre).filter(Boolean)) + "</details>"; }).join("") || '<p class="muted">Ingen svar ennå. Deltakerne kan svare fra siste dag av LANet og tre uker fram.</p>';
}

/* ---------- Kobling til resten ---------- */
const FANE = { turn: ["f-tur-mer", lastTurnering], rom: ["t-rom", async () => { if (paa()) { await R.hent(); renderR(); } }], prep: ["ansvar", lastAnsvar], slutt: ["hall-boks", lastVinnere], erf: ["svar-boks", lastSvar] };
const apne = t => { const f = FANE[t]; if (f) { sperre(f[0]); hentFane(f[0], f[1]); } };
document.querySelector(".admin-nav").addEventListener("click", e => apne(e.target.closest("[data-t]")?.dataset.t));
addEventListener("beforeunload", e => { if (lagrere.some(l => l.ulagret())) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("afk-ut", () => lagrere.forEach(l => l.glem()));
window.AFK_N = {
  lagre,
  ansvarlig: id => A.d?.find(o => o.id === id)?.hvem || "",
  MER, paa, renderPublic, renderFerdig,
  /** Teksten ved QR-koden på storskjermen mens LANet varer, ellers null. Koden går til «Jeg er påmeldt», som følger programmet på samme måte. */
  skjermQr() {
    if (phase() !== "pagar" || !harBarn()) return null;
    const F = lanFase(), l = ["program", S.romVis && "rom", (S.tur.length || S.harTur) && "turneringer"].filter(Boolean);
    if (F.f === "vask") return F.hent && F.n >= F.hent.at && S.tilbake ? "Skann og si hva du syntes om LANet!" : vaskNaa(F) ? "Skann og se hva du skal vaske!" : "Skann og se vasken og når du kan bli hentet!";
    return "Skann og se " + (l.length > 1 ? l.slice(0, -1).join(", ") + " og " + l.at(-1) : "programmet") + "!";
  },
  /** Vinnerne som sendes med når LANet avsluttes. */
  async vinnere() { if (!paa()) return undefined; await lastVinnere(); return linjer($("vinnere").value).map(fraLinje); },
  glem() { lagrere.forEach(l => l.glem()); for (const L of [V, TP, R, A]) L.d = null; stemmer = {}; vinnereHentet = false; $("vinnere").value = ""; },
  /** Hall of fame for et tidligere LAN, i skjemaet under Alle LAN */
  hallTekst: id => (S.hall?.[id] || []).map(tilLinje).join("\n"),
  async lagreHall(id, tekst) {
    if (!paa() || !id || tekst.trim() === this.hallTekst(id)) return;
    const v = linjer(tekst).slice(0, 40).map(fraLinje);
    for (let i = 0; i < 4; i++) { const j = await hent("hall"), h = obj(j.verdi); if (v.length) h[id] = v; else delete h[id]; if (!(await api("dataSet", { kode: S.kode, key: "hall", verdi: h, ...(j.rev ? { rev: j.rev } : {}) })).konflikt) { S.hall = h; return; } }
    throw new Error("Vinnerne ble ikke lagret, fordi noen andre lagrer samtidig. Prøv igjen.");
  },
  mangler: () => A.d ? A.d.filter(x => !x.hvem).length : 0
};
renderPublic(); apneMin();
})();
