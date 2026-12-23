(function () {
  const $ = id => document.getElementById(id);
  const eur = n => (n == null || n === "") ? "–" : Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let items = [];

  function card(it) {
    return `<article class="card gone">
      ${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy" width="240" height="240">` : `<div style="aspect-ratio:1;background:#f0f0f0;border-radius:10px"></div>`}
      <div class="name">${esc(it.name)}</div>
      <div class="meta">${esc(it.nr)}${it.kat ? " · " + esc(it.kat) : ""}</div>
      <div class="badges"><span class="badge gone">${it.ended ? "Angebot beendet seit" : "nicht mehr im Shop seit"} ${esc(it.since)}</span></div>
      <div class="price">${esc(eur(it.cur))}</div>
      <div class="meta">${it.ended ? "zuletzt bekannter Angebotspreis" : "zuletzt bekannter Shop-Preis"}</div>
    </article>`;
  }

  function render() {
    const q = $("q").value.trim().toLowerCase();
    const list = items.filter(it => !q || (it.name + " " + it.nr + " " + it.kat).toLowerCase().includes(q));
    $("count").textContent = list.length === items.length ? `${list.length} Artikel im Archiv` : `${list.length} von ${items.length} Artikeln`;
    $("main").className = "karten";
    $("main").innerHTML = list.map(card).join("");
    $("empty").hidden = list.length > 0;
    $("empty").textContent = items.length ? "Keine Artikel gefunden." : "Das Archiv ist leer.";
  }
  $("q").addEventListener("input", render);

  fetch("../catalog.json")
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(raw => {
      for (const [nr, v] of Object.entries(raw)) {
        if (nr.startsWith("_")) { if (nr === "_stand" && v) { const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); $("stand").textContent = "Stand " + (m ? `${m[3]}.${m[2]}.${m[1]}` : v) + " · Artikel, die nicht mehr im Shop sind"; } continue; }
        if (!Array.isArray(v) || v.length < 14) continue;
        items.push({ nr, name: v[0] || "", cur: v[1], img: v[3] || "", kat: v[5] || "", since: v[13], ended: /Angebot beendet/i.test(v[9] || "") });
      }
      const p = it => { const x = it.cur == null || it.cur === "" ? NaN : Number(it.cur); return isNaN(x) || x <= 0 ? null : x; };
      // Standard (seit 08.12.2026): Preis absteigend; Artikel ohne Preis ans Ende.
      items.sort((a, b) => { const pa = p(a), pb = p(b);
        if (pa == null || pb == null) return pa == null && pb == null ? a.name.localeCompare(b.name, "de") : (pa == null ? 1 : -1);
        return (pb - pa) || a.name.localeCompare(b.name, "de"); });
      render();
    })
    .catch(() => { $("empty").hidden = false; $("empty").textContent = "Archivdaten konnten nicht geladen werden."; });
})();
