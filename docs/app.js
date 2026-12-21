(() => {
const API = (window.AFK_API_URL || "").trim();
const DEMO = !API;
const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const S = { ev: null, pub: [], antall: 0, adm: null, kode: "", tab: "del", done: false };

/* ---------- Demo-data ---------- */
const demoEv = {navn:"AFK LAN Vår 2027",sted:"Dal Gård",fra:"2027-04-23",til:"2027-04-25",frist:"2027-04-16",maks:40,pris:300,dep:200,vipps:"https://qr.vipps.no/box/47bf0e97-e51d-4305-9a24-9f7ddb8983e3/pay-in",open:true};
let demoP = [["Ola Nordmann",16,"Kari Nordmann",1],["Sara Hansen",15,"Per Hansen",1],["Jonas Berg",17,"Lise Berg",1],["Emil Johansen",14,"Tone Johansen",0],["Nora Larsen",16,"Geir Larsen",1]]
  .map((a,i)=>({id:"d"+i,registrert:"",navn:a[0],alder:a[1],tlf:"900 00 00"+i,utstyr:"PC",fnavn:a[2],ftlf:"911 00 00"+i,info:"",betalt:!!a[3],vask:false,kommentar:""}));
const kort = n => { const d=n.split(/\s+/).filter(Boolean); return d.length<2?(d[0]||""):d[0]+" "+d[d.length-1][0]+"." };

async function demo(a, b) {
  await new Promise(r => setTimeout(r, 150));
  if (a === "public") return { ev: demoEv, antall: demoP.length, deltakere: demoP.map(p => ({ navn: kort(p.navn), betalt: p.betalt })) };
  if (a === "register") { const d=b.data; demoP.push({id:"d"+Date.now(),navn:d.navn,alder:+d.alder,tlf:d.tlf,utstyr:d.utstyr,fnavn:d.fnavn,ftlf:d.ftlf,info:d.info,betalt:false,vask:false,kommentar:""}); return {ok:true,navn:d.navn}; }
  if (b.kode !== "demo") throw new Error("Feil kode. I demomodus er koden «demo».");
  if (a === "admin") return { ok: true, ev: demoEv, deltakere: demoP };
  if (a === "update") { demoP.find(p => p.id === b.id)[b.felt] = b.verdi; return { ok: true }; }
  if (a === "delete") { demoP = demoP.filter(p => p.id !== b.id); return { ok: true }; }
  if (a === "settings") { Object.assign(demoEv, b.ev); return { ok: true, ev: demoEv }; }
}

/* ---------- API ---------- */
async function api(a, body) {
  if (DEMO) return demo(a, body || {});
  let r;
  if (a === "public") r = await fetch(API + "?a=public");
  else r = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ a, ...body }) });
  if (!r.ok) throw new Error("Fikk ikke kontakt med serveren. Prøv igjen.");
  const j = await r.json();
  if (j.feil) throw new Error(j.feil);
  return j;
}

/* ---------- Datoer ---------- */
const M = ["januar","februar","mars","april","mai","juni","juli","august","september","oktober","november","desember"];
const dp = s => { const [y,m,d] = String(s||"").split("-").map(Number); return { y, m, d } };
const fd = s => { if (!s) return "–"; const x = dp(s); return x.m ? x.d + ". " + M[x.m-1] : s };
const range = () => { const e=S.ev; if(!e.fra) return "Kommer"; const a=dp(e.fra), b=dp(e.til||e.fra); return a.m===b.m ? (a.d===b.d? a.d+". "+M[a.m-1] : a.d+".–"+b.d+". "+M[b.m-1]) : fd(e.fra)+" – "+fd(e.til) };
const today = () => { const n=new Date(); return n.getFullYear()+"-"+String(n.getMonth()+1).padStart(2,"0")+"-"+String(n.getDate()).padStart(2,"0") };
const isOpen = () => S.ev.open && (!S.ev.frist || today() <= S.ev.frist) && (!S.ev.maks || S.antall < S.ev.maks);

