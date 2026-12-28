// Redaktøren endrer tekstene der de står: «Rediger tekster» i den grønne linjen, og så et trykk på teksten.
// data-text er faste tekster (lagres under «tekster»). data-rt er regler, og «ev:…» er det som gjelder neste LAN (lagres i «Innstillinger»).
// Code.gs lar bare redaktøren lagre «tekster», så knappen er bare skjult for andre, ikke det som stopper dem.
(() => {
const { S, $, api, erRed, std, tx, PRAKTISK, FYLL, PACK, apply, render, toast, ask } = window.AFK;
const KAN = '[data-text],[data-rt]:not([data-rt=""])';
const SIDER = [["hjem", "Forsiden"], ["lan", "Program og pakkeliste"], ["pamelding", "Påmelding"], ["info", "Regler"], ["foreldre", "Jeg er foresatt"], ["min", "Jeg er påmeldt"], ["deltakere", "Deltakerliste"], ["turneringer", "Turneringer"], ["hall", "Hall of fame"], ["tilbakemelding", "Hvordan var LANet?"]];
const EV = { pakkeliste: ["Pakkeliste", "Én ting per linje.", 3000, () => PACK.join("\n")], agenda: ["Program", "Skriv dagen på egen linje, og så klokkeslett og hva som skjer: «18:00 Middag».", 3000], info: ["Mer informasjon", "", 500] };
$("rt-side").innerHTML = SIDER.map(([k, l]) => '<option value="' + k + '">' + l + "</option>").join("");

let paa = false, na = null; // na = teksten som er åpen: { k, ev, for, std }
function sett(v) {
  paa = v && !!S.adm && erRed(); document.body.classList.toggle("rediger", paa);
  document.querySelectorAll(KAN).forEach(n => { if (paa) n.tabIndex = 0; else n.removeAttribute("tabindex"); });
  $("rt-side").value = AFK_RUTE.side() || "hjem";
}
$("rt-start").addEventListener("click", () => sett(true));
$("rt-ferdig").addEventListener("click", () => sett(false));
for (const id of ["rt-admin", "rt-topp"]) $(id).addEventListener("click", () => { location.hash = "#hjem"; sett(true); });
$("rt-side").addEventListener("change", e => { location.hash = "#" + e.target.value; });
addEventListener("hashchange", () => sett(paa && !["admin", "skjerm"].includes(AFK_RUTE.side())));

/* ---------- Trykk på en tekst ---------- */
const utenfor = n => !paa || !n.closest?.("main,#foot");
document.addEventListener("click", e => {
  if (utenfor(e.target)) return;
  const knapp = e.target.closest("a,button"), n = e.target.closest(KAN) || knapp?.querySelector(KAN);
  if (n) { e.preventDefault(); e.stopPropagation(); apne(n); }
  // Lenker til andre sider virker. Resten av knappene gjør ingenting mens man redigerer
  else if (knapp && !knapp.matches('a[href^="#"]')) { e.preventDefault(); e.stopPropagation(); toast("Trykk «Ferdig» først for å bruke knappene."); }
}, true);
document.addEventListener("submit", e => { if (!utenfor(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener("keydown", e => { if (!utenfor(e.target) && (e.key === "Enter" || e.key === " ") && e.target.matches(KAN)) { e.preventDefault(); apne(e.target); } }, true);

function apne(n) {
  const id = n.dataset.text || n.dataset.rt, ev = id.startsWith("ev:"), k = ev ? id.slice(3) : id, f = $("rt-felt"), E = EV[k];
  const s = ev ? E[3]?.() || "" : std(k), for_ = ev ? S.ev[k] || s : tx(k);
  na = { k, ev, std: s, for: for_, n };
  $("rt-tittel").textContent = ev ? E[0] + " for " + S.ev.navn : k === "regler" ? "Regler" : "Endre teksten";
  f.maxLength = ev ? E[2] : k === "regler" ? 4000 : 1000; f.value = for_;
  f.rows = Math.min(12, Math.max(2, for_.split("\n").length + 1, Math.ceil(for_.length / 38) + 1));
  const brukt = [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).filter(x => FYLL[x]);
  $("rt-hint").textContent = [ev ? E[1] : k === "regler" ? "Én regel per linje." : "", brukt.length ? brukt.map(x => "{" + x + "}").join(" og ") + " byttes ut med det som gjelder for neste LAN (" + brukt.map(x => FYLL[x]()).join(", ") + ")." : "",
    k === "hvem" ? "Standardteksten regner ut fødselsåret selv. Skriver du din egen, må du endre den for hvert LAN." : "", s ? "Et tomt felt gir standardteksten." : ""].filter(Boolean).join(" ");
  $("rt-err").textContent = ""; visStd(); $("rt").classList.remove("hide"); f.focus(); f.setSelectionRange(f.value.length, f.value.length);
}
const visStd = () => $("rt-std").classList.toggle("hide", !na.std || $("rt-felt").value.trim() === na.std);
const endret = () => !!na && $("rt-felt").value.trim() !== na.for.trim();
function lukk() { const n = na.n; na = null; $("rt").classList.add("hide"); n.focus({ preventScroll: true }); }
async function avbryt() {
  if (!endret() || await ask("Lukke uten å lagre?", "Det du har endret i teksten, forsvinner.")) lukk(); else $("rt-felt").focus();
}
$("rt-avbryt").addEventListener("click", avbryt);
$("rt").addEventListener("keydown", e => { if (e.key === "Escape" && !$("rt-lagre").disabled) { e.stopPropagation(); avbryt(); } });
$("rt-felt").addEventListener("input", visStd);
$("rt-std").addEventListener("click", () => { $("rt-felt").value = na.std; visStd(); $("rt-felt").focus(); });
addEventListener("beforeunload", e => { if (endret()) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("afk-ut", () => { na = null; });

/* ---------- Lagring ---------- */
// Henter det som ligger der først og bytter bare denne ene teksten, så endringer fra en annen enhet ikke forsvinner
async function lagreTekst(k, v) {
  const p = PRAKTISK.includes(k), key = p ? "praktisk" : "tekster";
  for (let i = 0; i < 3; i++) {
    const j = await api("dataGet", { kode: S.kode, key }), alle = { ...j.verdi };
    if (v) alle[k] = v; else delete alle[k];
    if (!(await api("dataSet", { kode: S.kode, key, verdi: alle, rev: j.rev })).konflikt) { if (p) S.praktisk = { ...S.praktiskStd, ...alle }; else S.tx = alle; return; }
  }
  throw new Error("Noen andre lagret samtidig. Prøv igjen.");
}
async function lagreEv(k, v) {
  // Telegram-lenken og Telegram-navnet til kontaktpersonen ligger i samme celle som «info», så de må være med (samleInfo() i app.js)
  const j = await api("settings", { kode: S.kode, ev: k === "info" ? { info: v, telegram: S.ev.telegram || "", kontakttg: S.ev.kontakttg, kontaktring: S.ev.kontaktring } : { [k]: v } });
  S.adm.ev = j.ev; apply({ ev: j.ev });
}
$("rt-form").addEventListener("submit", async e => {
  e.preventDefault(); if (!na) return;
  if (!endret()) { lukk(); return; }
  const t = $("rt-felt").value.trim(), v = t === na.std ? "" : t, knapper = [...$("rt-form").querySelectorAll("button,textarea")];
  knapper.forEach(b => { b.disabled = true; }); $("rt-lagre").textContent = "Lagrer …"; $("rt-err").textContent = "";
  try { await (na.ev ? lagreEv : lagreTekst)(na.k, v); render(); lukk(); toast("Lagret. Nå ser alle den nye teksten."); }
  catch (err) { $("rt-err").textContent = err.message; }
  finally { knapper.forEach(b => { b.disabled = false; }); $("rt-lagre").textContent = "Lagre"; }
});
})();
