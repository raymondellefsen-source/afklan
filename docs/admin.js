// Admin: skjemaer med «Ikke lagret ennå», forberedelser, pengeoversikt, utskrift, avslutning og erfaringer.
(() => {
const { sierBetalt, std: stdTekst, egen, PRAKTISK, huskKode, TG, tgPerson, samleInfo, erRed, TEKSTER, RULES, rules, dateTile, lastScript, api, S, $, esc, toast, ask, copy, SERVER, apply, render, loadAdmin, phase, today, span, range, fd, sortKey } = window.AFK;
const kr = n => (n < 0 ? "− " : "") + Math.abs(n).toLocaleString("no-NO") + " kr";
const linjer = t => String(t || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const get = async key => (await api("dataGet", { kode: S.kode, key })).verdi;
const put = (key, verdi) => api("dataSet", { kode: S.kode, key, verdi });

/* ---------- Ikke lagret ennå ----------
   Hvert skjema er en gruppe. Er noe endret, vises en påminnelse i skjemaet og en prikk på fanen. */
const G = {};
const val = e => e.type === "checkbox" ? e.checked : e.value;
const put1 = (e, v) => { if (e.type === "checkbox") e.checked = !!v; else e.value = v ?? ""; };
const now = g => g.ids.map(id => val($(id)));
const changed = g => !!g.saved && now(g).some((v, i) => v !== g.saved[i]);

function watch(key, name, tab, form, ids, save) {
  const g = G[key] = { ids, tab, form, saved: null };
  const note = g.note = document.createElement("div");
  note.className = "unsaved hide"; note.setAttribute("role", "status");
  note.innerHTML = "<span>Ikke lagret ennå: " + esc(name) + '</span><div class="actions"><button type="button" class="sm">Angre</button><button type="submit" class="sm red">Lagre nå</button></div>';
  form.append(note);
  note.querySelector("button").addEventListener("click", async () => {
    if (!await ask("Angre endringene?", "Det som ikke er lagret i «" + name + "», forsvinner.")) return;
    ids.forEach((id, i) => put1($(id), g.saved[i])); check(); g.after?.();
  });
  form.addEventListener("input", () => { check(); g.after?.(); });
  form.addEventListener("change", check);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const b = [...form.querySelectorAll("[type=submit]")]; b.forEach(x => x.disabled = true);
    const sent = now(g);
    try { await save(); g.saved = sent; toast("Lagret: " + name); render(); }
    catch (err) { toast(err.message); }
    finally { b.forEach(x => x.disabled = false); check(); }
  });
  return g;
}
// Fyller ut skjemaet, men aldri over noe som ikke er lagret
function fill(key, values) {
  const g = G[key]; if (changed(g)) return;
  g.ids.forEach((id, i) => put1($(id), values[i])); g.saved = now(g);
}
function check() {
  const tabs = new Set();
  for (const g of Object.values(G)) { const c = changed(g); g.note.classList.toggle("hide", !c); if (c) tabs.add(g.tab); }
  document.querySelectorAll(".admin-nav [data-t]").forEach(b => b.classList.toggle("has-unsaved", tabs.has(b.dataset.t)));
}
addEventListener("beforeunload", e => { if (Object.values(G).some(changed)) { e.preventDefault(); e.returnValue = ""; } });

/* ---------- Innstillinger: neste LAN, påmelding og kontakt ---------- */
const SAMMEN = [["info", "telegram", "kontakttg", "kontaktring"], ["open", "apner"]]; // lagres i samme celle, eller henger sammen (tilArk)
const FELT = {
  settings: ["navn", "sted", "fra", "til", "kontaktnavn", "kontakttlf", "kontakttg", "kontaktring", "info", "telegram", "agenda", "ansvarlige", "pakkeliste"],
  signup: ["open", "apner", "frist", "pris", "vipps"],
  site: ["kontaktepost", "gruppe"]
};
// «@navn», «t.me/navn» og «navn» blir til navn
const tgNavn = v => v.trim().replace(/^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i, "").replace(/^@/, "").replace(/\/$/, "");
const tgSjekk = v => { const n = tgNavn(v); if (n && !/^[a-z]\w{3,31}$/i.test(n)) throw new Error("Brukernavnet på Telegram kan bare ha bokstavene a–z, tall og understrek."); return n; };
const saveEv = key => async () => {
  const ev = {}; for (const k of FELT[key]) if (k !== "vipps" || erRed()) ev[k] = val($("s-" + k));
  if ("pris" in ev) ev.pris = ev.pris === "" ? 300 : +ev.pris;
  if (key === "signup") tilArk(ev);
  if (ev.fra && ev.til && ev.til < ev.fra) throw new Error("Siste dag må være etter første dag.");
  if (ev.apner && ev.frist && ev.frist < ev.apner) throw new Error("Fristen må være etter at påmeldingen åpner.");
  if (ev.gruppe && !/^https:\/\//i.test(ev.gruppe)) throw new Error("Lenken til info-gruppa må begynne med https://");
  if (ev.telegram) {
    ev.telegram = ev.telegram.replace(/^(https?:\/\/)?/i, "https://");
    if (!TG.test(ev.telegram)) throw new Error("Lenken til Telegram-gruppa må begynne med https://t.me/");
  }
  if ("kontakttg" in ev) ev.kontakttg = tgSjekk(ev.kontakttg);
  if (samleInfo(ev).info?.length > 598) throw new Error("«Mer informasjon» er for lang. Kort den ned litt.");
  // Ansvarlig og kontaktperson er samme person. Et annet navn fra før blir stående til admin har valgt i renderAnsv().
  if (key === "settings" && (!ev.ansvarlige || ev.ansvarlige === (S.adm.ev.kontaktnavn || ""))) ev.ansvarlige = ev.kontaktnavn;
  // Bare det som er endret, sendes. Ellers ville skjemaet lagt tilbake gamle verdier over det en annen admin nettopp har lagret.
  const g = G[key], endret = k => { const i = g.ids.indexOf("s-" + k); return i < 0 || !g.saved || val($(g.ids[i])) !== g.saved[i]; };
  const send = {};
  for (const k in ev) if ((SAMMEN.find(p => p.includes(k)) || [k]).some(endret) || k === "ansvarlige" && ev[k] !== (S.adm.ev.ansvarlige || "")) send[k] = ev[k];
  const j = await api("settings", { kode: S.kode, ev: send });
  // En eldre Apps Script-versjon hopper over felt den ikke kjenner. Da skal det ikke stå «Lagret».
  const lost = FELT[key].filter(k => send[k] && !(k in j.ev));
  S.adm.ev = j.ev; apply({ ev: j.ev });
  if (lost.length) throw new Error("Noe ble ikke lagret, fordi Apps Script må oppdateres. Se beskjeden øverst.");
};
watch("settings", "Neste LAN", "neste", $("settings"), FELT.settings.map(k => "s-" + k), saveEv("settings")).after = () => { renderAnsv(); renderDeler(); renderTg(); };
// Hva som står i delene som er lagt sammen, så ingen må åpne dem for å se om noe mangler
function renderDeler() {
  const v = k => $("s-" + k).value.trim(), ant = (n, en, fl) => n + " " + (n === 1 ? en : fl), sett = (k, t, tom) => { const n = $("f-" + k + "-t"); n.textContent = t || tom; n.classList.toggle("tom", !t); };
  const l = linjer(v("agenda")), p = l.filter(x => /^\d{1,2}[:.]\d{2}/.test(x)).length;
  sett("ansv", [v("kontaktnavn"), v("kontakttlf")].filter(Boolean).join(", "), "Ikke lagt inn");
  sett("tg", v("telegram") && "Lagt inn", "Ikke lagt inn");
  sett("prog", l.length && ant(p, "punkt", "punkter"), "Ikke lagt inn");
  sett("pakk", v("pakkeliste") ? ant(linjer(v("pakkeliste")).length, "ting", "ting") : "Standardlista");
}
// Står det et annet navn som ansvarlig fra før (eller fra planen), velger admin om det skal brukes. Det har bare vært synlig for admin.
function renderAnsv() {
  const g = $("s-ansvarlige").value, n = $("s-kontaktnavn").value.trim();
  $("ansv-navn").textContent = g; $("ansv-for").classList.toggle("hide", !g || g === n || g === (S.adm?.ev.kontaktnavn || ""));
}
const settAnsv = bruk => { if (bruk) $("s-kontaktnavn").value = $("s-ansvarlige").value.slice(0, 80); $("s-ansvarlige").value = ""; check(); renderAnsv(); };
$("ansv-bruk").addEventListener("click", () => settAnsv(true));
$("ansv-fjern").addEventListener("click", () => settAnsv(false));
watch("signup", "Påmelding", "pam", $("signup"), FELT.signup.map(k => "s-" + k), saveEv("signup")).after = renderBryter;
// En dato åpner alltid påmeldingen av seg selv, og bryteren åpner den med en gang. Arket har bare «open» og «apner», og åpner når open er på
// og datoen er nådd. Derfor lagres en dato fram i tid alltid med open på, og «åpne nå» setter datoen til i dag.
const bryterPa = e => !!e.open && !(e.apner > today());
function tilArk(ev) { if (ev.apner > today()) { if (ev.open) ev.apner = today(); ev.open = true; } }
// Linjen under bryteren sier hva som skjer med det som står i skjemaet nå, også før det er lagret
function renderBryter() {
  const pa = $("s-open").checked, apner = $("s-apner").value, frist = $("s-frist").value, senere = apner > today(), ute = frist && frist < today();
  $("s-open-t").textContent = pa && S.status === "apen" ? "Påmeldingen er åpen" : "Åpne med en gang";
  $("s-open-h").textContent = pa ? "Slå av for å stenge." : "Trenger ingen dato.";
  const n = $("s-status"); n.classList.toggle("ok", !ute && (pa || senere));
  n.innerHTML = phase() === "ingen" && S.ev.fra ? "<b>Stengt:</b> LANet er over."
    : ute ? "<b>Stengt:</b> Fristen var " + fd(frist) + "."
    : pa && S.status === "fullt" ? "<b>Fullt:</b> Alle plassene er tatt." + (paFirebase() ? "" : " Grensen står som «maks» i fanen «Innstillinger» i regnearket.")
    : pa ? "<b>" + (S.status === "apen" ? "Åpen nå" : "Åpner med en gang du lagrer") + "</b>" + (frist ? ", til og med " + fd(frist) : "") + "." + (senere ? " Datoen " + fd(apner) + " brukes ikke." : "")
    : senere ? "<b>Åpner av seg selv " + fd(apner) + ".</b> Ingen kan melde seg på før det. Fjern datoen hvis den ikke skal åpne."
    : S.status === "apen" ? "<b>Stenger med en gang du lagrer.</b>" : "<b>Ikke åpen.</b> Velg en dato, eller slå på bryteren.";
}
// Ny dato: er den nådd, er påmeldingen åpen, og er den fram i tid, venter den
$("s-apner").addEventListener("change", e => { if (e.target.value) $("s-open").checked = e.target.value <= today(); renderBryter(); check(); });
const GEN = ["gnavn", "gtlf", "gtg", "gring"]; // ligger i tekstene på siden, se genKontakt() i app.js
const medTekster = v => { const u = { ...S.tx }; for (const k in v) if (v[k]) u[k] = v[k]; else delete u[k]; return u; };
watch("site", "Generell kontakt", "side", $("site"), [...FELT.site, ...GEN].map(k => "s-" + k), async () => {
  const gtg = tgSjekk($("s-gtg").value), v = medTekster({ gnavn: $("s-gnavn").value.trim(), gtlf: $("s-gtlf").value.trim(), gtg, gring: $("s-gring").checked ? "ja" : "" });
  await saveEv("site")(); await put("tekster", v); S.tx = v;
}).after = renderTg;
// Viser hva kontaktknappen gir, også før det er lagret, så admin kan prøve lenken selv
function renderTg() {
  for (const [ut, tlf, tg, ring] of [["tgp-lan", "kontakttlf", "kontakttg", "kontaktring"], ["tgp-gen", "gtlf", "gtg", "gring"]]) {
    const k = { tlf: $("s-" + tlf).value.trim(), tg: tgNavn($("s-" + tg).value), ring: $("s-" + ring).checked }, l = tgPerson(k);
    $(ut.replace("tgp", "tgo")).classList.toggle("hide", !!k.tg || k.ring); // gjelder bare når nummeret skal brukes på Telegram
    $(ut).innerHTML = l ? (k.tlf ? "Kontaktknappen åpner en boks med valgene «Ring» og «Skriv på Telegram». " : "") + "Telegram åpner <b>" + esc(l.slice(8)) + '</b>. <a href="' + esc(l) + '" target="_blank" rel="noopener">Prøv lenken</a>' + (k.tg ? "" : "<br>Kommer du ikke til riktig person? Skriv inn brukernavnet, eller be personen la andre finne seg med nummeret i Telegram (Personvern, Telefonnummer).")
      : k.tlf ? "Kontaktknappen åpner en boks med «Ring»." + (k.ring ? "" : " Skriv landkode foran nummeret hvis det skal åpne Telegram.") : "";
  }
}

/* ---------- Varsel på Telegram når noen trykker «Jeg har betalt» ----------
   Ligger i skjemaet for neste LAN, men lagres med en gang. Nøkkelen til boten og hvem som er bak hver mottaker, blir på serveren (endreVarsel() i Code.gs) */
const ROLLER = [
  ["hoved", "Hovedansvarlig", () => window.AFK_N?.ansvarlig("hoved")],
  ["pamelding", "Ansvarlig for påmelding", () => window.AFK_N?.ansvarlig("pamelding")],
  ["kontakt", "Kontaktperson for LANet", () => S.ev.kontaktnavn],
  ["gruppe", "Gruppa LAN-Masters", () => ""]
];
let kobling = null, vaSist = ""; // { hvem, lenke } mens en mottaker kobles til
function renderVarsel() {
  const v = S.adm.varsel, boks = $("f-varsel"); boks.classList.toggle("hide", !v); if (!v) return;
  const pa = ROLLER.filter(([k]) => v[k]?.pa), feil = pa.some(([k]) => v[k].feil), t = $("f-varsel-t");
  t.textContent = !v.bot ? "Ikke satt opp" : feil ? "Kom ikke fram" : pa.length ? pa.length + (pa.length === 1 ? " mottaker" : " mottakere") : "Ingen får varsel"; t.classList.toggle("tom", !pa.length || feil);
  const knapp = (g, k, txt, kl) => '<button type="button" class="sm' + (kl || "") + '" data-va="' + g + '" data-hvem="' + k + '">' + txt + "</button>";
  const rad = ([k, tittel, navn]) => {
    const m = v[k], hvem = navn() || "", lik = !m && hvem && ROLLER.find(([x, , n]) => x !== k && v[x] && (n() || "").toLowerCase() === hvem.toLowerCase());
    const under = m ? (m.feil ? "Siste varsel kom ikke fram til " + m.navn + ". Koble til på nytt." : (m.pa ? "Går til " : "Slått av for ") + m.navn + " på Telegram") : lik ? hvem + " får det allerede som " + lik[1].toLowerCase() + "." : hvem ? hvem + " har ikke trykket Start ennå" : k === "gruppe" ? "Boten er ikke med i gruppa ennå" : "Ikke noe navn lagt inn ennå";
    return '<div class="va-rad' + (m?.feil ? " feil" : "") + '"><div><strong>' + tittel + ' <span class="va-merke' + (m ? " ok" : "") + '">' + (m ? "Koblet til" : lik ? "Trengs ikke" : "Mangler") + "</span></strong><small>" + esc(under) + '</small></div><div class="actions">' + (m ? (m.feil ? knapp("kobling", k, "Koble til") : "") + knapp("fjern", k, "Fjern") + '<input type="checkbox" class="switch" data-va-pa="' + k + '" aria-label="Varsel til ' + tittel + '"' + (m.pa ? " checked" : "") + ">" : lik ? "" : knapp("kobling", k, "Koble til")) + "</div>" +
      (kobling?.hvem === k ? '<div class="va-steg"><ol class="how"><li><span>' + (k === "gruppe" ? "Åpne lenken på en mobil eller PC som er med i gruppa. Velg gruppa LAN-Masters, og legg til boten." : "Er det deg, trykker du «Åpne i Telegram». Er det en annen, kopierer du meldingen og sender den til personen.") + "</span></li><li><span>" + (k === "gruppe" ? "Du må ha lov til å legge til medlemmer i gruppa." : "Personen åpner lenken og trykker <b>Start</b> i Telegram. Det må gjøres selv, ellers får ikke boten lov til å skrive.") + '</span></li><li><span>Kom tilbake hit og trykk «Sjekk koblingen».</span></li></ol><div class="actions"><a class="btn sm" href="' + esc(kobling.lenke) + '" target="_blank" rel="noopener">Åpne i Telegram</a>' + (k === "gruppe" ? "" : knapp("kopier", k, "Kopier melding med lenken")) + knapp("sjekk", k, "Sjekk koblingen", " red") + knapp("avbryt", k, "Avbryt") + "</div></div>" : "") + "</div>";
  };
  const h = !v.bot ? (erRed() ? '<ol class="how"><li><span>Åpne <a href="https://t.me/BotFather" target="_blank" rel="noopener">BotFather</a> i Telegram, trykk Start og send <b>/newbot</b>.</span></li><li><span>Skriv et navn, for eksempel «AFK LAN varsel». Skriv så et brukernavn som slutter på «bot».</span></li><li><span>Du får en lang nøkkel. Kopier den, lim den inn her og trykk Lagre. Ikke send den til noen.</span></li></ol><label>Nøkkelen fra BotFather<input id="va-nokkel" type="password" maxlength="100" autocomplete="new-password"><span class="hint">Lagres på serveren og vises aldri igjen.</span></label><div class="actions">' + knapp("bot", "", "Lagre", " red") + "</div>" : '<p class="note">Redaktøren må legge inn Telegram-boten først.</p>')
    : ROLLER.map(rad).join("") + '<p class="hint">Du kan velge flere. Har samme person flere roller, kommer det bare én melding.</p><details class="fold" id="va-bytte"><summary>Når dere bytter personer til neste LAN</summary><ol class="how"><li><span>Når LANet avsluttes, fjernes personene av seg selv. Gruppa blir stående.</span></li><li><span>Legg inn navnene for det nye LANet: kontaktpersonen her under «Ansvarlig for LANet», og de andre under Forberedelser.</span></li><li><span>Trykk «Koble til» ved rollen, og send meldingen til personen.</span></li><li><span>Personen åpner lenken og trykker <b>Start</b> i Telegram.</span></li><li><span>Trykk «Sjekk koblingen». Da får personen en bekreftelse på Telegram, og det står «Koblet til» her.</span></li></ol><p class="muted">Bytter dere midt i et LAN, trykker du «Fjern» ved den gamle først.</p></details><div class="actions">' + (pa.length ? knapp("prove", "", "Send en prøve") : "") + (erRed() ? knapp("botbort", "", "Fjern boten") : "") + "</div>";
  if (h !== vaSist) { const apen = $("va-bytte")?.open; vaSist = h; $("va-innhold").innerHTML = h; if (apen && $("va-bytte")) $("va-bytte").open = true; }
}
async function varsel(gjor, data, knapp) {
  if (knapp) knapp.disabled = true;
  try { const j = await api("varsel", { kode: S.kode, gjor, ...data }); S.adm.varsel = j.varsel; return j; }
  catch (err) { toast(err.message); }
  finally { if (knapp) knapp.disabled = false; }
}
$("va-innhold").addEventListener("click", async e => {
  const b = e.target.closest("[data-va]"); if (!b) return;
  const g = b.dataset.va, hvem = b.dataset.hvem;
  if (g === "kopier") { copy("Hei! Åpne lenken og trykk Start, så får du en melding på Telegram når noen sier at de har betalt for " + S.ev.navn + ". Lenken virker i ett døgn.\n\n" + kobling.lenke, "Meldingen er kopiert."); return; }
  if (g === "avbryt") kobling = null;
  if (g === "kobling") { const j = await varsel(g, { hvem }, b); if (j) kobling = { hvem, lenke: j.lenke }; }
  if (g === "sjekk") { const j = await varsel(g, { hvem }, b); if (j) { if (j.funnet) kobling = null; toast(j.funnet ? "Koblet til: " + j.varsel[hvem].navn : hvem === "gruppe" ? "Boten er ikke lagt til i gruppa ennå." : "Ingen har trykket Start ennå."); } }
  if (g === "fjern") { if (!await ask("Fjerne mottakeren?", S.adm.varsel[hvem].navn + " får ikke flere varsler. Dere kan koble til på nytt når som helst.")) return; await varsel(g, { hvem }, b); }
  if (g === "prove") { const j = await varsel(g, {}, b); if (j) toast(j.sendt ? "Prøven er sendt." : "Prøven kom ikke fram."); }
  if (g === "bot") { const n = $("va-nokkel").value.trim(); if (!n) { toast("Lim inn nøkkelen først."); return; } if (await varsel("bot", { nokkel: n }, b)) toast("Boten er lagt inn. Velg hvem som skal få varsel."); }
  if (g === "botbort") { if (!await ask("Fjerne boten?", "Alle varsler stopper, og mottakerne må kobles til på nytt med en ny bot.")) return; await varsel("bot", { nokkel: "" }, b); kobling = null; }
  renderVarsel();
});
$("va-innhold").addEventListener("change", async e => { const k = e.target.dataset.vaPa; if (!k) return; await varsel("slaa", { hvem: k, pa: e.target.checked }, e.target); vaSist = ""; renderVarsel(); });
// Enter i nøkkelfeltet skal lagre nøkkelen, ikke skjemaet for neste LAN
$("va-innhold").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "va-nokkel") { e.preventDefault(); $("va-innhold").querySelector('[data-va="bot"]').click(); } });

