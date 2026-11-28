/* Reine Inventar-Logik (ohne DOM): Bestand, Aktionen, Code-Zuordnung, Code-Auflösung. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InvCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ACTIONS = {
    "ovp+":      { label: "+1 OVP",            d: { ovp: +1 } },
    "gebrauch+": { label: "+1 In Gebrauch",    d: { gebrauch: +1 } },
    "ovp-":      { label: "−1 OVP",            d: { ovp: -1 } },
    "gebrauch-": { label: "−1 In Gebrauch",    d: { gebrauch: -1 } },
    "umbuchen":  { label: "OVP → In Gebrauch", d: { ovp: -1, gebrauch: +1 } },
    "zurueck":   { label: "In Gebrauch → OVP", d: { gebrauch: -1, ovp: +1 } },
  };
  const VORWERK_PREFIX = "4053584";
  /** Eingabe säubern: Leerzeichen, Code-39-Sternchen weg */
  function normNr(s) { return String(s ?? "").replace(/\s+/g, "").replace(/^\*+|\*+$/g, ""); }
  /** Vergleichsschlüssel: ohne Leerzeichen/Sternchen, Großbuchstaben, führende Nullen weg */
  function key(s) { const k = normNr(s).toUpperCase().replace(/^0+(?=.)/, ""); return k; }
  /** Vorwerk-EAN-13: 4053584 + 5-stellige Mat.-Nr. (Stellen 8–12) + Prüfziffer */
  function matNr(code) { const c = normNr(code); return /^\d{13}$/.test(c) && c.startsWith(VORWERK_PREFIX) ? c.slice(7, 12) : null; }
  function eanValid(c) { if (!/^\d{13}$/.test(c)) return false; let s = 0; for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1); return (10 - s % 10) % 10 === +c[12]; }
  const codesOf = it => String(it.code ?? "").split(/[;,\s]+/).filter(Boolean);

  /** Gescannten/eingetippten Code einem Artikel zuordnen.
      catalog: {nr: {ean}}; items: Inventarzeilen (mit code). -> {nr, how} oder null */
  function resolve(raw, catalog, items) {
    const c = normNr(raw), k = key(c); if (!k) return null;
    const nrs = Object.keys(catalog).concat(items.map(i => i.nr)).filter(Boolean);
    const byKey = {}; for (const nr of nrs) byKey[key(nr)] = byKey[key(nr)] || nr;
    const m = matNr(c);
    if (m && byKey[key(m)]) return { nr: byKey[key(m)], how: "Mat.-Nr. " + m + " aus EAN" };
    for (const it of items) if (codesOf(it).some(x => key(x) === k)) return { nr: it.nr, how: "zugeordneter Code" };
    for (const nr of Object.keys(catalog)) {
      const e = catalog[nr] && catalog[nr].ean; if (e && String(e).split(/[;,\s]+/).some(x => key(x) === k)) return { nr, how: "EAN" };
    }
    if (byKey[k]) return { nr: byKey[k], how: "Artikelnummer" };
    return null;
  }

  /** Wendet Aktion an. Gibt {ok, items, msg}. Bestand wird nie negativ. action "code" ordnet extra als Code zu, action "lager" setzt extra als Lager. */
  function apply(items, nr, action, serial, extra) {
    nr = normNr(nr);
    if (!nr) return { ok: false, items, msg: "Ungültige Eingabe" };
    const next = items.map(x => ({ ...x }));
    let it = next.find(x => x.nr === nr);
    if (!it) { it = { nr, code: "", lager: "", gebrauch: 0, ovp: 0, geaendert: null }; next.push(it); }
    if (action === "lager") {
      const loc = extra == null ? "" : String(extra).trim();
      it.lager = loc; it.geaendert = serial;
      return { ok: true, items: next, msg: loc ? "Lager " + loc : "Lager geleert" };
    }
    if (action === "code") {
      const c = normNr(extra); if (!c) return { ok: false, items, msg: "Kein Code" };
      for (const o of next) if (o !== it && codesOf(o).some(x => key(x) === key(c))) o.code = codesOf(o).filter(x => key(x) !== key(c)).join(";");
      if (!codesOf(it).some(x => key(x) === key(c))) it.code = codesOf(it).concat([c]).join(";");
      it.geaendert = serial;
      return { ok: true, items: next, msg: "Code " + c + " zugeordnet" };
    }
    const a = ACTIONS[action]; if (!a) return { ok: false, items, msg: "Ungültige Aktion" };
    const g = (it.gebrauch || 0) + (a.d.gebrauch || 0), o = (it.ovp || 0) + (a.d.ovp || 0);
    if (g < 0 || o < 0) return { ok: false, items, msg: "Bestand wäre negativ (" + a.label + ")" };
    it.gebrauch = g; it.ovp = o; it.geaendert = serial;
    return { ok: true, items: next, msg: a.label };
  }
  /** Spielt gespeicherte Aktionen [{nr, action, t, code?}] auf einen Bestand ab. */
  function replay(items, ops) {
    let cur = items.map(x => ({ ...x })), skipped = [];
    for (const o of ops) { const r = apply(cur, o.nr, o.action, o.t, o.action === "lager" ? o.lager : o.code); if (r.ok) cur = r.items; else skipped.push({ ...o, msg: r.msg }); }
    return { items: cur, skipped };
  }
  const menge = it => (it.gebrauch || 0) + (it.ovp || 0);
  return { ACTIONS, apply, replay, resolve, normNr, key, matNr, eanValid, codesOf, menge, VORWERK_PREFIX };
});