/* ---------- Statisk innhold ---------- */
const RULES = ["Hør på mentorers beskjeder.","Rydd opp etter deg.","Lager du mat, vask alt etter deg.","Legg deg til tida.","Følg romfordelingene (grunnet brannsikkerhet).","Ikke last ned unødvendig. Last ned alt du trenger første kvelden.","Ikke «lån» andres PC uten å spørre.","Ikke løp ved PC-ene.","Alle deltakere skal betale full pris for LAN. Ingen unntak.","Ikke ta stoler utenom de som er tildelt, eller hvis du har med egen.","Alle må bli med å rydde og vaske før man drar.","Alle må ha eget liggeunderlag eller madrass. Ikke bruk det på Dal."];
const PACK = ["PC eller konsoll","Skjerm, mus, tastatur, headset","Skjøteledning med nok uttak","Nettverkskabel (minst 5 m)","Mobillader","Deodorant","Dusjsåpe","Håndkle","Boxer og sokker","Toalettsaker","Liggeunderlag eller madrass","Dyne eller sovepose","Pute","Snacks","Pynt","LAN-outfit","Klær til søndagsmøtet"];
const AG = [["Fredag",[["18:00","Opprigg"],["18:30","Oppstart"],["02:00","Leggetid"]]],["Lørdag",[["10:00","Frokost"],["16:00","Turnering"],["18:00","Middag"],["18:15","Premieutdeling"],["20:00","Counter-Strike"],["02:00","Leggetid"]]],["Søndag",[["10:00","Frokost"],["16:00","Vask starter"],["18:00","Slutt og henting"]]]];
$("rules").innerHTML = RULES.map(r => "<li>" + esc(r) + "</li>").join("");
$("pack").innerHTML = PACK.map(r => "<li>" + esc(r) + "</li>").join("");
$("agenda").innerHTML = AG.map(([d,l]) => '<div class="card"><h3>' + d + '</h3><div class="t">' + l.map(([t,x]) => "<b>" + t + "</b><span>" + esc(x) + "</span>").join("") + "</div></div>").join("");

/* ---------- Visning ---------- */
const set = (c, v) => document.querySelectorAll(c).forEach(e => e.textContent = v);
function renderEv() {
  const e = S.ev; if (!e) return;
  set(".e-sted", e.sted); set(".e-dato", range()); set(".e-frist", fd(e.frist)); set(".e-pris", e.pris); set(".e-dep", e.dep); set(".e-maks", e.maks || "∞");
  set(".e-igjen", e.maks ? Math.max(0, e.maks - S.antall) : "Mange");
  $("vipps-link").href = e.vipps;
  const open = isOpen();
  $("reg-closed").classList.toggle("hide", open || S.done);
  $("reg-form-wrap").classList.toggle("hide", !open || S.done);
  $("reg-done").classList.toggle("hide", !S.done);
}
function renderList() {
  $("dl-count").textContent = S.antall;
  $("dl-meter").style.width = (S.ev && S.ev.maks ? Math.min(100, S.antall / S.ev.maks * 100) : 0) + "%";
  $("dl-list").innerHTML = S.pub.length ? S.pub.map(p => "<li><span>" + esc(p.navn) + '</span><span class="badge ' + (p.betalt ? "b-ok" : "b-wait") + '">' + (p.betalt ? "Betalt" : "Venter på betaling") + "</span></li>").join("") : '<li class="muted">Ingen påmeldte ennå.</li>';
}
let MS = [];
function renderAdmin() {
  const A = S.adm;
  $("a-login").classList.toggle("hide", !!A); $("a-panel").classList.toggle("hide", !A);
  if (!A) return;
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === S.tab));
  ["del","mld","inn"].forEach(t => $("t-" + t).classList.toggle("hide", t !== S.tab));
  const P = A.deltakere, e = A.ev, b = P.filter(p => p.betalt).length, v = P.filter(p => p.vask).length;
  $("stats").innerHTML = [["Påmeldt",P.length],["Betalt",b],["Venter",P.length-b],["Innbetalt",b*e.pris+" kr"],["Depositum å betale tilbake",v*e.dep+" kr"]].map(([l,x]) => "<div><b>" + x + "</b><small>" + l + "</small></div>").join("");
  const q = $("a-sok").value.toLowerCase();
  $("a-rows").innerHTML = P.filter(p => p.navn.toLowerCase().includes(q)).map(p => "<tr><td><b>" + esc(p.navn) + "</b><br><span class=muted>" + esc(p.utstyr) + "</span></td><td>" + esc(p.alder) + "</td><td>" + esc(p.tlf) + "</td><td>" + esc(p.fnavn) + "<br><span class=muted>" + esc(p.ftlf) + "</span></td><td>" + esc(p.info) + '</td><td><input type="checkbox" aria-label="Betalt" data-id="' + esc(p.id) + '" data-k="betalt"' + (p.betalt ? " checked" : "") + '></td><td><input type="checkbox" aria-label="Vask godkjent" data-id="' + esc(p.id) + '" data-k="vask"' + (p.vask ? " checked" : "") + '></td><td><button class="btn sm" data-del="' + esc(p.id) + '">Fjern</button></td></tr>').join("");
  const url = location.href.split("#")[0] + "#pamelding";
  MS = [["Påmelding",`Hjertelig velkommen til LAN-party!\n\nHelgen ${range()} blir det LAN på ${e.sted}.\n\nMeld deg på her: ${url}\nDu betaler ${e.pris} kr til AFK-LAN Kassa i Vipps når du har fylt ut skjemaet. Etter du har betalt blir du lagt til i info-gruppa.\n\nPåmeldingsfristen er ${fd(e.frist)}, men ingen grunn til å vente.\n\nObs! LANet er for de som er i BUK-alder.`],
    ["Påminnelse om frist",`VIKTIG!\nI kveld er fristen for å melde seg på LAN.\nHvis du fortsatt vil være med, men ikke har meldt deg på, så gjør det nå: ${url}`],
    ["Til foreldre om vask",`Hei alle foreldre!\n\nNeste helg er det LAN, og vi vil bare presisere et par ting, mest fordi enkelte ungdommer har ninja-evner når det kommer til å snike seg unna vasking.\n\n- Vi gir beskjed når vasken er ferdig og det er klart for henting.\n- Hvis noen blir hentet før vi er ferdige med vask, beholdes depositumet på ${e.dep} kr.\n\nTakk for forståelsen!`],
    ["Søndag morgen til foreldre",`God morgen! I dag avslutter vi LANet. Ungdommene må være med på vasken og få den godkjent av LAN-ansvarlig for å få tilbake depositumet på ${e.dep} kr. Vi sier fra når det er klart for henting.`]];
  $("msgs").innerHTML = MS.map((m,i) => "<h3>" + m[0] + '</h3><div class="msg">' + esc(m[1]) + '</div><button class="btn sm" data-copy="' + i + '">Kopier</button>').join('<div style="height:20px"></div>');
  for (const k of ["navn","sted","fra","til","frist","maks","pris","dep","vipps"]) if (document.activeElement !== $("s-"+k)) $("s-" + k).value = e[k];
  $("s-open").checked = e.open;
}
function render() { renderEv(); renderList(); renderAdmin(); }

