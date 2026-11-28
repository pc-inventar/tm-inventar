/* OneDrive-Dateizugriff über Microsoft Graph (persönliches Konto). Hinweis: die Excel-"workbook"-API wird für
   persönliche OneDrive-Konten NICHT unterstützt – daher Datei laden → Inventar-Blatt ändern → Datei hochladen. */
window.GraphFile = (function () {
  const cfg = () => window.PCINV_CONFIG, SCOPES = ["Files.ReadWrite"];
  let app = null, account = null;
  const enabled = () => !!cfg().clientId && !!window.msal;
  async function init() {
    if (!enabled()) return false;
    app = new msal.PublicClientApplication({ auth: { clientId: cfg().clientId, authority: cfg().authority, redirectUri: cfg().redirectUri },
                                             cache: { cacheLocation: "localStorage" } });
    await app.initialize();
    const r = await app.handleRedirectPromise().catch(() => null);
    account = (r && r.account) || app.getAllAccounts()[0] || null;
    return true;
  }
  const signedIn = () => !!account;
  const signIn = () => app.loginRedirect({ scopes: SCOPES });
  async function token() {
    try { return (await app.acquireTokenSilent({ scopes: SCOPES, account })).accessToken; }
    catch (e) { await app.acquireTokenRedirect({ scopes: SCOPES }); throw e; }
  }
  const enc = p => p.split("/").map(encodeURIComponent).join("/");
  async function meta() {
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${enc(cfg().path)}?select=id,eTag,lastModifiedDateTime,size`,
      { headers: { Authorization: "Bearer " + await token() } });
    if (!r.ok) throw new Error("OneDrive: Datei nicht gefunden/gelesen (" + r.status + ")");
    return r.json();
  }
  async function download() {
    const m = await meta();
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${m.id}/content`, { headers: { Authorization: "Bearer " + await token() } });
    if (!r.ok) throw new Error("Download fehlgeschlagen (" + r.status + ")");
    return { bytes: new Uint8Array(await r.arrayBuffer()), eTag: m.eTag, id: m.id };
  }
  async function upload(bytes, id, eTag) {
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/drive/items/${id}/content`, { method: "PUT",
      headers: { Authorization: "Bearer " + await token(), "If-Match": eTag,
                 "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, body: bytes });
    if (r.status === 412) { const e = new Error("conflict"); e.conflict = true; throw e; }
    if (r.status === 423) { const e = new Error("locked"); e.locked = true; throw e; }
    if (!r.ok) throw new Error("Upload fehlgeschlagen (" + r.status + ")");
    return r.json();
  }
  /** Lädt frisch, wendet transform(bytes) an, lädt hoch. Bei Konflikt (412) bis zu 3 Versuche mit frischer Datei. */
  async function saveWith(transform) {
    for (let i = 0; i < 3; i++) {
      const cur = await download();
      const out = await transform(cur.bytes);
      try { return await upload(out, cur.id, cur.eTag); } catch (e) { if (!e.conflict || i === 2) throw e; }
    }
  }
  return { enabled, init, signedIn, signIn, download, saveWith };
})();
