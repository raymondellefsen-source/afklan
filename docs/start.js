// Kjøres før siden tegnes. Ligger i egen fil fordi Content-Security-Policy i index.html ikke tillater skript inni siden.
// Adressene: deltakersidene er /#lan, /#pamelding og så videre, og admin er /admin (docs/admin.html sender dit). Lenker til #admin virker fortsatt
// Vises siden inni en annen nettside, stopper den og viser bare en lenke. Ellers kunne noen lurt en innlogget admin til å trykke på noe
if (window.top !== window.self) {
  window.stop();
  document.documentElement.innerHTML = '<body style="font:18px system-ui,sans-serif;padding:24px"><a href="/" target="_blank" rel="noopener">Åpne AFK LAN</a></body>';
  throw new Error("Siden kan ikke vises inni en annen side.");
}
window.AFK_RUTE = (() => {
  const paAdmin = () => /\/admin$/.test(location.pathname);
  const side = () => location.hash.slice(1) || (paAdmin() ? "admin" : "");
  // Full adresse til en side. ?test=1 blir med, så testsiden lenker til seg selv
  const url = s => new URL((s === "admin" ? "admin" : "./") + location.search + (s && s !== "admin" ? "#" + s : ""), location.href).href;
  let hash, sti;
  const velg = () => {
    const s = side(), a = s === "admin";
    if (a ? location.hash : paAdmin()) history.replaceState(history.state, "", url(s));
    hash = location.hash; sti = location.pathname;
    // Appen har ingen adresselinje. Legges siden til fra admin, åpner den derfor i admin
    document.getElementById("app-manifest").href = a ? "admin.webmanifest" : "app.webmanifest";
    document.getElementById("app-navn").content = a ? "LAN admin" : "AFK LAN";
  };
  addEventListener("hashchange", velg);
  // Går man tilbake mellom / og /admin, sier ikke nettleseren fra om ny side selv
  addEventListener("popstate", () => { if (location.hash === hash || location.pathname !== sti) dispatchEvent(new Event("hashchange")); });
  velg();
  return { side, url };
})();
// Mobilvisning av tabeller: gir hver celle navnet på kolonnen sin
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})