function view() {
  const v = location.hash.slice(1) || "hjem";
  const ok = ["hjem","pamelding","info","deltakere","admin"].includes(v) ? v : "hjem";
  document.querySelectorAll(".view").forEach(x => x.classList.toggle("hide", x.id !== "v-" + ok));
  document.querySelectorAll("nav.top a").forEach(a => a.classList.toggle("on", a.dataset.v === ok));
  loadPublic();
  window.scrollTo(0, 0);
}

async function loadPublic() {
  try { const j = await api("public"); S.ev = j.ev; S.pub = j.deltakere; S.antall = j.antall; render(); }
  catch (err) { $("dl-list").innerHTML = '<li class="muted">' + esc(err.message) + '</li>'; }
}
async function loadAdmin() { const j = await api("admin", { kode: S.kode }); S.adm = j; S.ev = j.ev; render(); }

/* ---------- Påmelding ---------- */
$("reg").addEventListener("submit", async x => {
  x.preventDefault();
  const g = k => $("r-" + k).value.trim();
  const miss = ["navn","alder","tlf","fnavn","ftlf"].filter(k => !g(k));
  if (miss.length) { $("r-err").textContent = "Fyll ut navn, alder og mobilnumre."; $("r-" + miss[0]).focus(); return; }
  if (!$("r-camp").checked || !$("r-regler").checked || !$("r-vask").checked) { $("r-err").textContent = "Du må krysse av for alle tre punktene."; return; }
  const btn = x.submitter || x.target.querySelector("button"); btn.disabled = true; btn.textContent = "Sender …"; $("r-err").textContent = "";
  try {
    const j = await api("register", { data: { navn: g("navn"), alder: g("alder"), tlf: g("tlf"), utstyr: $("r-utstyr").value, fnavn: g("fnavn"), ftlf: g("ftlf"), info: g("info"), camp: true, regler: true, vask: true, nettside: $("r-nettside").value } });
    $("d-navn").textContent = j.navn || g("navn");
    $("reg").reset(); S.done = true; renderEv(); $("reg-done").scrollIntoView(); loadPublic();
  } catch (err) { $("r-err").textContent = err.message; }
  finally { btn.disabled = false; btn.textContent = "Gå videre til betaling"; }
});

