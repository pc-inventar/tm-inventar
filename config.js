// Datei-Modus ist Standard (leere clientId). Der optionale OneDrive-Direktzugriff bleibt aus, bis eine Client-ID gesetzt wird.
window.PCINV_CONFIG = {
  clientId: "",
  authority: "https://login.microsoftonline.com/consumers",
  redirectUri: location.origin + location.pathname,
  path: ""
};
