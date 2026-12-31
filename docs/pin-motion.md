# Animierte Pinterest-Pins im Admin-Pilot

In der Desktopansicht unter AI Content Hub → Pinterest einen vorhandenen Pin auswählen und „Pin animieren · MP4“ öffnen. Eine Vorlage und 6, 10 oder 15 Sekunden wählen. Die Vorschau lässt sich anhalten und über den Zeitregler prüfen. Bei reduzierter Bewegung startet sie pausiert. Die Checkliste benötigt vorhandene Stichpunkte und zeigt maximal vier davon.

Der Export erstellt ein stummes H.264-Video mit 1080 × 1620 Pixeln und 24 Bildern pro Sekunde. Das Originaldesign bildet den Schluss. Für ein abweichendes Hintergrundbild oder andere Texte zuerst den Pin im Designer ändern. Das Studio speichert keine Änderungen am Pin. Der normale Pinterest-Button versendet weiterhin nur Bilder.

## Betrieb und Grenzen

Die App prüft die bestätigte Admin-Sitzung vor dem Laden der Vorlagen und vor jedem Export über GET /api/content-engine/pin-motion. Das Studio läuft unabhängig vom WordPress-Index. Die lokale Berechnung im Browser ist kein Kopierschutz. Es gibt keinen serverseitigen Renderer, Upload, Scheduler oder KI-Aufruf. Die MP4-Datei muss manuell hochgeladen werden.

Die Browserumgebung benötigt HTTPS und einen WebCodecs-H.264-Encoder. Bei fehlender Unterstützung bleibt die Vorschau nutzbar. Ein nicht ladbares ausgewähltes Bild blockiert den Export. Ohne ausgewähltes Bild gelten die Vorgaben des Pin-Designers. Die Bibliothek [Mediabunny](https://github.com/Vanilagy/mediabunny) wird für den Export separat geladen. [Quellcode der verwendeten Version und MPL-2.0-Lizenz](https://www.npmjs.com/package/mediabunny/v/1.66.8).

## Abnahme

- node --import tsx scripts/auditPinMotion.ts
- node --import tsx scripts/auditPinterestBranding.ts
- node --import tsx scripts/auditSocialUploadFlow.ts
- Als Admin Bild und Markenangabe mit dem letzten Bild der Vorschau vergleichen. Alle sechs Vorlagen abspielen, Zeitregler und Abbruch testen. Datei lokal öffnen und Laufzeit prüfen.
- Als Mitglied prüfen, dass der Einstieg fehlt und der Vorlagenabruf abgewiesen wird. Keine Testveröffentlichung auslösen.
