# Pinterest-Kampagne planen

1. In den Projekteinstellungen unter „Pinterest-Zeitfenster“ die Wochentage, den Beginn und das Ende des Zeitfensters sowie den Mindestabstand festlegen. Ohne eigene Vorgaben gelten täglich 09:00 bis 19:00 Uhr und 24 Stunden Abstand.
2. Unter „Kalender & Freigabe“ die gewünschte Kampagne öffnen und „Pinterest-Kampagne planen“ wählen. Das Startdatum ist auf morgen voreingestellt. Es gilt die angezeigte lokale Browserzeit.
3. „Termine vorschlagen“ zeigt Bild- und Video-Pins in der Reihenfolge der Kampagne. Mit „Gespeicherte Entwurfstermine neu verteilen“ lassen sich bereits datierte Entwürfe dieser Kampagne neu planen. Die Option ist beim Öffnen deaktiviert.
4. „Als Entwurf speichern“ übernimmt die vorgeschlagenen Termine. Der Planer erstellt keine Aufträge und ändert keinen Freigabestatus. Anschließend je Pin die Pinnwand, Zieladresse und Uhrzeit prüfen und bei Bedarf einzeln in die Warteschlange aufnehmen.

## Berechnung und Grenzen

- Der Planer sucht ab dem Beginn des täglichen Zeitfensters in 15-Minuten-Schritten. Das Ende ist eingeschlossen. Der Abstand von 1 bis 168 Stunden gilt als verstrichene Zeit, auch bei der Zeitumstellung.
- Termine müssen mindestens fünf Minuten in der Zukunft liegen. Wenn kein vollständiger Plan innerhalb von 366 Kalendertagen möglich ist, wird keine Teilauswahl gespeichert.
- Der Planer berücksichtigt die geladenen Kampagnen des Projekts und die Pinterest-Aufträge des angemeldeten Kontos für dieses Projekt. Bereits veröffentlichte Pins und Pins mit Auftrag bleiben gesperrt. Vor dem Speichern werden die Aufträge erneut abgerufen. Bei abweichendem Vorschlag ist eine erneute Prüfung nötig.
- Der Vorschlag reserviert keine Termine auf dem Server. Nach Änderungen auf einem anderen Gerät die Kampagne neu laden. Entwürfe verwenden lokale Uhrzeiten. Bei einem Zeitzonenwechsel vor der Freigabe die Uhrzeit prüfen.
- Lokaler Test mit `node --import tsx scripts/auditPinSchedule.ts`.