/* ---------- Forsinket program ---------- */
// Linjene i programmet som er i dag og ikke har startet. Før kl. 06 regnes natten med til dagen før.
function senere() {
  const l = $("s-agenda").value.split(/\r?\n/), ut = [], naa = new Date(Date.now() + (S.skew || 0));
  if (!S.ev.fra || phase() !== "pagar") return { l, ut };
  const dogn = new Date(naa.getTime() - 6 * 36e5); let dag = -1, forrige = -1, natt = 0;
  l.forEach((t, i) => {
    const m = t.trim().match(/^(\d{1,2})[:.](\d{2})/);
    if (!m) { if (t.trim()) { dag++; forrige = -1; natt = 0; } return; }
    if (dag < 0) dag = 0;
    const min = +m[1] * 60 + +m[2]; if (min < forrige) natt = 1; forrige = min;
    const d = new Date(S.ev.fra + "T00:00:00"); d.setDate(d.getDate() + dag);
    if (d.toDateString() !== dogn.toDateString()) return;
    d.setDate(d.getDate() + natt); d.setHours(+m[1], +m[2]);
    if (d > naa) ut.push(i);
  });
  return { l, ut };
}
$("utsett").addEventListener("click", e => {
  const min = +e.target.dataset.min; if (!min) return;
  const { l, ut } = senere();
  if (!ut.length) { toast("Alt på programmet i dag har startet."); return; }
  for (const i of ut) l[i] = l[i].replace(/^(\s*\d{1,2}[:.]\d{2})(\s*[-–]\s*\d{1,2}[:.]\d{2})?/, s => s.replace(/(\d{1,2})[:.](\d{2})/g, (_, h, m) => {
    const t = (+h * 60 + +m + min + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
  }));
  $("s-agenda").value = l.join("\n"); check(); renderDeler(); toast(ut.length + " punkter er flyttet. Husk å lagre.");
});

const pa = window.AFK.erPameldt;

/* ---------- Pengeoversikt ---------- */
const PENGER = ["mat", "premier", "annet"];
let penger = null;
watch("budget", "Pengeoversikt", "pam", $("budget"), PENGER.map(k => "g-" + k), async () => {
  const v = {}; for (const k of PENGER) v[k] = Math.max(0, +$("g-" + k).value || 0);
  await put("budsjett", v); penger = v;
}).after = renderPenger;
function renderPenger() {
  const P = S.adm?.deltakere || [], b = P.filter(p => p.betalt).length, u = P.length - b, pris = +S.ev.pris || 0;
  const ut = PENGER.map(k => [{ mat: "Mat", premier: "Premier", annet: "Annet" }[k], -Math.max(0, +$("g-" + k).value || 0)]);
  const rest = b * pris + ut.reduce((n, x) => n + x[1], 0);
  $("g-table").innerHTML = [["Betalt: " + b + " × " + kr(pris), kr(b * pris)], ["Venter på betaling: " + u, u ? "(" + kr(u * pris) + ")" : ""], ...ut.map(([l, n]) => [l, kr(n)])]
    .map(([l, n]) => "<tr><td>" + l + "</td><td>" + n + "</td></tr>").join("") + '<tr class="sum"><td>Igjen</td><td>' + kr(rest) + "</td></tr>";
}

$("g-hent").addEventListener("click", async () => {
  try {
    const l = (await get("premier"))?.liste || [], sum = l.reduce((n, p) => n + (+p.verdi || 0), 0);
    if (!sum) { toast("Ingen premier har verdi ennå. Legg det inn under Premier og storskjerm."); return; }
    $("g-premier").value = sum; check(); renderPenger();
  } catch (err) { toast(err.message); }
});

/* ---------- Forberedelser ---------- */
const SJEKK = ["Dato, sted, pris og program er lagt inn", "Dal Gård er bestilt", "LAN-Masters er på plass, og oppgavene er fordelt", "Påmeldingen er åpnet og delt i Telegram", "Mat er planlagt, og allergiene er sjekket", "Premiene er kjøpt og lagt inn", "Bordoppsettet er tegnet, og alle har plass", "Internett, svitsjer og kabler er testet", "Strøm og skjøteledninger er sjekket", "Romfordeling og brannrutiner er klare", "Storskjermen er testet på prosjektoren eller TV-en", "Deltakerliste og QR-plakat er skrevet ut", "Foreldrene har fått beskjed om vask og henting", "Vipps-kassen er sjekket"];
let sjekk = null;
const std = () => SJEKK.map(t => ({ t, ok: false }));
const listText = l => l.map(x => x.t).join("\n");
function setSjekk(l) { sjekk = l; fill("sjekk", [listText(l)]); renderSjekk(); check(); }
// Med avkrysningene for punkter som har samme tekst som før
const medKryss = (nye, l) => nye.map(t => ({ t, ok: !!l.find(x => x.t === t)?.ok }));
watch("sjekk", "Sjekkliste", "prep", $("cl-form"), ["cl-text"], async () => {
  const naa = await get("sjekkliste") || sjekk, l = medKryss([...new Set(linjer($("cl-text").value))].slice(0, 60).map(t => t.slice(0, 200)), naa);
  await put("sjekkliste", l); sjekk = l; renderSjekk();
});
function renderSjekk() {
  $("cl-progress").textContent = sjekk.filter(x => x.ok).length + " av " + sjekk.length + " er gjort.";
  renderHusk();
  $("cl-list").innerHTML = sjekk.map((x, i) => '<li><label class="chk' + (x.ok ? " done" : "") + '"><input type="checkbox" data-i="' + i + '"' + (x.ok ? " checked" : "") + "><span>" + esc(x.t) + "</span></label></li>").join("");
}
// Ett kryss om gangen, og listen hentes på nytt først, så to som krysser av samtidig ikke sletter for hverandre
let ko = Promise.resolve();
$("cl-list").addEventListener("change", e => {
  const x = sjekk[e.target.dataset.i], ok = e.target.checked; if (!x) return;
  x.ok = ok; renderSjekk();
  ko = ko.then(async () => {
    try {
      const l = await get("sjekkliste") || sjekk, y = l.find(z => z.t === x.t); if (y) y.ok = ok;
      await put("sjekkliste", l);
    } catch (err) { x.ok = !ok; renderSjekk(); toast("Sjekklisten: " + err.message); }
  });
});
$("cl-std").addEventListener("click", () => { $("cl-text").value = SJEKK.join("\n"); check(); });

// Det som bør gjøres nå, regnet ut fra datoene og det som mangler
function renderHusk() {
  const e = S.ev, P = S.adm.deltakere, ph = phase(), l = [], dager = d => Math.round((new Date(d + "T12:00") - new Date(today() + "T12:00")) / 864e5);
  const om = n => n <= 0 ? "i dag" : n === 1 ? "i morgen" : "om " + n + " dager", add = (t, tab) => l.push([t, tab]), ubet = P.filter(p => !pa(p)).length, sier = sierBetalt().length;
  if (sier) add(sier + " sier at de har betalt. Sjekk Vipps-kassa, og kryss av «Betalt».", "del");
  if (ph === "ingen") {
    if (P.length) add("LANet er over. Avslutt det når alle har betalt og vasket.", "slutt");
    else add("Neste LAN har ingen dato. Legg den inn, eller velg et LAN dere har planlagt.", S.lan.some(x => x.status === "kommende") ? "lan" : "neste");
  } else {
    const n = dager(e.fra), f = e.frist ? dager(e.frist) : null, igjen = (sjekk || []).filter(x => !x.ok).length;
    if (!e.agenda) add("Programmet er ikke lagt inn.", "neste");
    if (S.versjon >= SERVER && !e.kontaktnavn) add(e.ansvarlige ? "«" + e.ansvarlige + "» er ansvarlig, men vises ikke for deltakerne ennå." : "Ingen er satt opp som ansvarlig.", "neste");
    if (ph === "kommer") {
      if (!e.open && !(e.apner > today())) add(e.apner ? "Påmeldingen er stengt." : "Påmeldingen er ikke åpen, og har ingen åpningsdato.", "pam");
      else if (S.status === "snart") add("Påmeldingen åpner " + om(dager(e.apner)) + ". Del meldingen «Påmeldingen åpner snart».", "pam");
      if (!e.frist) add("Påmeldingen har ingen frist.", "pam");
      else if (S.status === "apen" && f <= 3) add("Fristen går ut " + om(f) + ". Send påminnelsen.", "pam");
      if (n <= 7) add("LANet starter " + om(n) + ". Send beskjeden til foreldrene om vask.", "pam");
      if (n <= 14 && P.some(p => p.info)) add("Sjekk allergiene før dere handler mat.", "del");
      if (n <= 14 && igjen) add(igjen + " punkter gjenstår på sjekklisten.", "");
    }
    const va = S.adm.varsel; if (va?.bot && !ROLLER.some(([k]) => va[k]?.pa)) add("Ingen får varsel på Telegram når noen sier at de har betalt.", "neste");
    const an = window.AFK_N?.mangler() || 0;
    if (an && ph === "kommer" && n <= 30) add(an + (an === 1 ? " ansvarsområde" : " ansvarsområder") + " mangler navn.", "");
    if (ubet - sier > 0) add((ubet - sier) + " venter på betaling. " + (ph === "pagar" || f !== null && f < 0 ? "Fristen er ute, så ta kontakt med " + (ubet - sier === 1 ? "deltakeren." : "dem.") : "Sjekk Vipps-kassa, og kryss av «Betalt»."), "del");
  }
  const mangler = P.filter(p => p.alder === "Under 18" && !(p.fnavn && p.ftlf)).length;
  if (mangler && ph !== "ingen") add(mangler + " under 18 mangler navn eller mobil til foresatt.", "del");
  $("husk-list").innerHTML = l.length ? l.map(([t, tab]) => "<li><span>" + esc(t) + "</span>" + (tab ? '<button type="button" class="sm" data-go="' + tab + '">Åpne</button>' : "") + "</li>").join("") : '<li class="muted">Ingenting haster nå.</li>';
}
$("husk-list").addEventListener("click", e => { if (e.target.dataset.go) go(e.target.dataset.go); });

function renderPrep() {
  renderHusk();
  const alle = S.adm.deltakere, P = alle.filter(pa), v = alle.length - P.length, u = P.filter(p => p.alder === "Under 18").length;
  $("prep-stats").innerHTML = [["Påmeldt", P.length], ["Venter på betaling", v], ["Under 18", u], ["18+", P.length - u]].map(([l, n]) => "<div><b>" + n + "</b><small>" + l + "</small></div>").join("");
  const m = new Map();
  for (const p of alle) if (p.info) { const k = p.info.toLowerCase(); m.set(k, { t: p.info, n: (m.get(k)?.n || 0) + 1 }); }
  $("shop").value = S.ev.navn + ": " + P.length + " påmeldt (" + u + " under 18, " + (P.length - u) + " over 18).\n" + (v ? v + " til venter på betaling. Allergiene deres er med under.\n" : "") +
    (m.size ? "Allergier og annet:\n" + [...m.values()].map(x => "- " + x.t + (x.n > 1 ? " (" + x.n + ")" : "")).join("\n") : "Ingen har skrevet noe om allergier.");
}
$("copy-shop").addEventListener("click", () => copy($("shop").value, "Kopiert"));

/* ---------- Avslutt LANet ---------- */
function renderSlutt() {
  const P = S.adm.deltakere;
  $("slutt-stats").innerHTML = [["Påmeldt", P.filter(pa).length], ["Har møtt", P.filter(p => p.mott).length], ["Venter på betaling", P.filter(p => !pa(p)).length], ["Vask ikke godkjent", P.filter(p => !p.vask).length]].map(([l, n]) => "<div><b>" + n + "</b><small>" + l + "</small></div>").join("");
}
$("avslutt").addEventListener("click", async e => {
  const b = e.currentTarget, P = S.adm.deltakere, ubet = P.filter(p => !pa(p)).length;
  if (!S.ev.fra && !P.length) { $("avslutt-msg").textContent = "Det er ikke noe LAN å avslutte. Det kan være avsluttet allerede."; return; }
  const tidlig = S.ev.til && today() < S.ev.til ? "LANet er ikke over ennå. " : "";
  if (!await ask("Avslutte " + S.ev.navn + "?", tidlig + (ubet ? ubet + " venter fortsatt på betaling. " : "") + "Det tas en sikkerhetskopi først. Så flyttes deltakerne til arkivet uten telefonnumre, foresatte og allergier, og påmeldingen stenges.")) return;
  let vinnere;
  try { vinnere = await window.AFK_N.vinnere(); } catch (err) { $("avslutt-msg").textContent = err.message; return; }
  b.disabled = true; $("avslutt-msg").textContent = "Avslutter …";
  const ferdig = async n => {
    for (const k of ["settings", "signup", "budget"]) G[k].saved = null;
    lastet = false; window.AFK_T?.glem(); window.AFK_N?.glem(); if (S.ev.fra || S.adm.deltakere.length) await loadAdmin(); else render(); await window.AFK.loadPublic(); // vinnerne i Hall of fame
    $("avslutt-msg").textContent = "LANet er avsluttet, og " + n + " deltakere er arkivert. Legg inn neste LAN i fanen «Neste LAN».";
  };
  try {
    if (S.ev.kontaktnavn && !S.adm.ev.ansvarlige) await api("settings", { kode: S.kode, ev: { ansvarlige: S.ev.kontaktnavn } }); // følger med til Erfaringer
    const j = await api("avslutt", { kode: S.kode, vinnere });
    await ferdig(j.arkivert);
  } catch (err) {
    $("avslutt-msg").textContent = err.message;
    // Svaret kan ha blitt borte selv om LANet ble avsluttet, så sjekk hvordan det står i arket
    try { await loadAdmin(); if (!S.ev.fra && !S.adm.deltakere.length) await ferdig(P.length); } catch {}
  }
  finally { b.disabled = false; }
});
$("private-clear").addEventListener("click", async () => {
  if (!await ask("Slette opplysningene?", "Foresatte, allergier og kommentarer slettes for alle deltakerne. Navn, mobil og betaling blir stående til LANet avsluttes. Det kan ikke angres.")) return;
  try { await api("slettPrivat", { kode: S.kode }); await loadAdmin(); toast("Opplysningene er slettet."); } catch (err) { toast(err.message); }
});
$("private-go").addEventListener("click", () => go("slutt"));
const go = t => document.querySelector('.admin-nav [data-t="' + t + '"]').click();
document.querySelector("#t-print").addEventListener("click", e => { if (e.target.dataset.go) go(e.target.dataset.go); });

/* ---------- Erfaringer ---------- */
let erf = null;
const NOTAT = [["bra", "Hva fungerte bra?"], ["endre", "Hva bør gjøres annerledes?"]];
function renderErf() {
  const L = S.lan.filter(l => l.status === "tidligere").sort((a, b) => sortKey(a) > sortKey(b) ? -1 : 1);
  const open = $("erf-list").querySelector("details[open]")?.dataset.id;
  for (const k of Object.keys(G)) if (k.startsWith("erf-")) { if (changed(G[k])) return; delete G[k]; }
  $("erf-list").innerHTML = L.length ? L.map((l, i) => {
    const x = erf[l.id] || {}, f = x.fakta, li = (t, a) => a && a.length ? "<h4>" + t + "</h4><ul class=mini>" + a.map(v => "<li>" + esc(v) + "</li>").join("") + "</ul>" : "";
    const d = f ? [["Ansvarlig", f.ansvarlige], ["Påmeldt", f.pameldt], ["Har møtt", f.mott], ["Betalt", f.betalt], ["Betalte ikke", f.venter || ""], ["Under 18", f.u18], ["Pris", kr(f.pris)], ["Påmeldingsfrist", fd(f.frist)], ["Mat", f.mat && kr(f.mat)], ["Premier", f.premieutgift && kr(f.premieutgift)], ["Annet", f.annet && kr(f.annet)]] : [["Sted", l.sted], ["Deltakere", l.deltakere]];
    return '<details class="panel lesson" data-id="' + esc(l.id) + '"' + ((open ? open === l.id : !i) ? " open" : "") + "><summary><b>" + esc(l.navn) + '</b><span class="muted">' + esc(span(l.fra, l.til, l.periode)) + (l.deltakere ? " · " + esc(l.deltakere) + " deltakere" : "") + (x.bra || x.endre ? " · Har notater" : "") + "</span></summary>" +
      '<form id="ef-' + i + '">' + NOTAT.map(([k, t]) => "<label>" + t + '<textarea rows="4" maxlength="1500" id="e-' + k + "-" + i + '"></textarea></label>').join("") + '<div class="actions"><button type="submit" class="red">Lagre notater</button></div></form>' +
      "<h4>Slik var LANet</h4><dl>" + d.filter(v => v[1] || v[1] === 0).map(v => "<dt>" + v[0] + "</dt><dd>" + esc(v[1]) + "</dd>").join("") + "</dl>" +
      (f ? li("Program", linjer(f.agenda)) + li("Turneringer", f.turneringer) + li("Premier", f.premier?.filter(Boolean)) + li("Sjekkliste", f.sjekkliste) + li("Ansvar", f.ansvar) + '<div class="actions" style="margin-top:14px"><button type="button" data-mal="' + esc(l.id) + '">Bruk som mal for neste LAN</button></div>' : "") + "</details>";
  }).join("") : '<p class="empty">Ingen LAN er avsluttet ennå.</p>';
  L.forEach((l, i) => {
    const ids = NOTAT.map(([k]) => "e-" + k + "-" + i);
    watch("erf-" + l.id, "Notater fra " + l.navn, "erf", $("ef-" + i), ids, async () => {
      const alle = await get("erfaringer") || {}, x = alle[l.id] = alle[l.id] || {};
      NOTAT.forEach(([k], n) => x[k] = $(ids[n]).value.trim());
      await put("erfaringer", alle); erf = alle;
    });
    fill("erf-" + l.id, NOTAT.map(([k]) => (erf[l.id] || {})[k] || ""));
  });
}
$("erf-list").addEventListener("click", async e => {
  const id = e.target.dataset.mal; if (!id) return;
  const f = erf[id].fakta;
  if (!await ask("Bruke som mal?", "Program, pakkeliste og pris fylles inn for neste LAN. Ingenting endres for deltakerne før du lagrer.")) return;
  $("s-agenda").value = f.agenda || ""; $("s-pakkeliste").value = f.pakkeliste || ""; $("s-pris").value = f.pris;
  check(); renderDeler(); go("neste"); toast("Malen er fylt inn. Husk å lagre både Neste LAN og Påmelding.");
});

/* ---------- Utskrift ---------- */
function printHtml(h) {
  $("print-area").innerHTML = h; document.body.classList.add("printing");
  addEventListener("afterprint", () => { document.body.classList.remove("printing"); $("print-area").innerHTML = ""; }, { once: true });
  const bilder = [...$("print-area").querySelectorAll("img")].map(i => i.decode().catch(() => {}));
  Promise.all(bilder).then(() => window.print());
}
const siteUrl = () => AFK_RUTE.url();
const UT = {
  liste() {
    const P = S.adm.deltakere.slice().sort((a, b) => a.navn.localeCompare(b.navn, "no")), r = v => '<td class="box-cell"><i>' + (v ? "✓" : "") + "</i></td>";
    printHtml("<h1>" + esc(S.ev.navn) + "</h1><p>" + esc(range()) + " · " + P.filter(pa).length + " påmeldte" + (P.every(pa) ? "" : ", " + P.filter(p => !pa(p)).length + " venter på betaling") + "</p><table><thead><tr><th>Navn</th><th>Alder</th><th>Mobil</th><th>Utstyr</th><th>Møtt</th><th>Betalt</th><th>Vasket</th></tr></thead><tbody>" +
      P.map(p => "<tr><td>" + esc(p.navn) + "</td><td>" + esc(p.alder) + "</td><td>" + esc(p.tlf) + "</td><td>" + esc(p.utstyr) + "</td>" + r(p.mott) + r(p.betalt) + r(p.vask) + "</tr>").join("") + "</tbody></table>");
  },
  foresatte() {
    const P = S.adm.deltakere.filter(p => p.fnavn || p.ftlf || p.info).sort((a, b) => a.navn.localeCompare(b.navn, "no"));
    printHtml("<h1>Foresatte og allergier</h1><p>" + esc(S.ev.navn) + ". Bare for LAN-Masters. Makuler arket etter LANet.</p><table><thead><tr><th>Deltaker</th><th>Foresatt</th><th>Mobil til foresatt</th><th>Allergier og annet</th></tr></thead><tbody>" +
      (P.map(p => "<tr><td>" + esc(p.navn) + "</td><td>" + esc(p.fnavn) + "</td><td>" + esc(p.ftlf) + "</td><td>" + esc(p.info) + "</td></tr>").join("") || '<tr><td colspan="4">Ingen.</td></tr>') + "</tbody></table>");
  },
  papir() {
    const n = Math.min(30, Math.max(1, +$("papir-n").value || 1)), rad = t => "<p class=felt><span>" + t + "</span></p>";
    printHtml(('<section class="papir"><h1>Påmelding til ' + esc(S.ev.navn) + "</h1><p>" + esc(range()) + " · " + esc(S.ev.sted) + " · " + esc(S.ev.pris) + " kr, betales med Vipps. Deltakeren er påmeldt når betalingen er bekreftet.</p>" +
      rad("Fullt navn") + rad("Mobil") + "<p>☐ Under 18 &nbsp;&nbsp; ☐ 18+ &nbsp;&nbsp;&nbsp;&nbsp; ☐ PC &nbsp;&nbsp; ☐ Konsoll</p>" + rad("Allergier eller annet") +
      "<h2>Regler</h2><ol>" + rules().map(r => "<li>" + esc(r) + "</li>").join("") + "</ol><p>☐ Jeg har lest og godtar reglene, og er med på vasken søndag.</p>" +
      "<h2>Under 18: fylles ut av en foresatt</h2>" + rad("Navn på foresatt") + rad("Mobil til foresatt") + rad("Dato og underskrift") + "</section>").repeat(n));
  },
  async plakat() {
    await lastScript("vendor/qrcode.js");
    const q = window.qrcode(0, "M"); q.addData(siteUrl()); q.make();
    // Samme logo og gaming-tilbehør som på forsiden. Bakgrunnen er tegnet i SVG, så den kommer med selv om nettleseren ikke skriver ut bakgrunner
    const topp = '<svg class="poster-topp" viewBox="0 0 1220 440"><defs><radialGradient id="poster-g" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#5a1818"/><stop offset="1" stop-color="#1c0808"/></radialGradient></defs><rect width="1220" height="440" rx="36" fill="url(#poster-g)"/>' + document.querySelector(".wall-wide").innerHTML + "</svg>";
    const adr = siteUrl().replace(/^https?:\/\//, "").replace(/index\.html$/, "").replace(/\/$/, ""), nar = [range(), S.ev.sted].filter(Boolean).join(" · ");
    printHtml('<div class="poster">' + topp + '<h1' + (S.ev.navn.length > 22 ? ' class="lang"' : "") + ">" + esc(S.ev.navn) + '</h1><p class="poster-nar">' + esc(nar) + '</p><div class="poster-qr">' + q.createSvgTag({ cellSize: 8, margin: 0, scalable: true }) +
      '</div><p class="poster-skann">Skann med mobilen</p><ul><li>Program</li><li>Turneringer</li><li>Påmelding</li></ul><p class="poster-adr">' + esc(adr) + "</p></div>");
  }
};
$("t-print").addEventListener("click", async e => { const k = e.target.dataset.print; if (k) try { await UT[k](); } catch (err) { toast(err.message); } });

/* ---------- Deltakere: rette opplysninger, og under 18 som ikke er påmeldt ---------- */
const EN = ["navn", "tlf", "alder", "utstyr", "fnavn", "ftlf", "info", "kommentar"];
let endrer = null;
$("a-rows").addEventListener("click", e => {
  const p = S.adm.deltakere.find(x => x.id === e.target.dataset.endre); if (!p) return;
  if (S.versjon < SERVER) { toast("Apps Script må oppdateres før du kan endre deltakere."); return; }
  endrer = p.id; $("en-title").textContent = "Endre " + p.navn; $("en-msg").textContent = "";
  for (const k of EN) $("en-" + k).value = p[k] || "";
  $("endre").classList.remove("hide"); $("endre").scrollIntoView({ behavior: "smooth", block: "center" }); $("en-navn").focus({ preventScroll: true });
});
$("en-avbryt").addEventListener("click", () => $("endre").classList.add("hide"));
$("endre").addEventListener("submit", async e => {
  e.preventDefault();
  const data = {}; for (const k of EN) data[k] = $("en-" + k).value.trim();
  if (!data.navn || !data.tlf || !data.alder) { $("en-msg").textContent = "Fyll ut navn, mobil og alder."; return; }
  $("en-msg").textContent = "Lagrer …";
  try { await api("deltaker", { kode: S.kode, id: endrer, data }); $("endre").classList.add("hide"); await loadAdmin(); toast("Lagret"); }
  catch (err) { $("en-msg").textContent = err.message; }
});
$("fo-copy").addEventListener("click", () => copy($("fo-msg").value, "Kopiert"));
$("t-del").addEventListener("click", e => { if (e.target.dataset.papir) { $("papir-n").value = 1; UT.papir(); } });

/* ---------- Planlagte LAN ---------- */
function renderPlaner() {
  const K = S.lan.filter(l => l.status === "kommende").sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1), ny = S.versjon >= SERVER;
  $("plan-list").innerHTML = K.map(l => {
    const p = l.plan || {}, mangler = [["dato", l.fra], ["sted", l.sted], ["ansvarlig", p.ansvarlige], ["pris", p.pris || p.pris === 0], ["påmeldingsfrist", p.frist], ["program", p.agenda], ["premier", p.premier]].filter(x => !x[1] && x[1] !== 0).map(x => x[0]);
    return '<article class="panel planned"><div class="comp-head"><div class="comp-date">' + (l.fra ? dateTile(l.fra) : "<b>?</b><span>dato</span>") + "</div><div><h3>" + esc(l.navn) + "</h3><p>" + esc(span(l.fra, l.til, l.periode)) + (l.sted ? " · " + esc(l.sted) : "") + "</p><p>" + (p.skjult ? "Skjult, bare admin ser det" : "Vises på forsiden") + (p.ansvarlige ? " · Ansvarlig: " + esc(p.ansvarlige) : "") + "</p></div></div>" +
      (ny ? '<p class="muted">' + (mangler.length ? "Mangler: " + mangler.join(", ") + "." : "Alt er fylt ut.") + "</p>" + (p.intern ? '<p class="comp-text">' + esc(p.intern) + "</p>" : "") : "") +
      '<div class="actions">' + (ny ? '<button type="button" class="sm red" data-start="' + esc(l.id) + '">Gjør til neste LAN</button>' : "") + '<button type="button" class="sm" data-ledit="' + esc(l.id) + '">Endre</button><button type="button" class="sm" data-ldel="' + esc(l.id) + '">Slett</button></div></article>';
  }).join("");
}
$("plan-list").addEventListener("click", async e => {
  const l = S.lan.find(x => x.id === e.target.dataset.start); if (!l) return;
  if (!await ask("Gjøre " + l.navn + " til neste LAN?", "Alt i planen flyttes til fanene «Neste LAN», «Påmelding» og «Premier», og forsiden endres for alle med en gang." + (l.plan?.apner ? " Påmeldingen åpner " + fd(l.plan.apner) + "." : " Påmeldingen er stengt til dere slår den på."))) return;
  try {
    await api("lanStart", { kode: S.kode, id: l.id });
    for (const k of ["settings", "signup"]) G[k].saved = null;
    await loadAdmin(); go("neste"); toast(l.navn + " er nå neste LAN.");
  } catch (err) { toast(err.message); }
});

/* ---------- Nettsiden, Tilgang og Arkiv (bare redaktøren) ---------- */
$("tx-fields").innerHTML = TEKSTER.map(([k, l, d]) => "<label>" + esc(l) + '<textarea rows="' + (d.length > 45 ? 2 : 1) + '" maxlength="300" id="tx-' + k + '" placeholder="' + esc(d) + '"></textarea></label>').join("");
$("tx-regler").placeholder = RULES.join("\n");
for (const k of PRAKTISK) $("tx-" + k).closest("label").id = "txl-" + k;
const TXK = [...TEKSTER.map(t => t[0]), "regler"];
watch("texts", "Tekster på siden", "side", $("texts"), TXK.map(k => "tx-" + k), async () => {
  // Bare det som er endret her, så skjemaet ikke legger tilbake en tekst som er endret rett på siden
  const endret = TXK.filter((k, i) => $("tx-" + k).value !== G.texts.saved?.[i]), felt = l => Object.fromEntries(l.map(k => [k, $("tx-" + k).value.trim()]));
  const v = medTekster(felt(endret.filter(k => !PRAKTISK.includes(k)))), p = endret.filter(k => PRAKTISK.includes(k));
  await put("tekster", v); S.tx = v;
  // Det praktiske ligger for seg selv, for det skal ikke være med i det åpne svaret
  if (p.length) {
    const ny = Object.fromEntries(Object.entries({ ...Object.fromEntries(PRAKTISK.map(k => [k, egen(k)])), ...felt(p) }).filter(x => x[1]));
    await put("praktisk", ny); S.praktisk = { ...S.praktiskStd, ...ny };
  }
});
$("tx-std").addEventListener("click", () => { $("tx-regler").value = RULES.join("\n"); check(); });
$("til-lan").addEventListener("click", () => go("lan"));
$("codes").addEventListener("submit", async e => {
  e.preventDefault(); const a = $("k-admin").value.trim(), r = $("k-red").value.trim();
  if (!a && !r) { $("k-msg").textContent = "Skriv inn en ny kode først."; return; }
  if (!await ask("Bytte " + (a && r ? "begge kodene" : a ? "admin-koden" : "redaktørkoden") + "?", (a ? "LAN-Masters må logge inn med den nye admin-koden. " : "") + (r ? "Skriv ned redaktørkoden. Mister du den, finner du den " + (paFirebase() ? "i Firebase." : "i fanen «Innstillinger» i regnearket.") : ""))) return;
  try {
    await api("koder", { kode: S.kode, admin: a, redaktor: r });
    if (r) { S.kode = r; huskKode(r); }
    if (a) { S.adm.adminKode = a; visKode(); }
    $("codes").reset(); $("k-msg").textContent = "Koden er byttet.";
  } catch (err) { $("k-msg").textContent = err.message; }
});
// Fra VERSJON 14 ligger dataene i Firebase, og tekster som viser til regnearket, byttes ut (data-fb i index.html)
const paFirebase = () => S.versjon >= 14;
function visKode() {
  const k = S.adm?.adminKode || "";
  $("admin-kode").value = k; $("copy-kode").disabled = $("copy-begge").disabled = !k;
  $("kode-hint").textContent = k ? "Bare du ser koden her. Ikke legg den i gruppa for deltakere." : "Koden vises her når den nye Code.gs er lagt inn i regnearket.";
}
function visKopier(l) {
  $("kopier").innerHTML = l.length ? l.map(k => '<li><a ' + (k.url ? 'href="' + esc(k.url) + '" target="_blank" rel="noopener"' : 'href="#" data-last="' + esc(k.id) + '"') + '>' + esc(k.navn) + '</a><button type="button" class="sm danger" data-kopi="' + esc(k.id) + '">Slett</button></li>').join("") : '<li class="muted">Ingen kopier ennå.</li>';
}
$("kopier").addEventListener("click", async e => {
  const last = e.target.dataset.last;
  if (last) {
    e.preventDefault(); toast("Henter …");
    try {
      const j = await api("kopiFil", { kode: S.kode, id: last }), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(j.fil), c => c.charCodeAt(0))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = j.navn; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    } catch (err) { toast(err.message); }
    return;
  }
  const id = e.target.dataset.kopi; if (!id) return;
  if (!await ask("Slette kopien?", paFirebase() ? "Den forsvinner for godt." : "Den legges i papirkurven i Drive og forsvinner helt etter 30 dager.")) return;
  try { visKopier((await api("kopiSlett", { kode: S.kode, id })).kopier); toast("Slettet"); } catch (err) { toast(err.message); }
});
function visBesok(d, idag) {
  const L = [...Array(14)].map((_, i) => { const x = new Date(idag + "T12:00"); x.setDate(x.getDate() - i); const k = x.toLocaleDateString("sv-SE"); return [k, ...(d[k] || [0, 0])]; });
  const sum = n => L.slice(0, n).reduce((s, x) => [s[0] + x[1], s[1] + x[2]], [0, 0]), topp = Math.max(1, ...L.map(x => x[1]));
  $("besok").innerHTML = '<div class="stats">' + [["I dag", 1], ["Siste 7 dager", 7], ["Siste 14 dager", 14]].map(([t, n]) => { const [b, v] = sum(n); return "<div><b>" + b + "</b><small>" + t + " · " + v + " sidevisninger</small></div>"; }).join("") + "</div>" +
    '<ul class="bars">' + L.map(x => "<li><span>" + fd(x[0]) + '</span><i style="width:' + x[1] / topp * 100 + '%"></i><b>' + x[1] + "</b></li>").join("") + "</ul>";
}
document.querySelector(".admin-nav").addEventListener("click", async e => {
  const t = e.target.closest("[data-t]")?.dataset.t; if (t !== "side" && t !== "kopi") return;
  const boks = $(t === "side" ? "besok" : "kopier");
  if (S.versjon < SERVER) { boks.innerHTML = '<p class="muted">Kommer når Apps Script er oppdatert.</p>'; return; }
  if (!boks.innerHTML) boks.innerHTML = '<p class="muted">Henter …</p>';
  try { if (t === "side") { const j = await api("besokTall", { kode: S.kode }); visBesok(j.dager, j.idag); } else visKopier((await api("kopier", { kode: S.kode })).kopier); }
  catch (err) { boks.innerHTML = '<p class="muted">' + esc(err.message) + "</p>"; }
});

