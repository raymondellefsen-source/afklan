// Fanen «Mat» i admin: meny, mengde per person og handleliste regnet ut fra hvor mange som er meldt på.
// Lagres som «plan» inni «budsjett» i fanen «Data», så det krever ingen ny Code.gs. «budsjett» tømmes når LANet avsluttes.
// Mengdene og prisene til neste LAN ligger derfor som «mat» i «erfaringer» (taVarePaa()).
(() => {
const { api, S, $, esc, toast, copy, erPameldt } = window.AFK, { uid, hentFane } = window.AFK_T, { printHtml } = window.AFK_A, { lagre } = window.AFK_N;
// Varer: navn, hylle, enhet, mengde i en pakke, pakkenavn (en/flere), pris per pakke, [g: glutenfri erstatning, l: laktosefri]
const VARER = {
  lefser: ["Tortillalefser", "Tørrvarer", "stk", 8, "pakke", "pakker", 25, { g: "gflefser" }],
  gflefser: ["Glutenfrie lefser", "Allergi", "stk", 6, "pakke", "pakker", 45],
  kjott: ["Kjøttdeig", "Kjøl og frys", "g", 400, "pakke", "pakker", 60],
  krydder: ["Tacokrydder", "Tørrvarer", "pose", 1, "pose", "poser", 12],
  saus: ["Tacosaus", "Tørrvarer", "glass", 1, "glass", "glass", 25],
  romme: ["Rømme", "Kjøl og frys", "g", 300, "beger", "beger", 22, { l: "lfromme" }],
  lfromme: ["Laktosefri rømme", "Allergi", "g", 300, "beger", "beger", 28],
  revet: ["Revet ost", "Kjøl og frys", "g", 400, "pose", "poser", 55, { l: "lfost" }],
  lfost: ["Laktosefri ost", "Allergi", "g", 400, "pakke", "pakker", 70],
  mais: ["Mais", "Tørrvarer", "g", 340, "boks", "bokser", 12],
  agurk: ["Agurk", "Frukt og grønt", "stk", 1, "stk", "stk", 20],
  brod: ["Brød", "Brød og bakst", "skiver", 16, "brød", "brød", 35, { g: "gfbrod" }],
  gfbrod: ["Glutenfritt brød", "Allergi", "skiver", 12, "brød", "brød", 50],
  smor: ["Smør", "Kjøl og frys", "g", 400, "pakke", "pakker", 35],
  gulost: ["Gulost i skiver", "Kjøl og frys", "g", 500, "pakke", "pakker", 75, { l: "lfost" }],
  skinke: ["Skinke", "Kjøl og frys", "g", 300, "pakke", "pakker", 40],
  egg: ["Egg", "Kjøl og frys", "stk", 18, "brett", "brett", 55],
  melk: ["Melk", "Kjøl og frys", "l", 1.75, "kartong", "kartonger", 36, { l: "lfmelk" }],
  lfmelk: ["Laktosefri melk", "Allergi", "l", 1, "kartong", "kartonger", 26],
  juice: ["Juice", "Drikke", "l", 1.5, "kartong", "kartonger", 32],
  storpizza: ["Stor pizza, bestilt", "Bestilles", "pizza", 1, "pizza", "pizzaer", 110, { g: "gfpizza" }],
  grandis: ["Grandiosa eller Grandis", "Kjøl og frys", "pizza", 1, "pizza", "pizzaer", 50, { g: "gfpizza" }],
  gfpizza: ["Glutenfri pizza", "Allergi", "pizza", 1, "pizza", "pizzaer", 75],
  dressing: ["Pizzadressing", "Tørrvarer", "flaske", 1, "flaske", "flasker", 30],
  toast: ["Toast fra kafeen", "Bestilles", "stk", 1, "stk", "stk", 25, { g: "gfpizza" }],
  bag: ["Baguetter", "Brød og bakst", "stk", 2, "pakke", "pakker", 28, { g: "gfbag" }],
  gfbag: ["Glutenfrie baguetter", "Allergi", "stk", 2, "pakke", "pakker", 45],
  smoreost: ["Ost til ostesmør", "Kjøl og frys", "g", 400, "pose", "poser", 55, { l: "lfost" }],
  brus: ["Brus", "Drikke", "l", 1.5, "flaske", "flasker", 25],
  chips: ["Potetgull", "Snacks", "g", 250, "pose", "poser", 30],
  taller: ["Papptallerkener", "Engangs og rydding", "stk", 50, "pakke", "pakker", 40],
  kopper: ["Pappkrus", "Engangs og rydding", "stk", 50, "pakke", "pakker", 35],
  serv: ["Servietter", "Engangs og rydding", "stk", 100, "pakke", "pakker", 25],
  sekk: ["Søppelsekker", "Engangs og rydding", "rull", 1, "rull", "ruller", 35],
  gCookies: ["Cookies", "Goodiebag", "stk", 1, "stk", "stk", 15, { g: "gfsnacks" }],
  gfsnacks: ["Glutenfri snacks", "Goodiebag", "stk", 1, "stk", "stk", 20],
  gMonster: ["Monster 0,5 l", "Goodiebag", "stk", 1, "boks", "bokser", 11],
  gSma: ["Innpakket smågodt", "Goodiebag", "stk", 1, "stk", "stk", 8],
  gMentos: ["Mentos", "Goodiebag", "stk", 1, "stk", "stk", 6.25],
  gSjoko: ["Mars, Twix eller Snickers", "Goodiebag", "stk", 1, "stk", "stk", 5]
};
const HYLLER = ["Bestilles", "Frukt og grønt", "Brød og bakst", "Kjøl og frys", "Tørrvarer", "Drikke", "Snacks", "Allergi", "Engangs og rydding", "Andre varer", "Goodiebag"];
// Mengder per person. Med ~ foran betyr tallet «én til så mange personer»
const RETTER = {
  taco: ["Taco", { lefser: 2.5, kjott: 100, krydder: "~10", saus: "~10", romme: 40, revet: 25, mais: 20, agurk: "~10" }],
  toast: ["Toast", { toast: 2 }],
  frokost: ["Brød og egg", { brod: 3, smor: 15, gulost: 25, skinke: 20, egg: 1, melk: .2, juice: .2 }],
  pizza: ["Stor pizza, bestilt", { storpizza: "~3.5", dressing: "~10" }],
  grandis: ["Frossenpizza", { grandis: 1, dressing: "~10" }],
  bag: ["Ostesmørbaguetter", { bag: 1, smor: 15, smoreost: 30 }],
  drikke: ["Brus og snacks", { brus: .75, chips: 40 }],
  engangs: ["Engangsutstyr", { taller: 5, kopper: 4, serv: 6, sekk: "~20" }],
  goodie: ["Goodiebag", { gCookies: 1, gMonster: 1, gSma: 1, gMentos: 1, gSjoko: 1 }]
};
// Et måltid: id, navn, retter å velge mellom, og om man kan skrive inn en egen rett
const MIDDAG = ["taco", "pizza", "grandis", "bag", "toast"];
const PLASS = [["fre", "Fredag kveld", MIDDAG, 1], ["lorF", "Lørdag frokost", ["frokost"], 1], ["lorM", "Lørdag middag", MIDDAG, 1], ["sonF", "Søndag frokost", ["frokost"], 1], ["sonM", "Søndag mat", MIDDAG, 1], ["helg", "Hele helgen", ["drikke"]], ["utstyr", "Utstyr", ["engangs"]], ["good", "Goodiebag", ["goodie"]]];
const STD = { fre: "taco", lorF: "frokost", lorM: "pizza", sonF: "frokost", sonM: "bag", helg: "drikke", utstyr: "engangs", good: "goodie" };

/* ---------- Det som lagres ----------
   per og pk har bare det som er endret fra forslagene over. Alt er objekter med faste nøkler, så to som endrer samtidig, kan slås sammen. */
const ob = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
let mal = null; // det som er tatt vare på fra forrige LAN
const FELT = { rett: {}, navn: {}, per: {}, pk: {}, egne: {}, kjopt: {}, hvem: {}, rest: {}, tomt: {}, diett: {}, tall: {}, om: {}, fast: {}, borte: {} };
// om: nytt navn eller ny hylle på en vare. fast: antall som er bestemt for hånd. borte: «vare» er tatt ut av handlelista, «rett|vare» ut av én rett
const rens = d => { const b = ob(d), p = b.plan ? ob(b.plan) : ob(mal), ut = {}; for (const k in FELT) ut[k] = { ...ob(p[k]) }; ut.ekstra = Array.isArray(p.ekstra) ? p.ekstra : []; return { ...b, plan: ut }; };
const L = lagre("budsjett", "t-mat", () => ({}), rens, () => alt());
const P = () => L.d.plan;
const MAKS = { mat: 200, good: 50, margin: 5, andre: 0, minst: 0 };
const num = k => +(P().tall[k] ?? MAKS[k]) || 0;

const egen = p => "egen_" + p;
const rettI = p => P().rett[p] ?? STD[p];
const rettNavn = r => RETTER[r]?.[0] || "Egen rett";
const V0 = v => VARER[v] || (e => [e.navn || "Vare", e.hylle || "Andre varer", e.enhet || "stk", 1, "pakke", "pakker", 0])(ob(P().egne[v]));
const V = v => { const o = P().om[v]; if (!o) return V0(v); const a = [...V0(v)]; a[0] = o.navn || a[0]; a[1] = o.hylle || a[1]; return a; };
const borte = (v, r) => !!P().borte[r ? r + "|" + v : v];
const pk = v => P().pk[v] || [V(v)[3], V(v)[6]];
const invers = (r, v) => String(RETTER[r]?.[1][v]).startsWith("~");
const alleI = r => [...new Set([...Object.keys(RETTER[r]?.[1] || {}), ...Object.keys(ob(P().per[r]))])].filter(v => VARER[v] || P().egne[v]);
const varerI = r => alleI(r).filter(v => !borte(v, r));
const tallI = (r, v) => +(ob(P().per[r])[v] ?? String(RETTER[r]?.[1][v] ?? 0).replace("~", "")) || 0;
const perP = (r, v) => { const n = tallI(r, v); return invers(r, v) ? (n > 0 ? 1 / n : 0) : n; };
const tall = (n, d = 2) => (+n.toFixed(d)).toLocaleString("no-NO");
const kr = n => Math.round(n).toLocaleString("no-NO") + " kr";
const mengde = (n, e) => e === "g" && n >= 1000 ? tall(n / 1000, 1) + " kg" : tall(n, n < 10 && e !== "g" ? 1 : 0) + " " + e;

/* ---------- Hvem som spiser ---------- */
function folk() {
  const A = S.adm.deltakere, inne = A.filter(erPameldt).length, venter = A.length - inne, ikke = Math.max(0, num("minst") - A.length), delt = A.length + ikke;
  return { inne, venter, ikke, delt, andre: num("andre"), alle: delt + num("andre") };
}
// Det som står i påmeldingen, er fritekst. Tallet er et forslag som admin kan rette
const ORD = { gluten: /glut|cøliak|coeliak|cøl[iy]/i, laktose: /lakto/i };
const fraPam = k => S.adm.deltakere.filter(p => ORD[k].test(p.info || "")).length;
const diett = k => { const n = P().diett[k]; return n == null || n === "" ? fraPam(k) : +n || 0; };

/* ---------- Utregningen ----------
   Antall × mengde per person, allergier byttet ut, litt ekstra, og rundet opp til hele pakker */
function regn() {
  const sum = {}, F = folk();
  const legg = (v, n, p) => { if (n > 0 && !borte(v)) { const x = sum[v] ||= { n: 0, fra: {} }; x.n += n; x.fra[p] = 1; } };
  for (const [p] of PLASS) {
    const r = rettI(p); if (!r) continue;
    const alle = r === "goodie" ? F.delt : F.alle;
    for (const v of varerI(r)) {
      const bytte = V(v)[7] || {}, per = perP(r, v); if (!per) continue;
      const gN = bytte.g ? Math.min(diett("gluten"), alle) : 0, lN = bytte.l ? Math.min(diett("laktose"), alle) : 0;
      legg(v, per * (alle - gN - lN), p);
      if (gN) legg(bytte.g, gN * (bytte.g === "gfpizza" ? 1 : per), p); // én glutenfri pizza til hver, uansett hvor mange som deler de store
      if (lN) legg(bytte.l, lN * per, p);
    }
  }
  return Object.entries(sum).map(([id, x]) => {
    const [ant, pris] = pk(id), hylle = V(id)[1], behov = x.n * (hylle === "Goodiebag" || hylle === "Allergi" ? 1 : 1 + num("margin") / 100), auto = ant > 0 ? Math.ceil(behov / ant - 1e-9) : 0, antall = P().fast[id] || auto;
    return { id, hylle, behov, auto, antall, fra: x.fra, netto: x.n, sum: antall * pris };
  });
}
const summer = l => { const s = { mat: 0, good: 0 }; for (const x of l) s[x.hylle === "Goodiebag" ? "good" : "mat"] += x.sum; return s; };
// Egne varer uten pakkestørrelse telles i enheten sin
const pakker = (id, n) => n + " " + (!VARER[id] && pk(id)[0] === 1 ? esc(V(id)[2]) : V(id)[n === 1 ? 4 : 5]);

/* ---------- Tegning ---------- */
function toppen(l) {
  const F = folk(), s = summer(l);
  $("ma-ant").textContent = F.alle; $("ma-delt").textContent = F.inne + F.venter; $("ma-andre").textContent = F.andre;
  $("ma-delt-t").textContent = F.inne + " har betalt, " + F.venter + " har ikke betalt";
  const boks = (navn, sum, maks) => { const tak = maks * F.delt, over = sum > tak; return '<div class="panel' + (over ? " over" : "") + '"><p><strong>' + navn + "</strong><strong>" + kr(sum) + '</strong></p><div class="stolpe"><i style="width:' + (tak ? Math.min(100, sum / tak * 100) : sum ? 100 : 0) + '%"></i></div><p class="small"><span class="rest-t">' + (over ? kr(sum - tak) + " over budsjettet" : kr(tak - sum) + " igjen av " + kr(tak)) + '</span><span class="muted">' + kr(F.delt ? sum / F.delt : 0) + " per deltaker, maks " + tall(maks) + "</span></p></div>"; };
  $("ma-penger").innerHTML = boks("Mat", s.mat, num("mat")) + boks("Goodiebags", s.good, num("good"));
  // Hva maten til hver gruppe koster. Goodiebagen går bare til deltakerne
  const del = (n, gjest) => n * ((F.alle ? s.mat / F.alle : 0) + (gjest || !F.delt ? 0 : s.good / F.delt));
  const rad = (navn, n, gjest, k) => n ? '<tr class="' + (k || "") + '"><td>' + navn + "</td><td>" + n + "</td><td>" + kr(del(n, gjest)) + "</td></tr>" : "";
  $("ma-fordel").innerHTML = F.alle ? rad("Har betalt", F.inne) + rad("Har ikke betalt", F.venter, 0, "venter") + rad("Ikke meldt seg på ennå", F.ikke, 0, "venter") + rad("Andre som spiser", F.andre, 1) + '<tr class="sum"><td>Til sammen</td><td>' + F.alle + "</td><td>" + kr(s.mat + s.good) + "</td></tr>" : "";
  $("ma-fordel-boks").classList.toggle("hide", !F.alle); $("ma-ingen").classList.toggle("hide", !!F.alle);
}
const ikon = d => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
const SOPPEL = ikon("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"), BLYANT = ikon("M4 20l1-5L16 4l4 4L9 19zM14 6l4 4");
/** Det som er fjernet, med en knapp for å ta det tilbake. */
const tilbake = (navn, l, r) => l.length ? '<div class="fjernet"><b>' + navn + "</b>" + l.map(v => '<div><span>' + esc(V(v)[0]) + '</span><button type="button" class="sm" data-tilbake="' + (r ? r + "|" : "") + v + '">Ta tilbake</button></div>').join("") + "</div>" : "";
const valgene = (l, naa) => l.map(([v, t]) => '<option value="' + v + '"' + (v === naa ? " selected" : "") + ">" + t + "</option>").join("");
function meny() {
  const apne = new Set([...document.querySelectorAll("#ma-meny details[open]")].map(d => d.id));
  $("ma-meny").innerHTML = PLASS.map(([p, navn, valg, kanEgen]) => {
    const r = rettI(p), l = r ? varerI(r) : [], eg = r === egen(p), did = "ma-d-" + p;
    return '<div class="panel"><div class="maltid"><b>' + navn + '</b><select data-plass="' + p + '" id="ma-m-' + p + '" aria-label="' + navn + '">' + valgene([...valg.map(k => [k, RETTER[k][0]]), ...(kanEgen ? [[egen(p), "Egen rett"]] : []), ["", "Ingenting"]], r) + "</select></div>" +
      (!r ? "" : (eg ? '<label class="egen-navn">Navn på retten<input data-rettnavn="' + p + '" id="ma-rn-' + p + '" maxlength="60" value="' + esc(P().navn[p] || "") + '" placeholder="For eksempel lasagne" autocomplete="off"></label>' : "") +
      '<details id="' + did + '"' + (apne.has(did) || eg && !l.length ? " open" : "") + "><summary>" + (eg ? "Varer og mengde" : "Mengde") + " per person</summary>" +
      l.map(v => '<div class="ing"><label for="ma-i-' + p + "-" + v + '">' + esc(V(v)[0]) + '<small data-til="' + p + "|" + v + '"></small></label><span class="inn"><input type="number" min="0" step="any" inputmode="decimal" id="ma-i-' + p + "-" + v + '" data-r="' + r + '" data-vare="' + v + '" value="' + tallI(r, v) + '"><span>' + (invers(r, v) ? "pers. per " + V(v)[2] : esc(V(v)[2])) + "</span>" + '<button type="button" class="ikon" data-fjern="' + v + '" data-fra="' + r + '" aria-label="Fjern ' + esc(V(v)[0]) + ' fra retten" title="Fjern">' + SOPPEL + "</button></span></div>").join("") + tilbake("Fjernet fra retten", alleI(r).filter(v => borte(v, r)), r) +
      '<form class="ny-vare" data-ny="' + r + '"><b>Legg til en vare</b><div class="ny-felt"><label>Vare<input name="navn" maxlength="60" required autocomplete="off"></label><label>Per person<input name="per" type="number" min="0" step="any" inputmode="decimal" required></label><label>Enhet<select name="enhet">' + valgene([["stk", "stk"], ["g", "g"], ["l", "l"]]) + '</select></label><label>I pakken<input name="pk" type="number" min="0" step="any" inputmode="decimal" placeholder="1"></label><label>Pris (kr)<input name="pris" type="number" min="0" step="any" inputmode="decimal"></label></div><button type="submit" class="sm">Legg til</button></form></details>') + "</div>";
  }).join("");
}
function menyTall() {
  const F = folk();
  for (const e of document.querySelectorAll("#ma-meny [data-til]")) { const [p, v] = e.dataset.til.split("|"), r = rettI(p), n = r === "goodie" ? F.delt : F.alle; e.textContent = borte(v) ? "Tatt ut av handlelista" : mengde(perP(r, v) * n, V(v)[2]) + " til " + n; }
}
function priser() {
  const alle = [...Object.keys(VARER), ...Object.keys(P().egne)];
  $("ma-priser").innerHTML = '<div class="ing to-inn"><span></span><span class="inn"><span>I pakken</span><span>Pris (kr)</span></span></div>' + HYLLER.flatMap(h => alle.filter(v => V(v)[1] === h)).map(v => '<div class="ing to-inn"><span>' + esc(V(v)[0]) + "<small>" + esc(V(v)[2]) + '</small></span><span class="inn">' + [0, 1].map(i => '<input type="number" min="0" step="any" inputmode="decimal" id="ma-p-' + v + "-" + i + '" data-pk="' + v + '" data-i="' + i + '" value="' + pk(v)[i] + '" aria-label="' + esc(V(v)[0]) + (i ? ", pris" : ", mengde i pakken") + '">').join("") + "</span></div>").join("");
}
let sort = "hylle", visning = "plan";
/** Lista i grupper, etter hylle i butikken eller etter måltid. En vare til flere måltider står bare én gang, så den ikke kjøpes dobbelt. */
const grupper = l => (sort === "hylle" ? HYLLER.map(h => [h, l.filter(x => x.hylle === h), h])
  : [["Brukes til flere måltider", l.filter(x => Object.keys(x.fra).length > 1)], ...PLASS.map(([p, n]) => [n + (rettI(p) === egen(p) && P().navn[p] ? ": " + P().navn[p] : ""), l.filter(x => Object.keys(x.fra).length === 1 && x.fra[p])])]).filter(g => g[1].length);
let red = null; // varen som endres nå
const blyant = (id, navn) => '<button type="button" class="ikon" data-endre="' + esc(id) + '" id="ma-e-' + esc(id) + '" aria-expanded="' + (red === id) + '" aria-label="Endre ' + esc(navn) + '" title="Endre">' + BLYANT + "</button>";
const plass = id => red === id ? '<div id="ma-red-her"></div>' : "";
/** Skjemaet under en vare på lista. Uten x er det noe som er skrevet inn under «Annet», og da er det bare teksten som kan endres. */
function redigering(x) {
  const felt = (t, n, v, mer) => "<label>" + t + '<input name="' + n + '" value="' + esc(String(v)) + '" autocomplete="off" ' + mer + "></label>", tallfelt = 'type="number" min="0" step="any" inputmode="decimal"';
  const knapper = '<div class="red-knapper"><button type="submit" class="sm red">Lagre</button><button type="button" class="sm" data-avbryt="1">Avbryt</button>' + (x ? '<button type="button" class="sm" data-ut="' + x.id + '">Fjern fra lista</button>' : "") + "</div>";
  if (!x) return '<form class="ny-vare" id="ma-red" data-red="' + esc(red) + '"><div class="ny-felt">' + felt("Tekst", "navn", P().ekstra.find(y => y.id === red).t, 'maxlength="120" required') + "</div>" + knapper + "</form>";
  const [navn, hylle, enhet] = V(x.id), [ant, pris] = pk(x.id);
  return '<form class="ny-vare" id="ma-red" data-red="' + x.id + '"><div class="ny-felt">' + felt("Vare", "navn", navn, 'maxlength="60" required') + felt("Antall å kjøpe", "antall", P().fast[x.id] || "", 'type="number" min="1" step="1" inputmode="numeric" placeholder="' + x.auto + '"') + felt("Pris per pakke (kr)", "pris", pris, tallfelt) + felt("I pakken (" + esc(enhet) + ")", "pk", ant, tallfelt) +
    (hylle === "Goodiebag" ? "" : "<label>Hylle<select name=\"hylle\">" + valgene(HYLLER.filter(h => h !== "Goodiebag").map(h => [h, h]), hylle) + "</select></label>") + '</div><p class="small muted">Lar du antallet stå tomt, regnes det ut fra hvor mange som er påmeldt.</p>' + knapper + "</form>";
}
function liste(l) {
  const K = P().kjopt, fjernet = Object.keys(P().borte).filter(k => borte(k) && !k.includes("|") && (VARER[k] || P().egne[k]));
  const rad = x => {
    const har = K[x.id], mer = har != null && x.antall > har, ok = har != null && !mer;
    return '<div class="rad' + (mer ? " mer" : "") + '"><label class="vare' + (ok ? " ok" : mer ? " mer" : "") + '"><input type="checkbox" data-kjop="' + x.id + '" id="ma-k-' + x.id + '"' + (ok ? " checked" : "") + '><span class="navn"><b>' + esc(V(x.id)[0]) + "</b>" +
      (mer ? '<small class="m">Dere har ' + har + ". Kjøp " + (x.antall - har) + " til.</small>" : ok && har > x.antall ? "<small>Kjøpt " + har + ", trenger " + x.antall + "</small>" : pk(x.id)[0] === 1 && V(x.id)[2] !== "l" ? "" : "<small>Trenger " + mengde(x.behov, V(x.id)[2]) + "</small>") + (P().fast[x.id] ? "<small>Antallet er bestemt av dere. Utregnet: " + x.auto + "</small>" : "") +
      '</span><span class="ant">' + pakker(x.id, x.antall) + "<small>ca. " + kr(x.sum) + "</small></span></label>" + blyant(x.id, V(x.id)[0]) + "</div>" + plass(x.id);
  };
  const fokus = document.activeElement?.id, skjema = $("ma-red");
  $("ma-liste").innerHTML = grupper(l).map(([navn, g, h]) => '<div class="panel"><div class="hylle"><h4>' + esc(navn) + "</h4>" + (h ? '<input data-hvem="' + h + '" id="ma-h-' + HYLLER.indexOf(h) + '" value="' + esc(P().hvem[h] || "") + '" maxlength="40" placeholder="Hvem handler?" aria-label="Hvem handler: ' + h + '" autocomplete="off">' : "") + "</div>" + g.map(rad).join("") + "</div>").join("") +
    (P().ekstra.length ? '<div class="panel"><div class="hylle"><h4>Annet</h4></div>' + P().ekstra.map(x => '<div class="rad"><div class="vare' + (x.ok ? " ok" : "") + '"><input type="checkbox" id="ma-x-' + esc(x.id) + '" data-ekstra="' + esc(x.id) + '"' + (x.ok ? " checked" : "") + '><label class="navn" for="ma-x-' + esc(x.id) + '"><b>' + esc(x.t) + '</b></label><button type="button" class="sm" data-bort="' + esc(x.id) + '">Fjern</button></div>' + blyant(x.id, x.t) + "</div>" + plass(x.id)).join("") + "</div>" : "") +
    (fjernet.length ? '<div class="panel">' + tilbake("Fjernet fra lista", fjernet) + "</div>" : "");
  // Skjemaet som er åpent, flyttes med, så det noen holder på å skrive, ikke forsvinner når tallene oppdateres
  const sted = $("ma-red-her"); if (sted && skjema?.dataset.red === red) sted.replaceWith(skjema); else if (sted) sted.outerHTML = redigering(l.find(x => x.id === red)); else red = null;
  if (fokus && $(fokus) && document.activeElement !== $(fokus)) $(fokus).focus({ preventScroll: true });
  const ferdig = l.filter(x => K[x.id] >= x.antall).length + P().ekstra.filter(x => x.ok).length;
  $("ma-status").textContent = ferdig + " av " + (l.length + P().ekstra.length) + " kjøpt";
}

/* ---------- Etter LANet: hva ble til overs ---------- */
const kanLaere = l => l.filter(x => x.hylle !== "Allergi" && x.hylle !== "Goodiebag");
// Det som ble brukt, delt på det menyen sa. Tok det slutt, foreslås 15 % mer
function faktor(x) {
  if (P().tomt[x.id]) return 1.15;
  const har = P().kjopt[x.id] ?? x.antall, rest = +P().rest[x.id] || 0;
  return rest > 0 ? Math.max(0, har - rest) * pk(x.id)[0] / x.netto : 1;
}
function neste(x) {
  const n = folk().alle || 1, f = faktor(x), e = esc(V(x.id)[2]), per = y => y < .15 ? "1 " + e + " til " + tall(1 / y, 1) + " pers." : tall(y, y < 1 ? 2 : 1) + " " + e, naa = x.netto / n;
  return Math.abs(f - 1) < .01 ? '<span class="muted">Som nå</span>' : !f ? '<span class="ned">Dropp den</span>' : '<b class="' + (f > 1 ? "opp" : "ned") + '">' + per(naa * f) + "</b><small>nå " + per(naa) + "</small>";
}
function rester(l) {
  $("ma-rester").innerHTML = kanLaere(l).map(x => { const n = esc(V(x.id)[0]); return '<div class="rest"><span>' + n + "<small>Kjøpt " + pakker(x.id, P().kjopt[x.id] ?? x.antall) + '</small></span><input type="number" min="0" step="any" inputmode="decimal" id="ma-r-' + x.id + '" data-rest="' + x.id + '" value="' + (P().rest[x.id] || "") + '" placeholder="0" aria-label="' + n + ', til overs"><input type="checkbox" id="ma-t-' + x.id + '" data-tomt="' + x.id + '"' + (P().tomt[x.id] ? " checked" : "") + ' aria-label="' + n + ' tok slutt"><span id="ma-ny-' + x.id + '">' + neste(x) + "</span></div>"; }).join("") || '<p class="muted">Handlelista er tom.</p>';
}
/** Kjøres rett før LANet avsluttes: mengdene, menyen og prisene følger med til neste LAN, rettet etter det som ble til overs. */
async function taVarePaa() {
  await hentAlt();
  if (!endret()) return;
  const p = JSON.parse(JSON.stringify(P())), F = kanLaere(regn()).map(x => [x.id, faktor(x)]).filter(x => Math.abs(x[1] - 1) >= .01), brukt = new Set(PLASS.map(x => rettI(x[0])).filter(Boolean));
  for (const [v, k] of F) for (const r of brukt) if (varerI(r).includes(v)) (p.per[r] ||= {})[v] = k ? +(invers(r, v) ? tallI(r, v) / k : tallI(r, v) * k).toPrecision(3) : 0;
  const ny = { rett: p.rett, navn: p.navn, per: p.per, pk: p.pk, egne: p.egne, om: p.om, borte: p.borte, tall: { ...p.tall, minst: 0, andre: 0 } };
  const e = ob((await api("dataGet", { kode: S.kode, key: "erfaringer" })).verdi);
  await api("dataSet", { kode: S.kode, key: "erfaringer", verdi: { ...e, mat: ny } });
}
const endret = () => Object.keys(FELT).some(k => Object.keys(P()[k]).length);

/* ---------- Kobling ---------- */
function lett() { const l = regn(); toppen(l); menyTall(); liste(l); return l; }
function alt() {
  if (!L.d || !S.adm) return;
  const fokus = document.activeElement?.id;
  for (const k of ["gluten", "laktose"]) { $("ma-" + k).value = diett(k); const n = fraPam(k); $("ma-" + k + "-t").textContent = n + " har skrevet det i påmeldingen"; }
  $("ma-minst").value = num("minst") || ""; for (const k of ["margin", "mat", "good"]) $("ma-b-" + k).value = num(k);
  meny(); priser(); rester(lett());
  // På mobil vises menyen og lista hver for seg (data-visning i style.css)
  $("ma-plan").classList.toggle("hide", visning === "etter"); fane.dataset.visning = visning; $("ma-etter").classList.toggle("hide", visning !== "etter");
  for (const b of document.querySelectorAll("#t-mat [data-vis],#t-mat [data-sort]")) { const on = b.dataset.vis ? b.dataset.vis === visning : b.dataset.sort === sort; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
  if (fokus && $(fokus) && document.activeElement !== $(fokus)) $(fokus).focus({ preventScroll: true });
}
const hentAlt = async () => { mal = ob(ob((await api("dataGet", { kode: S.kode, key: "erfaringer" })).verdi).mat); await L.hent(); };
const fane = $("t-mat");
fane.addEventListener("input", e => {
  const t = e.target, d = t.dataset, n = Math.max(0, +t.value || 0), p = P();
  if (d.vare) { (p.per[d.r] = { ...p.per[d.r] })[d.vare] = n; for (const i of document.querySelectorAll('#ma-meny [data-r="' + d.r + '"][data-vare="' + d.vare + '"]')) if (i !== t) i.value = t.value; }
  else if (d.pk) { const ny = [...pk(d.pk)]; ny[+d.i] = n; p.pk[d.pk] = ny; }
  else if (d.diett) p.diett[d.diett] = t.value === "" ? "" : Math.round(n);
  else if (d.tall) p.tall[d.tall] = d.tall === "margin" ? Math.min(50, n) : d.tall === "minst" ? Math.min(500, Math.round(n)) : n;
  else if (d.hvem) { p.hvem[d.hvem] = t.value; L.save(); return; }
  else if (d.rettnavn) { p.navn[d.rettnavn] = t.value; L.save(); return; }
  else if (d.rest) { p.rest[d.rest] = n; if (n) { p.tomt[d.rest] = false; $("ma-t-" + d.rest).checked = false; } $("ma-ny-" + d.rest).innerHTML = neste(regn().find(x => x.id === d.rest)); L.save(); return; }
  else return;
  lett(); L.save();
});
fane.addEventListener("change", e => {
  const t = e.target, d = t.dataset, p = P();
  if (d.plass) p.rett[d.plass] = t.value;
  else if (d.kjop) { if (t.checked) p.kjopt[d.kjop] = regn().find(y => y.id === d.kjop).antall; else delete p.kjopt[d.kjop]; lett(); L.save(true); return; }
  else if (d.ekstra) { p.ekstra = p.ekstra.map(x => x.id === d.ekstra ? { ...x, ok: t.checked } : x); lett(); L.save(true); return; }
  else if (d.tomt) { p.tomt[d.tomt] = t.checked; if (t.checked) p.rest[d.tomt] = 0; }
  else return;
  alt(); L.save();
});
fane.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset, p = P();
  if (d.andre) { p.tall.andre = Math.max(0, num("andre") + +d.andre); lett(); L.save(); }
  else if (d.vis) { visning = d.vis; alt(); }
  else if (d.sort) { sort = d.sort; alt(); }
  else if (d.bort) { p.ekstra = p.ekstra.filter(x => x.id !== d.bort); lett(); L.save(true); }
  else if (d.endre) { red = red === d.endre ? null : d.endre; liste(regn()); (red ? $("ma-red").elements.navn : $("ma-e-" + d.endre)).focus({ preventScroll: true }); $("ma-red")?.scrollIntoView({ block: "nearest" }); }
  else if (d.avbryt) { const id = red; red = null; liste(regn()); $("ma-e-" + id)?.focus({ preventScroll: true }); }
  else if (d.ut) { p.borte[d.ut] = true; red = null; lett(); L.save(true); toast(V(d.ut)[0] + " er fjernet. Du kan ta den tilbake nederst på lista."); }
  else if (d.tilbake) { delete p.borte[d.tilbake]; alt(); L.save(true); }
  else if (d.fjern && VARER[d.fjern]) { p.borte[d.fra + "|" + d.fjern] = true; alt(); L.save(true); }
  else if (d.fjern) {
    const r = { ...p.per[d.fra] }; delete r[d.fjern]; p.per[d.fra] = r;
    if (!Object.values(p.per).some(x => d.fjern in ob(x))) { delete p.egne[d.fjern]; delete p.pk[d.fjern]; delete p.om[d.fjern]; delete p.fast[d.fjern]; delete p.borte[d.fjern]; delete p.kjopt[d.fjern]; }
    alt(); L.save(true);
  }
});
fane.addEventListener("submit", e => {
  const id = e.target.dataset.red; if (!id) return; e.preventDefault();
  const f = e.target.elements, p = P(), navn = f.navn.value.trim(); if (!navn) return;
  if (!f.pris) p.ekstra = p.ekstra.map(x => x.id === id ? { ...x, t: navn } : x);
  else {
    const o = {}, n = Math.round(+f.antall.value), hylle = f.hylle?.value, ny = [+f.pk.value > 0 ? +f.pk.value : pk(id)[0], Math.max(0, +f.pris.value || 0)];
    if (navn !== V0(id)[0]) o.navn = navn; if (hylle && hylle !== V0(id)[1]) o.hylle = hylle;
    if (Object.keys(o).length) p.om[id] = o; else delete p.om[id];
    if (n > 0) p.fast[id] = n; else delete p.fast[id];
    if (ny.some((x, i) => x !== pk(id)[i])) p.pk[id] = ny;
  }
  red = null; alt(); L.save(true); toast(navn + " er endret."); $("ma-e-" + id)?.focus({ preventScroll: true });
});
fane.addEventListener("submit", e => {
  const r = e.target.dataset.ny, f = e.target.elements; if (!r) return; e.preventDefault();
  const navn = f.navn.value.trim(), v = "e" + uid(), p = P(); if (!navn) return;
  p.egne[v] = { navn, enhet: f.enhet.value, hylle: r === "goodie" ? "Goodiebag" : "Andre varer" };
  p.pk[v] = [+f.pk.value > 0 ? +f.pk.value : 1, Math.max(0, +f.pris.value || 0)];
  p.per[r] = { ...p.per[r], [v]: Math.max(0, +f.per.value || 0) };
  alt(); L.save(true); toast(navn + " er lagt til.");
});
$("ma-ny").addEventListener("submit", e => { e.preventDefault(); const t = $("ma-ny-t").value.trim(); if (!t) return; P().ekstra = [...P().ekstra, { id: uid(), t, ok: false }]; $("ma-ny-t").value = ""; lett(); L.save(true); });
// Det som gjenstår å kjøpe
const igjen = () => regn().map(x => ({ ...x, kjop: x.antall - (P().kjopt[x.id] || 0) })).filter(x => x.kjop > 0);
$("ma-kopi").addEventListener("click", () => {
  const l = igjen(), x = P().ekstra.filter(y => !y.ok); if (!l.length && !x.length) { toast("Alt er kjøpt."); return; }
  copy("🛒 Handleliste til " + S.ev.navn + ", " + folk().alle + " personer\n" + grupper(l).map(([n, g, h]) => "\n" + n + (P().hvem[h] ? " (" + P().hvem[h] + ")" : "") + "\n" + g.map(y => "• " + V(y.id)[0] + ": " + pakker(y.id, y.kjop)).join("\n") + "\n").join("") + (x.length ? "\nAnnet\n" + x.map(y => "• " + y.t).join("\n") : ""), "Handlelista er kopiert.");
});
$("ma-print").addEventListener("click", () => {
  const l = igjen(), x = P().ekstra.filter(y => !y.ok);
  printHtml("<h1>Handleliste</h1><p>" + esc(S.ev.navn) + ", " + folk().alle + " personer</p>" + grupper(l).map(([n, g, h]) => "<h2>" + esc(n + (P().hvem[h] ? " (" + P().hvem[h] + ")" : "")) + "</h2>" + g.map(y => "<p>☐ " + esc(V(y.id)[0] + ": " + pakker(y.id, y.kjop)) + "</p>").join("")).join("") + (x.length ? "<h2>Annet</h2>" + x.map(y => "<p>☐ " + esc(y.t) + "</p>").join("") : ""));
});
document.querySelector(".admin-nav").addEventListener("click", e => { if (e.target.closest('[data-t="mat"]')) hentFane("t-mat", async () => { await hentAlt(); alt(); }); });
window.AFK_MAT = {
  taVarePaa, glem() { L.d = null; red = null; mal = null; },
  /** Nye påmeldinger og betalinger: bare tallene tegnes på nytt, så det noen holder på å skrive i menyen, blir stående. */
  render() { if (L.d && S.adm) lett(); },
  async sum() { await hentAlt(); return summer(regn()); }
};
})();
