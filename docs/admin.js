// Admin: skjemaer med «Ikke lagret ennå», forberedelser, pengeoversikt, utskrift, avslutning og erfaringer.
(() => {
const { api, S, $, esc, toast, ask, copy, SERVER, apply, render, loadAdmin, phase, today, span, range, fd, sortKey } = window.AFK;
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
const FELT = {
  settings: ["navn", "sted", "fra", "til", "info", "agenda", "pakkeliste"],
  signup: ["open", "apner", "frist", "pris", "vipps"],
  site: ["kontaktnavn", "kontakttlf", "kontaktepost", "gruppe"]
};
const saveEv = key => async () => {
  const ev = {}; for (const k of FELT[key]) ev[k] = val($("s-" + k));
  if ("pris" in ev) ev.pris = ev.pris === "" ? 300 : +ev.pris;
  if (ev.fra && ev.til && ev.til < ev.fra) throw new Error("Siste dag må være etter første dag.");
  if (ev.apner && ev.frist && ev.frist < ev.apner) throw new Error("Fristen må være etter at påmeldingen åpner.");
  if (ev.gruppe && !/^https:\/\//i.test(ev.gruppe)) throw new Error("Lenken til info-gruppa må begynne med https://");
  const j = await api("settings", { kode: S.kode, ev });
  // En eldre Apps Script-versjon hopper over felt den ikke kjenner. Da skal det ikke stå «Lagret».
  const lost = FELT[key].filter(k => ev[k] && !(k in j.ev));
  apply({ ev: j.ev });
  if (lost.length) throw new Error("Noe ble ikke lagret, fordi Apps Script må oppdateres. Se beskjeden øverst.");
};
watch("settings", "Neste LAN", "neste", $("settings"), FELT.settings.map(k => "s-" + k), saveEv("settings"));
watch("signup", "Påmelding", "pam", $("signup"), FELT.signup.map(k => "s-" + k), saveEv("signup"));
watch("site", "Kontaktinformasjon", "side", $("site"), FELT.site.map(k => "s-" + k), saveEv("site"));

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
  $("g-table").innerHTML = [["Betalt: " + b + " × " + kr(pris), kr(b * pris)], ["Ikke betalt ennå: " + u, u ? "(" + kr(u * pris) + ")" : ""], ...ut.map(([l, n]) => [l, kr(n)])]
    .map(([l, n]) => "<tr><td>" + l + "</td><td>" + n + "</td></tr>").join("") + '<tr class="sum"><td>Igjen</td><td>' + kr(rest) + "</td></tr>";
}

/* ---------- Forberedelser ---------- */
const SJEKK = ["Dato, sted, pris og program er lagt inn", "Dal Gård er bestilt", "LAN-Masters er på plass, og oppgavene er fordelt", "Påmeldingen er åpnet og delt i info-gruppene", "Mat er planlagt, og allergiene er sjekket", "Premiene er kjøpt og lagt inn", "Bordoppsettet er tegnet, og alle har plass", "Internett, svitsjer og kabler er testet", "Strøm og skjøteledninger er sjekket", "Romfordeling og brannrutiner er klare", "Storskjermen er testet på prosjektoren eller TV-en", "Deltakerliste og QR-plakat er skrevet ut", "Foreldrene har fått beskjed om vask og henting", "Vipps-kassen er sjekket"];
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

function renderPrep() {
  const P = S.adm.deltakere, u = P.filter(p => p.alder === "Under 18").length;
  $("prep-stats").innerHTML = [["Påmeldt", P.length], ["Betalt", P.filter(p => p.betalt).length], ["Under 18", u], ["18+", P.length - u]].map(([l, n]) => "<div><b>" + n + "</b><small>" + l + "</small></div>").join("");
  const m = new Map();
  for (const p of P) if (p.info) { const k = p.info.toLowerCase(); m.set(k, { t: p.info, n: (m.get(k)?.n || 0) + 1 }); }
  $("shop").value = S.ev.navn + ": " + P.length + " påmeldt (" + u + " under 18, " + (P.length - u) + " over 18).\n" +
    (m.size ? "Allergier og annet:\n" + [...m.values()].map(x => "- " + x.t + (x.n > 1 ? " (" + x.n + ")" : "")).join("\n") : "Ingen har skrevet noe om allergier.");
}
$("copy-shop").addEventListener("click", () => copy($("shop").value, "Kopiert"));

/* ---------- Avslutt LANet ---------- */
function renderSlutt() {
  const P = S.adm.deltakere;
  $("slutt-stats").innerHTML = [["Påmeldt", P.length], ["Har møtt", P.filter(p => p.mott).length], ["Ikke betalt", P.filter(p => !p.betalt).length], ["Vask ikke godkjent", P.filter(p => !p.vask).length]].map(([l, n]) => "<div><b>" + n + "</b><small>" + l + "</small></div>").join("");
}
$("avslutt").addEventListener("click", async e => {
  const b = e.currentTarget, P = S.adm.deltakere, ubet = P.filter(p => !p.betalt).length;
  const tidlig = S.ev.til && today() < S.ev.til ? "LANet er ikke over ennå. " : "";
  if (!await ask("Avslutte " + S.ev.navn + "?", tidlig + (ubet ? ubet + " har ikke betalt. " : "") + "Det tas en sikkerhetskopi først. Så flyttes deltakerne til arkivet uten telefonnumre, foresatte og allergier, og påmeldingen stenges.")) return;
  b.disabled = true; $("avslutt-msg").textContent = "Avslutter …";
  try {
    const j = await api("avslutt", { kode: S.kode });
    for (const k of ["settings", "signup", "budget"]) G[k].saved = null;
    lastet = false; await loadAdmin();
    $("avslutt-msg").textContent = "LANet er avsluttet, og " + j.arkivert + " deltakere er arkivert. Legg inn neste LAN i fanen «Neste LAN».";
  } catch (err) { $("avslutt-msg").textContent = err.message; }
  finally { b.disabled = false; }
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
    const d = f ? [["Påmeldt", f.pameldt], ["Har møtt", f.mott], ["Betalt", f.betalt], ["Under 18", f.u18], ["Pris", kr(f.pris)], ["Påmeldingsfrist", fd(f.frist)], ["Mat", f.mat && kr(f.mat)], ["Premier", f.premieutgift && kr(f.premieutgift)], ["Annet", f.annet && kr(f.annet)]] : [["Sted", l.sted], ["Deltakere", l.deltakere]];
    return '<details class="panel lesson" data-id="' + esc(l.id) + '"' + ((open ? open === l.id : !i) ? " open" : "") + "><summary><b>" + esc(l.navn) + '</b><span class="muted">' + esc(span(l.fra, l.til, l.periode)) + (l.deltakere ? " · " + esc(l.deltakere) + " deltakere" : "") + (x.bra || x.endre ? " · Har notater" : "") + "</span></summary>" +
      '<form id="ef-' + i + '">' + NOTAT.map(([k, t]) => "<label>" + t + '<textarea rows="4" maxlength="1500" id="e-' + k + "-" + i + '"></textarea></label>').join("") + '<div class="actions"><button type="submit" class="red">Lagre notater</button></div></form>' +
      "<h4>Slik var LANet</h4><dl>" + d.filter(v => v[1] || v[1] === 0).map(v => "<dt>" + v[0] + "</dt><dd>" + esc(v[1]) + "</dd>").join("") + "</dl>" +
      (f ? li("Program", linjer(f.agenda)) + li("Turneringer", f.turneringer) + li("Premier", f.premier) + li("Sjekkliste", f.sjekkliste) + '<div class="actions" style="margin-top:14px"><button type="button" data-mal="' + esc(l.id) + '">Bruk som mal for neste LAN</button></div>' : "") + "</details>";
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
  check(); go("neste"); toast("Malen er fylt inn. Husk å lagre både Neste LAN og Påmelding.");
});

/* ---------- Utskrift ---------- */
function printHtml(h) {
  $("print-area").innerHTML = h; document.body.classList.add("printing");
  addEventListener("afterprint", () => { document.body.classList.remove("printing"); $("print-area").innerHTML = ""; }, { once: true });
  const bilder = [...$("print-area").querySelectorAll("img")].map(i => i.decode().catch(() => {}));
  Promise.all(bilder).then(() => window.print());
}
const siteUrl = () => location.href.split("#")[0];
const lastScript = src => new Promise((ok, feil) => { if (window.qrcode) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => feil(new Error("Fikk ikke hentet QR-koden. Prøv igjen.")); document.head.append(s); });
const UT = {
  liste() {
    const P = S.adm.deltakere.slice().sort((a, b) => a.navn.localeCompare(b.navn, "no")), r = v => '<td class="box-cell"><i>' + (v ? "✓" : "") + "</i></td>";
    printHtml("<h1>" + esc(S.ev.navn) + "</h1><p>" + esc(range()) + " · " + P.length + " påmeldte</p><table><thead><tr><th>Navn</th><th>Alder</th><th>Mobil</th><th>Utstyr</th><th>Møtt</th><th>Betalt</th><th>Vasket</th></tr></thead><tbody>" +
      P.map(p => "<tr><td>" + esc(p.navn) + "</td><td>" + esc(p.alder) + "</td><td>" + esc(p.tlf) + "</td><td>" + esc(p.utstyr) + "</td>" + r(p.mott) + r(p.betalt) + r(p.vask) + "</tr>").join("") + "</tbody></table>");
  },
  foresatte() {
    const P = S.adm.deltakere.filter(p => p.fnavn || p.ftlf || p.info).sort((a, b) => a.navn.localeCompare(b.navn, "no"));
    printHtml("<h1>Foresatte og allergier</h1><p>" + esc(S.ev.navn) + ". Bare for LAN-Masters. Makuler arket etter LANet.</p><table><thead><tr><th>Deltaker</th><th>Foresatt</th><th>Mobil til foresatt</th><th>Allergier og annet</th></tr></thead><tbody>" +
      (P.map(p => "<tr><td>" + esc(p.navn) + "</td><td>" + esc(p.fnavn) + "</td><td>" + esc(p.ftlf) + "</td><td>" + esc(p.info) + "</td></tr>").join("") || '<tr><td colspan="4">Ingen.</td></tr>') + "</tbody></table>");
  },
  async plakat() {
    await lastScript("vendor/qrcode.js");
    const q = window.qrcode(0, "M"); q.addData(siteUrl()); q.make();
    printHtml('<div class="poster"><img class="poster-logo" src="afk-logo.png" alt="AFK"><h1>' + esc(S.ev.navn) + "</h1><p>Skann koden for program, turneringer og påmelding</p>" + q.createSvgTag({ cellSize: 8, margin: 0, scalable: true }) + "<p><b>" + esc(siteUrl().replace(/^https?:\/\//, "").replace(/index\.html$/, "")) + "</b></p></div>");
  }
};
$("t-print").addEventListener("click", async e => { const k = e.target.dataset.print; if (k) try { await UT[k](); } catch (err) { toast(err.message); } });

/* ---------- Nettsiden ---------- */
$("copy-admin").addEventListener("click", () => copy($("admin-link").value, "Admin-lenken er kopiert."));

/* ---------- Tegnes hver gang admin har nye data ---------- */
let lastet = false;
async function load() {
  lastet = true;
  if (S.versjon < SERVER) { penger = {}; erf = {}; setSjekk(std()); renderErf(); return; }
  try {
    const [a, b, c] = await Promise.all([get("sjekkliste"), get("budsjett"), get("erfaringer")]);
    penger = b || {}; erf = c || {};
    fill("budget", PENGER.map(k => penger[k] || "")); setSjekk(Array.isArray(a) ? a : std()); renderPenger(); renderErf();
  } catch (err) { lastet = false; toast(err.message); }
}
let lanSist = "";
window.AFK_A = {
  render() {
    const e = S.ev;
    for (const k of Object.keys(FELT)) fill(k, FELT[k].map(f => e[f]));
    $("admin-link").value = siteUrl() + "#admin";
    const old = S.versjon < SERVER;
    $("old-server").classList.toggle("hide", !old);
    $("old-what").textContent = (S.versjon ? "" : "bordoppsett, turneringer, premier, program, pakkeliste, ") + "«Har møtt», sjekkliste, pengeoversikt, erfaringer og kontaktinformasjon";
    $("private-left").classList.toggle("hide", !(e.til && today() > e.til && S.adm.deltakere.length));
    renderPrep(); renderSlutt(); renderPenger(); check();
    if (!lastet) load();
    else if (erf && lanSist !== JSON.stringify(S.lan)) renderErf();
    lanSist = JSON.stringify(S.lan);
  }
};
$("logout").addEventListener("click", () => { lastet = false; for (const g of Object.values(G)) g.saved = null; });
})();