/* ---------- Admin ---------- */
$("login").addEventListener("submit", async x => {
  x.preventDefault(); S.kode = $("a-pin").value.trim(); $("a-err").textContent = "Logger inn …";
  try { await loadAdmin(); $("a-pin").value = ""; $("a-err").textContent = ""; try { sessionStorage.setItem("afk-kode", S.kode) } catch {} }
  catch (err) { S.kode = ""; $("a-err").textContent = err.message; }
});
$("logout").addEventListener("click", () => { S.adm = null; S.kode = ""; try { sessionStorage.removeItem("afk-kode") } catch {} render(); });
document.querySelector(".tabs").addEventListener("click", x => { const t = x.target.dataset.t; if (t) { S.tab = t; renderAdmin(); } });
$("a-sok").addEventListener("input", renderAdmin);
$("a-rows").addEventListener("change", async x => {
  const c = x.target; if (!c.dataset.id) return;
  const p = S.adm.deltakere.find(p => p.id === c.dataset.id); const old = p[c.dataset.k];
  p[c.dataset.k] = c.checked; renderAdmin();
  try { await api("update", { kode: S.kode, id: p.id, felt: c.dataset.k, verdi: c.checked }); }
  catch (err) { p[c.dataset.k] = old; renderAdmin(); $("copied").textContent = err.message; }
});
let delArmed = null;
$("a-rows").addEventListener("click", async x => {
  const id = x.target.dataset.del; if (!id) return;
  if (delArmed !== id) { delArmed = id; x.target.textContent = "Sikker?"; setTimeout(() => { if (delArmed === id) { delArmed = null; renderAdmin(); } }, 4000); return; }
  delArmed = null; x.target.disabled = true;
  try { await api("delete", { kode: S.kode, id }); await loadAdmin(); } catch (err) { $("copied").textContent = err.message; renderAdmin(); }
});
const copy = (t, msg, el) => navigator.clipboard?.writeText(t).then(() => { (el || $("copied")).textContent = msg }, () => { $("copied").textContent = "Nettleseren stoppet kopieringen." });
$("msgs").addEventListener("click", x => { const i = x.target.dataset.copy; if (i != null) copy(MS[i][1], "Kopiert", x.target); });
$("copy-csv").addEventListener("click", () => copy(["Navn\tAlder\tMobil\tUtstyr\tForesatt\tForesatt mobil\tInfo\tBetalt\tVask godkjent", ...S.adm.deltakere.map(p => [p.navn,p.alder,p.tlf,p.utstyr,p.fnavn,p.ftlf,p.info,p.betalt?"Ja":"Nei",p.vask?"Ja":"Nei"].join("\t"))].join("\n"), "Kopiert. Lim inn i et regneark."));
$("copy-tlf").addEventListener("click", () => copy(S.adm.deltakere.map(p => p.ftlf).join(", "), "Mobilnumrene er kopiert."));
$("settings").addEventListener("submit", async x => {
  x.preventDefault(); const ev = {};
  for (const k of ["navn","sted","fra","til","frist","vipps"]) ev[k] = $("s-" + k).value;
  for (const k of ["maks","pris","dep"]) ev[k] = +$("s-" + k).value;
  ev.open = $("s-open").checked; $("s-ok").textContent = "Lagrer …";
  try { const j = await api("settings", { kode: S.kode, ev }); S.adm.ev = S.ev = j.ev; render(); $("s-ok").textContent = "Lagret."; }
  catch (err) { $("s-ok").textContent = err.message; }
});

/* ---------- Oppstart ---------- */
if (DEMO) { $("demo").classList.remove("hide"); }
try { const k = sessionStorage.getItem("afk-kode"); if (k) { S.kode = k; loadAdmin().catch(() => { S.kode = ""; }); } } catch {}
addEventListener("hashchange", view);
view();
})();
