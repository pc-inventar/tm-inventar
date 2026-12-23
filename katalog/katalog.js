(function () {
  const $ = id => document.getElementById(id);
  const eur = n => (n == null || n === "") ? "–" : Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sale = it => it.reg != null && it.cur != null && it.reg > it.cur + 0.001;
  // Aktuelles Angebots-Paket (kein Shop-Artikel, z. B. Thermomix® TM7 X-Mas-Paket): Verfügbarkeit "Angebot (nicht im Online-Shop)".
  // Zählt im Filter "Nur im Angebot" mit; beendete Pakete ("Angebot beendet") stehen im Archiv und erscheinen hier nicht.
  const offerPkg = it => /^Angebot \(nicht im Online-Shop\)$/i.test(String(it.av || "").trim());

  function parse(raw) {
    const items = [];
    let stand = "";
    // Beschreibungen/Tipps/Linktexte (seit 23.12.2026) stehen unter dem Schlüssel "_info" {Artikelnummer: {...}},
    // nicht als weiteres Array-Element (mehr als 13 Elemente = Archiv).
    const info = (raw && raw._info && typeof raw._info === "object") ? raw._info : {};
    for (const [nr, v] of Object.entries(raw)) {
      if (nr.startsWith("_")) { if (nr === "_stand") stand = v; continue; }
      if (!Array.isArray(v) || v.length < 4) continue;
      if (v.length > 13 || /nicht mehr im Shop|Angebot beendet/i.test(v[9] || "")) continue;   // Archiv: siehe archiv.html
      items.push({
        nr, name: v[0] || "", cur: v[1], typ: v[12] || "", img: v[3] || "",
        nick: v[4] || "", kat: v[5] || "", reg: v.length > 6 ? v[6] : null,
        low: v.length > 7 ? v[7] : null, bis: v[8] || "", av: v[9] || "", url: v[10] || "",
        info: (info[nr] && typeof info[nr] === "object") ? info[nr] : null
      });
    }
    return { items, stand };
  }

  function fmtStand(s) {
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : s;
  }

  const state = { view: "karten", sort: "preis", dir: -1, q: "", kat: "", typ: "", angebot: false, items: [] };

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = state.items.filter(it => {
      if (state.kat && it.kat !== state.kat) return false;
      if (state.typ && !it.typ.split(/,\s*/).includes(state.typ)) return false;
      if (state.angebot && !(sale(it) || offerPkg(it))) return false;
      if (q) {
        const hay = (it.name + " " + it.nr + " " + it.nick + " " + it.kat + (it.info ? " " + (it.info.desc || "") + " " + (it.info.tip || "") : "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // Preis: aktueller Verkaufspreis (Angebotspreis, wenn der Shop einen anbietet); ohne Preis immer ans Ende.
    function priceCmp(a, b) {
      const pa = a.cur == null || a.cur === "" ? null : Number(a.cur), pb = b.cur == null || b.cur === "" ? null : Number(b.cur);
      const na = pa == null || isNaN(pa) || pa <= 0, nb = pb == null || isNaN(pb) || pb <= 0;
      if (na || nb) return na && nb ? 0 : (na ? -state.dir : state.dir);
      return pa - pb;
    }
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }),
      nr: (a, b) => String(a.nr).localeCompare(String(b.nr), "de", { numeric: true, sensitivity: "base" }),
      preis: priceCmp
    }[state.sort];
    list.sort((a, b) => state.dir * cmp(a, b) || a.nr.localeCompare(b.nr, "de", { numeric: true }));
    return list;
  }

  function priceHtml(it) {
    if (it.info && it.info.price) return esc(it.info.price);   // z. B. „kostenlos“
    if (it.info && it.info.unit && it.cur != null && it.cur !== "") return `${esc(eur(it.cur))} <span class="unit">${esc(it.info.unit)}</span>`;
    if (sale(it)) return `<span class="sale">${esc(eur(it.cur))}</span><s>${esc(eur(it.reg))}</s>`;
    return esc(eur(it.cur));
  }
  function offerHtml(it) {
    if (it.low == null || it.low === "") return it.bis ? `<div class="offer">Angebot gültig bis ${esc(it.bis)}</div>` : "";
    const bis = it.bis ? ` · gültig bis ${esc(it.bis)}` : "";
    return `<div class="offer">Niedrigster bekannter Angebotspreis ${esc(eur(it.low))}${bis}</div>`;
  }
  function badges(it) {
    const out = [];
    if (it.typ) out.push(`<span class="badge">für ${esc(it.typ)}</span>`);
    if (sale(it)) out.push(`<span class="badge sale">im Angebot</span>`);
    if (/ausverkauft|nicht verfügbar/i.test(it.av)) out.push(`<span class="badge out">${esc(it.av)}</span>`);
    else if (it.av) out.push(`<span class="badge">${esc(it.av)}</span>`);
    return `<div class="badges">${out.join("")}</div>`;
  }
  function nickHtml(it) { return it.nick ? ` <span class="nick">${esc(it.nick)}</span>` : ""; }
  // Angebots-Pakete (kein Shop-Artikel) verlinken auf die öffentliche Angebotsseite.
  const linkText = it => (it.info && it.info.link) ? it.info.link : (/\/c\/home\//.test(it.url) ? "Zum Angebot" : "Zum Shop");
  function descHtml(it) {
    if (!it.info) return "";
    return (it.info.desc ? `<div class="desc">${esc(it.info.desc)}</div>` : "") +
           (it.info.tip ? `<div class="tip">${esc(it.info.tip)}</div>` : "");
  }
  function shop(it) { return it.url ? `<a class="shop" href="${esc(it.url)}" target="_blank" rel="noopener">${linkText(it)}</a>` : ""; }

  function card(it) {
    return `<article class="card">
      ${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy" width="240" height="240">` : `<div style="aspect-ratio:1;background:#f0f0f0;border-radius:10px"></div>`}
      <div class="name">${esc(it.name)}${nickHtml(it)}</div>
      <div class="meta">${esc(it.nr)}${it.kat ? " · " + esc(it.kat) : ""}</div>
      ${badges(it)}
      <div class="price">${priceHtml(it)}</div>
      ${offerHtml(it)}
      ${descHtml(it)}
      ${shop(it)}
    </article>`;
  }
  function row(it) {
    const inner = `${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy" width="64" height="64">` : `<div></div>`}
      <div><div class="name">${esc(it.name)}${nickHtml(it)}</div>
      <div class="meta">${esc(it.nr)}${it.kat ? " · " + esc(it.kat) : ""}${sale(it) ? " · im Angebot" : ""}${/ausverkauft|nicht verfügbar/i.test(it.av) ? " · " + esc(it.av) : ""}</div>
      ${descHtml(it)}</div>
      <div class="price">${priceHtml(it)}</div>`;
    // Zeilen mit Beschreibung: kein umschließender Link, damit der Text markierbar bleibt; eigener Link darunter.
    if (it.info) {
      const link = it.url ? `<a class="shop" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(linkText(it))}</a>` : "";
      const cut = inner.lastIndexOf('<div class="price">');
      const mid = inner.slice(0, cut);   // Bild + mittlere Spalte (endet mit "</div>")
      return `<div class="row has-desc">${mid.slice(0, mid.lastIndexOf("</div>"))}${link}</div>${inner.slice(cut)}</div>`;
    }
    return it.url
      ? `<a class="row" href="${esc(it.url)}" target="_blank" rel="noopener">${inner}</a>`
      : `<div class="row">${inner}</div>`;
  }

  function render() {
    const list = filtered();
    $("count").textContent = list.length === state.items.length
      ? `${list.length} Artikel`
      : `${list.length} von ${state.items.length} Artikeln`;
    for (const o of $("sort").options || []) o.textContent = o.value === "preis" ? (state.dir > 0 ? "Preis aufsteigend" : "Preis absteigend") : (o.value === "name" ? "Name" : o.value === "nr" ? "Artikelnummer" : o.textContent);
    $("sort").value = state.sort;
    $("dir").textContent = state.sort === "preis" ? (state.dir > 0 ? "niedrig–hoch" : "hoch–niedrig") : (state.dir > 0 ? "A–Z" : "Z–A");
    $("vKarten").className = state.view === "karten" ? "on" : "";
    $("vListe").className = state.view === "liste" ? "on" : "";
    const main = $("main");
    main.className = state.view;
    main.innerHTML = list.map(state.view === "karten" ? card : row).join("");
    $("empty").hidden = list.length > 0;
  }

  $("q").addEventListener("input", () => { state.q = $("q").value; render(); });
  $("kat").addEventListener("change", () => { state.kat = $("kat").value; render(); });
  $("typ").addEventListener("change", () => { state.typ = $("typ").value; render(); });
  $("angebot").addEventListener("change", () => { state.angebot = $("angebot").checked; render(); });
  // Sortierfeld wechseln: übliche Richtung (Preis: absteigend, Name/Artikelnummer: A–Z); der Knopf daneben kehrt um.
  $("sort").addEventListener("change", () => { state.sort = $("sort").value; state.dir = state.sort === "preis" ? -1 : 1; render(); });
  $("dir").addEventListener("click", () => { state.dir *= -1; render(); });
  $("vKarten").addEventListener("click", () => { state.view = "karten"; render(); });
  $("vListe").addEventListener("click", () => { state.view = "liste"; render(); });

  fetch("../catalog.json")
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(raw => {
      const { items, stand } = parse(raw);
      state.items = items;
      if (stand) $("stand").textContent = "Stand " + fmtStand(stand) + " · öffentlicher Produktkatalog";
      const kats = [...new Set(items.map(i => i.kat).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
      for (const k of kats) {
        const o = document.createElement("option"); o.value = k; o.textContent = k; $("kat").appendChild(o);
      }
      render();
    })
    .catch(() => { $("empty").hidden = false; $("empty").textContent = "Katalogdaten konnten nicht geladen werden."; });
})();