$("copy-kode").addEventListener("click", () => copy($("admin-kode").value, "Admin-koden er kopiert."));
$("copy-begge").addEventListener("click", () => copy("Admin for AFK LAN: " + $("admin-link").value + "\nKode: " + $("admin-kode").value, "Lenken og koden er kopiert."));
$("copy-admin").addEventListener("click", () => copy($("admin-link").value, "Admin-lenken er kopiert."));

/* ---------- Tegnes hver gang admin har nye data ---------- */
let lastet = false;
async function load() {
  lastet = true;
  // Lagret før datoen alene åpnet påmeldingen: slå på open i arket, så den åpner på datoen
  if (!S.ev.open && S.ev.apner > today()) api("settings", { kode: S.kode, ev: { open: true } }).then(j => { if (S.adm) { S.adm.ev = j.ev; apply({ ev: j.ev }); render(); } }).catch(() => {});
  if (S.versjon < SERVER) { penger = {}; erf = {}; setSjekk(std()); renderErf(); return; }
  try {
    const [a, b, c] = await Promise.all([get("sjekkliste"), get("budsjett"), get("erfaringer")]);
    penger = b || {}; erf = c || {};
    fill("budget", PENGER.map(k => penger[k] || "")); setSjekk(Array.isArray(a) ? a : std()); renderPenger(); renderErf();
  } catch (err) { lastet = false; toast(err.message); }
}
let lanSist = "";
window.AFK_A = {
  printHtml, husk: () => { renderHusk(); renderVarsel(); },
  render() {
    const e = S.ev;
    for (const k of Object.keys(FELT)) fill(k, k === "site" ? [...FELT.site.map(f => e[f]), ...GEN.map(f => S.tx[f] || "")] : FELT[k].map(f => f === "open" ? bryterPa(e) : e[f]));
    if (paFirebase()) for (const n of document.querySelectorAll("[data-fb]")) n.textContent = n.dataset.fb;
    $("arkiv-info").textContent = paFirebase() ? "Sikkerhetskopier. De slettes av seg selv etter 30 dager." : S.versjon >= 8 ? "Sikkerhetskopier av regnearket. De legges i papirkurven av seg selv etter 30 dager." : "Sikkerhetskopier av regnearket. Ingenting her slettes av seg selv.";
    $("admin-link").value = AFK_RUTE.url("admin"); visKode();
    for (const k of PRAKTISK) { $("tx-" + k).placeholder = stdTekst(k); $("txl-" + k).classList.toggle("hide", S.versjon < 11); }
    fill("texts", TXK.map(egen));
    $("s-vipps").readOnly = !erRed();
    $("vipps-hint").textContent = (erRed() ? "" : "Bare redaktøren kan endre lenken. ") + "Vises etter påmeldingen. Deltakeren er påmeldt når du krysser av «Betalt» under Deltakere.";
    $("utsett").classList.toggle("hide", !senere().ut.length);
    const fm = "Hei! Ungdommen din vil være med på " + e.navn + " (" + range() + ", " + e.sted + "), men er ikke påmeldt. For dem under 18 må en foresatt fylle ut påmeldingen og godta reglene: " + siteUrl() + "#pamelding\n\nDet koster " + e.pris + " kr, som betales med Vipps etter at skjemaet er sendt. Ungdommen er påmeldt når vi har bekreftet betalingen. Ta kontakt hvis du lurer på noe.";
    if (!$("fo-msg").value || $("fo-msg").value === $("fo-msg").dataset.std) $("fo-msg").value = fm; $("fo-msg").dataset.std = fm;
    renderPlaner();
    const old = S.versjon < SERVER;
    $("old-server").classList.toggle("hide", !old);
    $("old-what").textContent = (S.versjon ? "" : "bordoppsett, turneringer, premier, program, pakkeliste, «Har møtt», sjekkliste, pengeoversikt, erfaringer, kontaktinformasjon, ") + "planer for kommende LAN, ansvarlige, endring av deltakere, tekster på siden og besøkstall. Skillet mellom redaktør og admin virker heller ikke ennå, så alle med admin-koden ser alt";
    $("private-left").classList.toggle("hide", !(e.til && today() > e.til && S.adm.deltakere.length));
    hentSpill(); renderPrep(); renderSlutt(); renderPenger(); renderBryter(); renderAnsv(); renderDeler(); renderVarsel(); check();
    if (!senere.vist && senere().ut.length) { senere.vist = true; $("f-prog").open = true; } // pågår LANet, skal «Forsinket?» være framme
    if (!lastet) load();
    else if (erf && lanSist !== JSON.stringify(S.lan)) renderErf();
    lanSist = JSON.stringify(S.lan);
  }
};
addEventListener("afk-ut", () => { for (const g of Object.values(G)) g.saved = null; });
// Påskeegget (docs/spill.js) hentes bare for den som er logget inn
function hentSpill() { if (hentSpill.gjort) return; hentSpill.gjort = true; const s = document.createElement("script"); s.src = "spill.js"; document.head.append(s); }
})();
