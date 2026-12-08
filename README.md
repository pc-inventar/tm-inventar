# TM Inventar
Scan-App für einen privaten Thermomix-Bestand (Datei bleibt lokal, nichts wird hochgeladen) und öffentliche Katalogansicht unter `/katalog/`.
`catalog.json` enthält nur öffentliche Shopdaten (Name, Foto-URL, Artikelnummer, Preise, öffentliche Angebote, Verfügbarkeit) – keinen Bestand und keine Lagerorte. Die Scan-App liest und schreibt die Spalte Lager nur aus der lokal geladenen Datei.
Keine Verbindung zu Vorwerk; Marken gehören ihren Inhabern.

Sortierung (seit 08.12.2026): Die Katalogansicht `/katalog/` lädt standardmäßig nach aktuellem Preis absteigend (Sortierfeld zeigt „Preis absteigend“, Umschaltknopf daneben); die Archivseite `/katalog/archiv.html` ebenso. Die Einstellung steckt in `katalog/katalog.js`, `katalog/index.html` und `katalog/archiv.js`. Die tägliche Routine veröffentlicht nur `catalog.json` und überschreibt diese Dateien nicht.
