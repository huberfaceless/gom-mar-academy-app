# Projektübergreifender Veröffentlichungskalender

Zugang: Hauptmenü **Veröffentlichungen**, auf Mobilgeräten **Kalender**. Wie der Content Hub für bestätigte PRO-/PREMIUM-Mitglieder und Administratoren verfügbar.

- Monatsansicht mit Montag als Wochenbeginn, Tagesauswahl und lokaler Zeitzone.
- Chronologische Liste aller gespeicherten Zeitpunkte; Projekt-, Plattform-, Status- und Titelfilter gelten für beide Ansichten.
- Veröffentlichungsaufträge zeigen ihren serverbestätigten Status und `publishedAt`. Ein fehlender Veröffentlichungszeitpunkt wird niemals durch `scheduledAt` oder `updatedAt` ersetzt.
- Direkte Pinterest- und WordPress-Veröffentlichungen werden anhand des gespeicherten Status und öffentlichen Beitragslinks ergänzt. Neue Bestätigungen speichern die von Pinterest bzw. WordPress gelieferte Zeit. Ältere Beiträge ohne Zeitpunkt stehen gesondert unter „Zeitpunkt unbekannt“.
- Die öffentliche Beitragsadresse ist unabhängig vom Werbe-/Empfehlungslink. YouTube-Uploads mit noch geplantem Veröffentlichungstermin erscheinen nicht als bereits veröffentlicht.
- Kleine Bildvorschauen aus Aufträgen werden erst bei Sichtbarkeit über einen authentifizierten Endpunkt geladen; keine Inline-Bilder oder Tokens in der Übersicht.
- Manuelle Einträge verlangen Projektzuordnung, Titel, Plattform, vergangenen Zeitpunkt, öffentlichen Beitragslink und ausdrückliche Bestätigung. Sie erscheinen als „Manuell bestätigt“. Löschen entfernt ausschließlich den manuellen Kalendereintrag.

## Datenzugriff

`GET /api/publication-calendar`, `POST /api/publication-calendar/manual`, `DELETE /api/publication-calendar/manual/:id`, `GET /api/publication-calendar/images/:id` verlangen verifizierte Anmeldung und PRO-Zugang. Die Benutzerkennung stammt ausschließlich aus dem geprüften Firebase-Token. Die Cloud-Abfragen filtern nach `userId`, die Adapter prüfen sie zusätzlich. Manuelle Daten liegen serververwaltet in `publicationCalendarEntries`; die bestehenden Firestore-Regeln verweigern direkten Clientzugriff auf diese Sammlung.

Die Übersicht liest vorhandene Projekte, Inhaltsabläufe und Aufträge. Sie ist kein Import der gesamten Plattformhistorie: Bereits gelöschte Aufträge bzw. Inhaltsabläufe und außerhalb der Academy veröffentlichte Beiträge können nicht automatisch rekonstruiert werden. Letztere lassen sich manuell ergänzen. Pro Datenquelle werden bis zu 1000 Einträge geladen; eine sichtbare Warnung kennzeichnet eine darüber hinausgehende Menge.

## Prüfung

`TZ=Europe/Vienna node --import tsx scripts/auditPublicationCalendar.ts`

Prüft Status- und Zeitwahrheit, Duplikate, alte Beiträge, Zeitumstellung, DE/EN/PL-Rendering, PRO-Zugang, serverseitige Kontotrennung, Bestätigung und Validierung manueller Einträge, Bildzugriff und Cloud-Fehler. Keine realen Plattformveröffentlichungen.
