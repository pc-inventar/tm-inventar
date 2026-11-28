/* Liest/schreibt das Blatt "Inventar" in "TM catalog.xlsx" per ZIP-/XML-Eingriff (JSZip), ohne den Rest
   der Datei (Katalog, Fotos, Tabellen) anzufassen. Nur die Eingabespalten Artikelnummer, Code, In Gebrauch, OVP,
   zuletzt geändert, Lager werden geschrieben; Formelspalten werden aus der Vorlagenzeile (Zeile 4) kopiert und
   von Excel beim Öffnen neu berechnet (fullCalcOnLoad). Läuft im Browser und in Node (DOMParser übergeben). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.XlsxInventar = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SHEET = "Inventar", FIRST = 4, COLS = "ABCDEFGHIJKL";
  const COL = { nr: "A", code: "B", gebrauch: "G", ovp: "H", geaendert: "K", lager: "L" };
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

  function parse(DP, s) { return new DP().parseFromString(s, "application/xml"); }
  function ser(XS, doc) {
    let s = new XS().serializeToString(doc);
    if (!/^<\?xml/.test(s)) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s;
    return s;
  }
  const kids = (el, name) => Array.from(el.childNodes).filter(n => n.nodeType === 1 && (n.localName || n.nodeName) === name);
  const colOf = ref => ref.replace(/\d+/g, "");
  const rowOf = ref => parseInt(ref.replace(/\D+/g, ""), 10);
  function normTarget(base, t) { // -> Pfad im ZIP
    if (t.startsWith("/")) return t.slice(1);
    const parts = (base + t).split("/"); const out = [];
    for (const p of parts) { if (p === "..") out.pop(); else if (p !== ".") out.push(p); }
    return out.join("/");
  }

  async function locate(zip, DP, name = SHEET) {
    const wbXml = await zip.file("xl/workbook.xml").async("string");
    const wb = parse(DP, wbXml);
    const sheets = Array.from(wb.getElementsByTagName("sheet"));
    const sh = sheets.find(s => s.getAttribute("name") === name);
    if (!sh) throw new Error("Blatt '" + name + "' nicht gefunden");
    const rid = sh.getAttributeNS(REL, "id") || sh.getAttribute("r:id");
    const rels = parse(DP, await zip.file("xl/_rels/workbook.xml.rels").async("string"));
    const rel = Array.from(rels.getElementsByTagName("Relationship")).find(r => r.getAttribute("Id") === rid);
    const sheetPath = normTarget("xl/", rel.getAttribute("Target"));
    const relPath = sheetPath.replace(/([^/]+)$/, "_rels/$1.rels");
    let tablePath = null;
    if (zip.file(relPath)) {
      const sr = parse(DP, await zip.file(relPath).async("string"));
      const tr = Array.from(sr.getElementsByTagName("Relationship")).find(r => /\/table$/.test(r.getAttribute("Type")));
      if (tr) tablePath = normTarget(sheetPath.replace(/[^/]+$/, ""), tr.getAttribute("Target"));
    }
    return { sheetPath, tablePath, wbDoc: wb };
  }

  async function sharedStrings(zip, DP) {
    const f = zip.file("xl/sharedStrings.xml"); if (!f) return [];
    const d = parse(DP, await f.async("string"));
    return Array.from(d.getElementsByTagName("si")).map(si => Array.from(si.getElementsByTagName("t")).map(t => t.textContent).join(""));
  }
  function cellValue(c, ss) {
    const t = c.getAttribute("t");
    const v = kids(c, "v")[0];
    if (t === "inlineStr") { const is = kids(c, "is")[0]; return is ? Array.from(is.getElementsByTagName("t")).map(x => x.textContent).join("") : ""; }
    if (!v || v.textContent === "") return null;
    if (t === "s") return ss[parseInt(v.textContent, 10)];
    if (t === "str" || t === "e") return v.textContent;
    if (t === "b") return v.textContent === "1";
    return parseFloat(v.textContent);
  }

  /** -> [{nr, gebrauch, ovp, geaendert(Excel-Seriennummer)}] */
  async function read(JSZip, bytes, DP) {
    const zip = await JSZip.loadAsync(bytes);
    const { sheetPath } = await locate(zip, DP);
    const ss = await sharedStrings(zip, DP);
    const doc = parse(DP, await zip.file(sheetPath).async("string"));
    const out = [];
    for (const row of Array.from(doc.getElementsByTagName("row"))) {
      const r = parseInt(row.getAttribute("r"), 10); if (r < FIRST) continue;
      const g = {}; for (const c of kids(row, "c")) g[colOf(c.getAttribute("r"))] = cellValue(c, ss);
      const nr = g[COL.nr] == null ? "" : String(g[COL.nr]).trim();
      if (!nr && g[COL.gebrauch] == null && g[COL.ovp] == null) continue;
      out.push({ nr, code: g[COL.code] == null ? "" : String(g[COL.code]).trim(), gebrauch: g[COL.gebrauch] ?? 0, ovp: g[COL.ovp] ?? 0, geaendert: g[COL.geaendert] ?? null, lager: g[COL.lager] == null ? "" : String(g[COL.lager]).trim() });
    }
    return out;
  }

  function setNumber(c, v) {
    for (const k of kids(c, "v").concat(kids(c, "is"), kids(c, "f"))) c.removeChild(k);
    c.removeAttribute("t");
    if (v === null || v === undefined || v === "") return;
    const el = c.ownerDocument.createElementNS(c.namespaceURI, "v"); el.textContent = String(v); c.appendChild(el);
  }
  function setText(c, s) {
    for (const k of kids(c, "v").concat(kids(c, "is"), kids(c, "f"))) c.removeChild(k);
    if (!s) { c.removeAttribute("t"); return; }
    c.setAttribute("t", "inlineStr");
    const is = c.ownerDocument.createElementNS(c.namespaceURI, "is"), t = c.ownerDocument.createElementNS(c.namespaceURI, "t");
    t.textContent = s; is.appendChild(t); c.appendChild(is);
  }

  /** items: [{nr, gebrauch, ovp, geaendert}] -> neue xlsx-Bytes (Uint8Array) */
  async function write(JSZip, bytes, items, DP, XS, type = "uint8array") {
    const zip = await JSZip.loadAsync(bytes);
    const { sheetPath, tablePath } = await locate(zip, DP);
    const doc = parse(DP, await zip.file(sheetPath).async("string"));
    const sd = doc.getElementsByTagName("sheetData")[0];
    const rows = kids(sd, "row");
    const tmpl = rows.find(r => parseInt(r.getAttribute("r"), 10) === FIRST);
    if (!tmpl) throw new Error("Vorlagenzeile 4 fehlt");
    const tmplClone = tmpl.cloneNode(true);
    for (const r of rows) if (parseInt(r.getAttribute("r"), 10) >= FIRST) sd.removeChild(r);
    const list = items.length ? items : [{ nr: "", code: "", gebrauch: null, ovp: null, geaendert: null, lager: "" }];
    list.forEach((it, i) => {
      const r = FIRST + i, row = tmplClone.cloneNode(true);
      row.setAttribute("r", String(r));
      const have = {}; for (const c of kids(row, "c")) { const col = colOf(c.getAttribute("r")); c.setAttribute("r", col + r); have[col] = c; }
      for (const col of COLS) if (!have[col]) { // fehlende Zelle ergänzen (an richtiger Stelle)
        const c = doc.createElementNS(row.namespaceURI, "c"); c.setAttribute("r", col + r);
        const after = kids(row, "c").find(x => COLS.indexOf(colOf(x.getAttribute("r"))) > COLS.indexOf(col));
        row.insertBefore(c, after || null); have[col] = c;
      }
      for (const c of kids(row, "c")) { // Formelzellen: Cache entfernen
        if (kids(c, "f").length) for (const v of kids(c, "v")) c.removeChild(v);
      }
      setText(have[COL.nr], it.nr);
      setText(have[COL.code], it.code || "");
      setNumber(have[COL.gebrauch], it.gebrauch);
      setNumber(have[COL.ovp], it.ovp);
      setNumber(have[COL.geaendert], it.geaendert);
      setText(have[COL.lager], it.lager || "");
      sd.appendChild(row);
    });
    const last = FIRST + list.length - 1, lastCol = COLS[COLS.length - 1];
    const dim = doc.getElementsByTagName("dimension")[0];
    if (dim) dim.setAttribute("ref", (dim.getAttribute("ref") || "A1").replace(/:[A-Z]+\d+$/, ":" + lastCol + last));
    // Überschrift "Lager" in Zeile 3 nachziehen, falls die geladene Datei die Spalte noch nicht hatte
    const hdr = kids(sd, "row").find(r => parseInt(r.getAttribute("r"), 10) === FIRST - 1);
    if (hdr) {
      const cells = {}; for (const c of kids(hdr, "c")) cells[colOf(c.getAttribute("r"))] = c;
      if (!cells[COL.lager]) {
        const c = doc.createElementNS(hdr.namespaceURI, "c"); c.setAttribute("r", COL.lager + (FIRST - 1));
        hdr.appendChild(c); cells[COL.lager] = c;
      }
      if (!cellValue(cells[COL.lager], [])) setText(cells[COL.lager], "Lager");
    }
    // Summenzeile (Zeile 2): Cache entfernen
    for (const row of kids(sd, "row")) if (parseInt(row.getAttribute("r"), 10) < FIRST)
      for (const c of kids(row, "c")) if (kids(c, "f").length) for (const v of kids(c, "v")) c.removeChild(v);
    zip.file(sheetPath, ser(XS, doc));
    if (tablePath) {
      const td = parse(DP, await zip.file(tablePath).async("string"));
      const t = td.documentElement;
      const fix = ref => ref.replace(/(\d+)$/, String(last));
      const grow = ref => (ref || "").replace(/:[A-Z]+\d+$/, ":" + lastCol + last);
      t.setAttribute("ref", grow(t.getAttribute("ref")));
      const af = t.getElementsByTagName("autoFilter")[0]; if (af) af.setAttribute("ref", grow(af.getAttribute("ref")));
      const tcs = t.getElementsByTagName("tableColumns")[0];
      if (tcs) {
        const cols = kids(tcs, "tableColumn");
        if (!cols.some(c => c.getAttribute("name") === "Lager")) {
          const tc = tcs.ownerDocument.createElementNS(tcs.namespaceURI, "tableColumn");
          const ids = cols.map(c => parseInt(c.getAttribute("id"), 10) || 0);
          tc.setAttribute("id", String(Math.max(0, ...ids) + 1));
          tc.setAttribute("name", "Lager");
          tcs.appendChild(tc);
          tcs.setAttribute("count", String(cols.length + 1));
        }
      }
      zip.file(tablePath, ser(XS, td));
    }
    const wbPath = "xl/workbook.xml";
    const wb = parse(DP, await zip.file(wbPath).async("string"));
    let cp = wb.getElementsByTagName("calcPr")[0];
    if (!cp) { cp = wb.createElementNS(wb.documentElement.namespaceURI, "calcPr"); wb.documentElement.appendChild(cp); }
    cp.setAttribute("fullCalcOnLoad", "1");
    zip.file(wbPath, ser(XS, wb));
    return zip.generateAsync({ type, compression: "DEFLATE", compressionOptions: { level: 6 } });
  }

  /** Blatt "Katalog" lesen (Zeile 1 = Überschriften) -> {nr: {name, price, img, ean}} – damit auch private Zeilen und EANs aus der Datei wirken */
  async function readKatalog(JSZip, bytes, DP) {
    const zip = await JSZip.loadAsync(bytes);
    let loc; try { loc = await locate(zip, DP, "Katalog"); } catch (e) { return {}; }
    const ss = await sharedStrings(zip, DP);
    const doc = parse(DP, await zip.file(loc.sheetPath).async("string"));
    let hdr = null; const out = {};
    for (const row of Array.from(doc.getElementsByTagName("row"))) {
      const g = {}; for (const c of kids(row, "c")) g[colOf(c.getAttribute("r"))] = cellValue(c, ss);
      if (!hdr) { hdr = {}; for (const [col, v] of Object.entries(g)) if (v != null) hdr[String(v)] = col; continue; }
      const v = h => hdr[h] ? g[hdr[h]] : null;
      const nr = v("Artikelnummer"); if (nr == null || String(nr).trim() === "") continue;
      out[String(nr).trim()] = { name: v("Name (offiziell)") || "", price: Number(v("Aktueller Preis (EUR)")) || 0, img: v("Bild-URL") || "", ean: v("EAN") == null ? "" : String(v("EAN")) };
    }
    return out;
  }
  /** Blatt "Lager" (Code, Beschreibung) – nur aus der geladenen Datei, nicht aus catalog.json */
  async function readLager(JSZip, bytes, DP) {
    const zip = await JSZip.loadAsync(bytes);
    let loc; try { loc = await locate(zip, DP, "Lager"); } catch (e) { return []; }
    const ss = await sharedStrings(zip, DP);
    const doc = parse(DP, await zip.file(loc.sheetPath).async("string"));
    let hdr = null; const out = [];
    for (const row of Array.from(doc.getElementsByTagName("row"))) {
      const g = {}; for (const c of kids(row, "c")) g[colOf(c.getAttribute("r"))] = cellValue(c, ss);
      if (!hdr) { hdr = {}; for (const [col, v] of Object.entries(g)) if (v != null) hdr[String(v)] = col; continue; }
      const code = hdr["Code"] ? g[hdr["Code"]] : null;
      if (code == null || String(code).trim() === "") continue;
      const besch = hdr["Beschreibung"] ? g[hdr["Beschreibung"]] : null;
      out.push({ code: String(code).trim(), beschreibung: besch == null ? "" : String(besch) });
    }
    return out;
  }
  const toSerial = d => 25569 + (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000;
  return { read, write, readKatalog, readLager, toSerial, SHEET, FIRST };
});
