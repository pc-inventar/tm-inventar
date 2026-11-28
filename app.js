(function () {
  const $ = id => document.getElementById(id);
  const C = InvCore, X = XlsxInventar, LS = "tminv";
  const store = JSON.parse(localStorage.getItem(LS) || "null") || { base: [], ops: [], mode: "ovp+", kat: {} };
  store.kat = store.kat || {}; store.lagerDef = store.lagerDef || "";
  let pub = {}, catalog = {}, fileBytes = null, view = [], lastScan = { code: "", t: 0 }, pending = null, places = [];
  const persist = () => localStorage.setItem(LS, JSON.stringify(store));
  const fmt = n => (n || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  /* Katalog = öffentliche catalog.json + Blatt "Katalog" der geladenen Datei (private Zeilen, EAN; bleibt nur auf dem Gerät) */
  function mergeCatalog() {
    catalog = {};
    for (const [nr, c] of Object.entries(pub)) if (!nr.startsWith("_")) catalog[nr] = { name: c[0], price: c[1] || 0, img: c[3] || "", ean: c[11] || "", cat: c[5] || "" };
    for (const [nr, k] of Object.entries(store.kat)) catalog[nr] = { ...(catalog[nr] || {}), ...Object.fromEntries(Object.entries(k).filter(([, v]) => v !== "" && v != null)) };
  }
  const info = nr => catalog[nr] ? { name: catalog[nr].name || nr, price: catalog[nr].price || 0, img: catalog[nr].img || "" } : { name: "nicht im Katalog", price: 0, img: "" };

  function toast(msg, err) { const t = $("toast"); t.textContent = msg; t.className = err ? "err" : ""; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3000); }
  function beep(ok = true) {
    try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.frequency.value = ok ? 880 : 220; o.connect(a.destination); o.start(); o.stop(a.currentTime + .12); } catch (e) {}
    if (navigator.vibrate) navigator.vibrate(ok ? 40 : [60, 40, 60]);
  }

  function recompute() { view = C.replay(store.base, store.ops).items; }
  function render() {
    recompute(); persist();
    $("status").textContent = (store.ops.length ? store.ops.length + " ungespeicherte Änderung(en)" : "alles gespeichert") + (GraphFile.signedIn() ? " · OneDrive ✓" : "");
    syncLagerBar();
    $("modes").innerHTML = "";
    for (const [k, a] of Object.entries(C.ACTIONS)) {
      const b = document.createElement("button"); b.textContent = a.label; b.className = k === store.mode ? "on" : "";
      b.onclick = () => { store.mode = k; render(); }; $("modes").appendChild(b);
    }
    const q = $("q").value.trim().toLowerCase();
    const rows = view.filter(it => !q || it.nr.toLowerCase().includes(q) || info(it.nr).name.toLowerCase().includes(q) || (it.code || "").toLowerCase().includes(q) || (it.lager || "").toLowerCase().includes(q))
                     .sort((a, b) => (C.menge(b) > 0) - (C.menge(a) > 0) || info(a.nr).name.localeCompare(info(b.nr).name, "de"));
    let qty = 0, val = 0, n = 0; for (const it of view) { qty += C.menge(it); val += C.menge(it) * info(it.nr).price; if (C.menge(it)) n++; }
    $("sum").textContent = `Gesamtmenge ${qty} · Gesamtwert ${fmt(val)} · ${n} von ${view.length} Artikeln vorhanden`;
    const list = $("list"); list.innerHTML = "";
    for (const it of rows) {
      const i = info(it.nr), d = document.createElement("div"); d.className = "row";
      d.innerHTML = `<img src="${esc(i.img)}" alt="" loading="lazy"><div class="t"><b>${esc(i.name)}</b>${esc(it.nr)}${it.code ? " · Code " + esc(it.code) : ""}${it.lager ? " · " + esc(it.lager) : ""} · ${fmt(i.price)} · Menge ${C.menge(it)}</div>` +
        (places.length ? `<select class="lager" data-nr="${esc(it.nr)}" aria-label="Lager">${optionsHtml(it.lager || "", "–")}</select>` : "") +
        stepper("In Gebrauch", it.gebrauch, "gebrauch") + stepper("OVP", it.ovp, "ovp");
      d.querySelectorAll("button").forEach(b => b.onclick = () => act(it.nr, b.dataset.a));
      const ls = d.querySelector("select.lager"); if (ls) ls.onchange = () => setLager(it.nr, ls.value);
      list.appendChild(d);
    }
  }
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const stepper = (lbl, v, f) => `<div class="step">${lbl}<div><button data-a="${f}-">−</button>${v || 0}<button data-a="${f}+">+</button></div></div>`;

  function optionsHtml(selected, emptyLabel) {
    return `<option value="">${esc(emptyLabel)}</option>` + places.map(p =>
      `<option value="${esc(p.code)}"${p.code === selected ? " selected" : ""}>${esc(p.beschreibung ? p.code + " – " + p.beschreibung : p.code)}</option>`
    ).join("");
  }
  function syncLagerBar() {
    $("lagerbar").hidden = places.length === 0;
    if (places.length) $("lagerDef").innerHTML = optionsHtml(store.lagerDef || "", "nicht ändern");
  }
  function setLager(nr, loc) {
    const cur = (view.find(x => x.nr === nr) || {}).lager || "";
    if (cur === (loc || "")) return;
    const t = X.toSerial(new Date());
    const r = C.apply(view, nr, "lager", t, loc);
    if (!r.ok) return toast(r.msg, true);
    store.ops.push({ nr, action: "lager", lager: loc || "", t });
    render(); showResult(nr, r.msg);
  }
  function act(nr, action, how) {
    const t = X.toSerial(new Date());
    const r = C.apply(view, nr, action, t);
    if (!r.ok) { toast(`${nr}: ${r.msg}`, true); beep(false); return false; }
    store.ops.push({ nr, action, t });
    if (how && store.lagerDef && ((view.find(x => x.nr === nr) || {}).lager || "") !== store.lagerDef) {
      const lr = C.apply(r.items, nr, "lager", t, store.lagerDef);
      if (lr.ok) store.ops.push({ nr, action: "lager", lager: store.lagerDef, t });
    }
    render(); showResult(nr, C.ACTIONS[action].label + (how ? " · erkannt über " + how : "")); beep(true);
    return true;
  }
  /** Code (Scan oder Eingabe) -> Artikel; unbekannt -> Zuordnen-Dialog */
  function handleCode(raw, fmtName) {
    const code = C.normNr(raw); if (!code) return false;
    const r = C.resolve(code, catalog, view);
    if (r) return act(r.nr, store.mode, r.how);
    openAssign(code, fmtName); beep(false); return true;
  }
  function showResult(nr, label) {
    const i = info(nr), it = view.find(x => x.nr === nr) || { gebrauch: 0, ovp: 0, lager: "" };
    $("result").hidden = false; $("rimg").src = i.img || "";
    $("rname").textContent = i.name; $("rsub").textContent = `${nr} · ${fmt(i.price)} · ${label}`;
    $("rcnt").textContent = `In Gebrauch ${it.gebrauch || 0} · OVP ${it.ovp || 0} · Menge ${C.menge(it)}` + (it.lager ? ` · Lager ${it.lager}` : "");
    $("rlagerwrap").hidden = places.length === 0;
    if (places.length) {
      $("rlager").innerHTML = optionsHtml(it.lager || "", "–");
      $("rlager").onchange = () => setLager(nr, $("rlager").value);
    }
  }
  // ---------- Code manuell zuordnen ----------
  function openAssign(code, fmtName) {
    pending = code; stopCam();
    const m = C.matNr(code);
    $("acode").textContent = code + (fmtName ? " (" + fmtName + ")" : "");
    $("ahint").textContent = m ? `Vorwerk-EAN mit Mat.-Nr. ${m} – diese Nummer steht nicht im Katalog. Bitte den Artikel wählen; der Code wird in der Spalte „Code“ gespeichert.`
                               : "Dieser Code ist noch keinem Artikel zugeordnet. Artikel wählen – der Code wird in der Spalte „Code“ gespeichert und beim nächsten Scan erkannt.";
    $("aq").value = ""; renderAssign(); $("assign").hidden = false; $("aq").focus();
  }
  function renderAssign() {
    const q = $("aq").value.trim().toLowerCase(), box = $("alist"); box.innerHTML = "";
    const nrs = Array.from(new Set(Object.keys(catalog).concat(view.map(i => i.nr))));
    const hits = nrs.filter(nr => !q || nr.toLowerCase().includes(q) || info(nr).name.toLowerCase().includes(q))
                    .sort((a, b) => info(a).name.localeCompare(info(b).name, "de")).slice(0, 60);
    for (const nr of hits) {
      const i = info(nr), b = document.createElement("button"); b.className = "pick";
      b.innerHTML = `<img src="${esc(i.img)}" alt="" loading="lazy"><span><b>${esc(i.name)}</b><br>${esc(nr)} · ${fmt(i.price)}</span>`;
      b.onclick = () => assign(nr); box.appendChild(b);
    }
  }
  function assign(nr) {
    const code = pending; $("assign").hidden = true; pending = null;
    const r = C.apply(view, nr, "code", X.toSerial(new Date()), code);
    if (!r.ok) return toast(r.msg, true);
    store.ops.push({ nr, action: "code", code, t: X.toSerial(new Date()) });
    recompute(); act(nr, store.mode, "neu zugeordneten Code " + code);
  }
  $("aq").oninput = renderAssign;
  $("acancel").onclick = () => { $("assign").hidden = true; pending = null; };

  $("btnUndo").onclick = () => {
    const o = store.ops.pop(); if (!o) return;
    const close = (a, b) => a && b && a.nr === b.nr && Math.abs((a.t || 0) - (b.t || 0)) < 2 / 86400;
    let prev = store.ops[store.ops.length - 1];
    if (o.action === "lager" && close(o, prev) && prev.action !== "lager") { store.ops.pop(); prev = store.ops[store.ops.length - 1]; }
    if (o.action !== "code" && prev && prev.action === "code" && close(o, prev)) store.ops.pop();
    const label = o.action === "code" ? "Code-Zuordnung" : o.action === "lager" ? "Lager" : (C.ACTIONS[o.action] || {}).label;
    render(); $("result").hidden = true; toast("Rückgängig: " + o.nr + " " + (label || o.action));
  };
  $("lagerDef").onchange = () => { store.lagerDef = $("lagerDef").value; persist(); };
  $("btnNr").onclick = () => { if (handleCode($("nr").value, "Eingabe")) $("nr").value = ""; };
  $("nr").addEventListener("keydown", e => { if (e.key === "Enter") $("btnNr").click(); });
  $("q").oninput = render;

  // ---------- Dateien ----------
  async function loadBytes(bytes) {
    store.base = await X.read(JSZip, bytes, DOMParser);
    store.kat = await X.readKatalog(JSZip, bytes, DOMParser); mergeCatalog();
    places = await X.readLager(JSZip, bytes, DOMParser);
  }
  $("btnLoad").onclick = () => $("file").click();
  $("file").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { fileBytes = new Uint8Array(await f.arrayBuffer()); await loadBytes(fileBytes); render(); toast(`Geladen: ${store.base.length} Artikel im Inventar`); }
    catch (err) { toast("Datei nicht lesbar: " + err.message, true); }
    e.target.value = "";
  };
  $("btnGraph").onclick = async () => {
    try {
      if (!GraphFile.signedIn()) return GraphFile.signIn();
      const cur = await GraphFile.download(); await loadBytes(cur.bytes); render(); toast(`OneDrive geladen: ${store.base.length} Artikel`);
    } catch (err) { toast(err.message, true); }
  };
  async function transform(bytes) {
    const items = await X.read(JSZip, bytes, DOMParser), r = C.replay(items, store.ops);
    store.skipped = r.skipped; store._next = r.items;
    return X.write(JSZip, bytes, r.items, DOMParser, XMLSerializer);
  }
  const NAME = "TM catalog.xlsx";
  $("btnSave").onclick = async () => {
    if (!store.ops.length) return toast("Nichts zu speichern");
    try {
      if (GraphFile.signedIn()) {
        await GraphFile.saveWith(transform);
      } else {
        if (!fileBytes) return toast("Erst „xlsx laden“ (Datei aus OneDrive wählen)", true);
        const out = await transform(fileBytes);
        const file = new File([out], NAME, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: NAME });
        else { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = NAME; a.click(); }
        fileBytes = out;
      }
      store.base = store._next; store.ops = []; render();
      toast(GraphFile.signedIn() ? "In OneDrive gespeichert ✓" : "Datei erzeugt – in OneDrive ersetzen (bestehende Datei überschreiben)");
    } catch (err) {
      if (err.name === "AbortError") return toast("Abgebrochen – Änderungen bleiben gespeichert");
      toast(err.locked ? "Datei ist gerade in Excel geöffnet/gesperrt – später erneut speichern" : "Speichern fehlgeschlagen: " + err.message, true);
    }
  };

  // ---------- Kamera / Scan: EAN-13 zuerst, dann EAN-8, UPC-A, Code 128, Code 39, QR, DataMatrix ----------
  const ZX_FORMATS = ["EAN13", "EAN8", "UPCA", "Code128", "Code39", "QRCode", "DataMatrix"];
  const BD_FORMATS = ["ean_13", "ean_8", "upc_a", "code_128", "code_39", "qr_code", "data_matrix"];
  const rank = f => { const i = ZX_FORMATS.indexOf(f); const j = BD_FORMATS.indexOf(f); return i >= 0 ? i : j >= 0 ? j : 99; };
  let stream = null, timer = null, detector = null, zxReady = false;
  async function startCam() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
    } catch (e) { return toast("Kamera nicht verfügbar (HTTPS/Berechtigung?): " + e.message, true); }
    const v = $("video"); v.srcObject = stream; await v.play();
    $("cam").classList.add("live"); $("btnCam").textContent = "⏹ Scannen beenden";
    if (!detector && "BarcodeDetector" in window) {
      try { const sup = await BarcodeDetector.getSupportedFormats(); const f = BD_FORMATS.filter(x => sup.includes(x)); if (f.includes("ean_13")) detector = new BarcodeDetector({ formats: f }); } catch (e) { detector = null; }
    }
    if (!detector && !zxReady) {
      ZXingWASM.setZXingModuleOverrides({ locateFile: (p, pre) => p.endsWith(".wasm") ? "vendor/zxing_reader.wasm" : pre + p }); zxReady = true;
    }
    loop();
  }
  function stopCam() { clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $("cam").classList.remove("live"); $("btnCam").textContent = "📷 Scannen starten"; }
  $("btnCam").onclick = () => stream ? stopCam() : startCam();
  async function decodeFrame() {
    const v = $("video"); if (!v.videoWidth) return null;
    if (detector) {
      const r = (await detector.detect(v)).sort((a, b) => rank(a.format) - rank(b.format));
      return r[0] ? { text: r[0].rawValue, format: r[0].format } : null;
    }
    const w = Math.min(1280, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
    const cv = decodeFrame.cv || (decodeFrame.cv = document.createElement("canvas")); cv.width = w; cv.height = h;
    const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(v, 0, 0, w, h);
    const r = (await ZXingWASM.readBarcodes(cx.getImageData(0, 0, w, h), { formats: ZX_FORMATS, tryHarder: true, tryRotate: true, maxNumberOfSymbols: 4 }))
      .filter(x => x.isValid !== false).sort((a, b) => rank(a.format.replace(/[-\s]/g, "")) - rank(b.format.replace(/[-\s]/g, "")));
    return r[0] ? { text: r[0].text, format: r[0].format } : null;
  }
  async function loop() {
    if (!stream) return;
    try {
      const hit = await decodeFrame();
      if (hit) {
        const code = C.normNr(hit.text), now = Date.now();
        if (code && !(code === lastScan.code && now - lastScan.t < 2500)) { lastScan = { code, t: now }; handleCode(code, hit.format); }
        else if (code === lastScan.code) lastScan.t = now;   // gleicher Code bleibt im Bild -> nicht erneut buchen
      }
    } catch (e) { console.warn(e); }
    timer = setTimeout(loop, 120);
  }
  window.__tminv = { act, handleCode, setLager, store, get view() { return view; }, get catalog() { return catalog; }, get places() { return places; }, decodeFrame };   // für Tests

  // ---------- Start ----------
  (async function () {
    try { pub = await (await fetch("catalog.json")).json(); } catch (e) { toast("Katalog nicht geladen", true); }
    mergeCatalog();
    if (await GraphFile.init()) $("btnGraph").hidden = false;
    render();
    if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  })();
})();
