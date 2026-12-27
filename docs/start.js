// Kjøres før siden tegnes. Ligger i egen fil fordi Content-Security-Policy i index.html ikke tillater skript inni siden.
// Appen har ingen adresselinje. Legges siden til fra #admin, åpner den derfor i admin
(() => { const velg = () => { const a = location.hash === "#admin"; document.getElementById("app-manifest").href = a ? "admin.webmanifest" : "app.webmanifest"; document.getElementById("app-navn").content = a ? "LAN admin" : "AFK LAN"; }; addEventListener("hashchange", velg); velg(); })();
// Mobilvisning av tabeller: gir hver celle navnet på kolonnen sin
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})
