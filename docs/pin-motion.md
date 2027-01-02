# Animierte Pinterest-Pins im Admin-Pilot

In der Desktopansicht unter AI Content Hub → Pinterest einen vorhandenen Pin auswählen und „Pin animieren · MP4“ öffnen. Eine Vorlage und 6, 10 oder 15 Sekunden wählen. Die Vorschau lässt sich anhalten und über den Zeitregler prüfen. Bei reduzierter Bewegung startet sie pausiert. Die Checkliste benötigt vorhandene Stichpunkte und zeigt maximal vier davon.

Der Export erstellt ein stummes H.264-Video mit 1080 × 1620 Pixeln und 24 Bildern pro Sekunde. Das Originaldesign bildet den Schluss. Für ein abweichendes Hintergrundbild oder andere Texte zuerst den Pin im Designer ändern. Nach Änderungen am Design das Video erneut speichern.

## Pinterest-Markenprofil

In den Projekteinstellungen das Pinterest-Markenprofil aktivieren. Website und Projektname stammen aus den vorhandenen Feldern. Ein eigener Markentext pro Pin hat Vorrang. PNG, JPEG oder WebP bis 2 MB werden vor dem Speichern auf eine transparente PNG-Fläche mit 120 × 72 Pixeln eingepasst. Das Logo ist Bestandteil der Projekteinstellungen. Die Vorschau zeigt die gewählten Farben und die Schrift. Bei geringem Kontrast wird die Textfarbe auf Schwarz oder Weiß korrigiert.

Die sechs Wochenlayouts übernehmen Hintergrund, Text und Akzent. Individuelle ältere Layouts behalten ihre eigene Farbwelt und verwenden die Markenschrift und das Logo im Kopfbereich. Die Videovorschau übernimmt Logo, Schrift und Akzent. Das Schlussbild zeigt das Pin-Design. Instagram bleibt unabhängig.

Im Admin-Pilot können Animation, Dauer und Videoanteil pro Projekt voreingestellt werden. „Automatisch“ verwendet den Pin-Typ. Ohne Stichpunkte wird eine andere Vorlage als die Checkliste benutzt. Die Mehrfachauswahl rundet den gewünschten Anteil auf die nächste ganze Pin-Anzahl und schützt vorhandene Videos. Ohne Profil gilt weiterhin die bisherige Vorauswahl. Ein geändertes Profil wirkt auf neue Exporte und Vorschauen. Gespeicherte MP4-Dateien müssen bei Bedarf manuell neu erstellt werden. Bereits eingereihte Aufträge bleiben unverändert.

## Mehrere Pins animieren

„Mehrere Pins animieren“ öffnet eine Vorauswahl aller bearbeitbaren Bilder der Kampagne. Bereits veröffentlichte, eingeplante oder mit Videos versehene Pins bleiben unberührt. Unerwünschte Einträge abwählen. Die Vorlage lässt sich je Pin ändern, die Dauer gilt für die gesamte Auswahl. Listen ohne Stichpunkte verwenden eine Textanimation statt der Checkliste.

„Videos speichern“ verarbeitet die Auswahl nacheinander. Erst nach allen Uploads wird die Kampagne aktualisiert. Bei Abbruch können bereits hochgeladene Dateien im Speicher verbleiben. Der separate Befehl „Mix ersetzen“ kann dagegen bestehende Videos wieder durch Bilder ersetzen.

## Bild- und Videoanteil festlegen

Unter „Mehrere Pins animieren“ zeigt „Videos insgesamt“ den aktuellen Anteil einschließlich gespeicherter und veröffentlichter Videos. Eine andere Anzahl verteilt neue Videos auf freie Positionen in der Pin-Reihenfolge. „50% vorschlagen“ wählt ohne Markenprofil die Hälfte der Kampagne (aufgerundet), soweit die vorhandenen Videos und gesperrten Pins das erlauben. Die Angabe in Klammern zeigt das erreichbare Ergebnis. Die Auswahl kann anschließend von Hand verändert werden. Erst „Videos speichern“ erstellt die Videos.

Unter „Kalender & Freigabe“ die „Pinterest-Vorschau“ aufklappen. Videos werden bei Bedarf per MP4-Schaltfläche geladen. „Zum Eintrag“ fokussiert die zugehörige Karte für die Einzelplanung. Entwurfstermine lösen keine Veröffentlichung aus.

## Einen Video-Pin planen

1. „Video für Pin speichern“ wählen. Damit wird die MP4 dem Pin zugeordnet. Ein lokaler Download allein reicht dafür nicht.
2. Unter „7. Kalender & Freigabe“ den gewünschten Pinterest-Eintrag anhand von Titel und Ziel-URL prüfen. „Video · MP4“ öffnen und die Vorschau ansehen.
3. Die Ziel-Pinnwand auswählen, Datum und Uhrzeit einstellen und „Termin speichern“ wählen.
4. Für eine öffentliche Veröffentlichung nur am gewünschten Eintrag „Warteschlange“ wählen. Die Pinterest-Sandbox bietet für Videos ausschließlich eine Vorschau. Die Kalenderplanung verwendet die Produktionsverbindung.
5. In der Auftragsliste Titel, Termin und Status prüfen. Der Server verarbeitet fällige Aufträge automatisch. Mit „Aktualisieren“ den Stand abrufen. Bei laufender Verarbeitung oder unklarer Bestätigung keinen zweiten Auftrag anlegen. Sobald „Veröffentlicht“ erscheint, führt „Öffnen“ zum Pin.

## Betrieb und Grenzen

Die App prüft die bestätigte Admin-Sitzung vor dem Laden der Vorlagen und vor jedem Export über GET /api/content-engine/pin-motion. Das Studio läuft unabhängig vom WordPress-Index. Die lokale Berechnung im Browser ist kein Kopierschutz. Der Browser rendert die MP4. Nach dem Speichern und der Freigabe übernimmt der Server die geplante Veröffentlichung.

Die Browserumgebung benötigt HTTPS und einen WebCodecs-H.264-Encoder. Bei fehlender Unterstützung bleibt die Vorschau nutzbar. Ein nicht ladbares ausgewähltes Bild blockiert den Export. Ohne ausgewähltes Bild gelten die Vorgaben des Pin-Designers. Die Bibliothek [Mediabunny](https://github.com/Vanilagy/mediabunny) wird für den Export separat geladen. [Quellcode der verwendeten Version und MPL-2.0-Lizenz](https://www.npmjs.com/package/mediabunny/v/1.66.8).

## Abnahme

- node --import tsx scripts/auditPinBatch.ts
- node --import tsx scripts/auditPinMotion.ts
- node --import tsx scripts/auditPinVideo.ts
- node --import tsx scripts/auditPinterestBranding.ts
- node --import tsx scripts/auditSocialUploadFlow.ts
- Als Admin Bild und Markenangabe mit dem letzten Bild der Vorschau vergleichen. Alle sechs Vorlagen abspielen, Zeitregler und Abbruch testen. Datei lokal öffnen und Laufzeit prüfen.
- Als Mitglied prüfen, dass der Einstieg fehlt und der Vorlagenabruf abgewiesen wird. Keine Testveröffentlichung auslösen.
