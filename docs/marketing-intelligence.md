# Marketing Intelligence – Pilot

Standardmäßig aus. Nur auf einer isolierten Testinstanz mit MARKETING_INTELLIGENCE_PILOT=true aktivieren. Beide Routen verlangen eine bestätigte Academy-Admin-Sitzung. Im Content Hub ein Projekt mit der HTTPS-Adresse von gomo-marketing.at oder vital50.gomo-marketing.at auswählen. „Jetzt synchronisieren“ liest öffentliche Beiträge. Der Standort im Projekt bestimmt die Website. Projekte desselben Kontos mit derselben Website teilen den Index.

Der Server verwendet die bestehende Firestore-Datenbank und den Dienstzugang. academyMarketingIndex enthält pro Base64url-kodierter Firebase-UID und Host einen bedingt geschriebenen JSON-Snapshot. Die Standardregel verweigert direkten Clientzugriff. Fehlende Beiträge bleiben mit Volltext erhalten. Für die spätere Kontolöschung den Snapshot für beide Hosts berücksichtigen. Deaktivieren der Variable sperrt den Zugriff und erhält die Daten.

Grenzen pro Lauf sind 100 Beiträge, 10 pro Seite, 2 MB pro Seite, 200.000 Zeichen pro HTML-Feld, 30 Sekunden Abruf und 900.000 Bytes je Snapshot inklusive Historie. HTTPS nur mit geprüfter öffentlicher IPv4 und ohne Redirects. Eine Minute Pause je Konto und Host pro Serverinstanz. Überlappende Schreibvorgänge werden über Firestore-Vorbedingungen abgesichert. WordPress bietet hier keine transaktionale Sicht über mehrere Seiten. Bei erkennbaren Inkonsistenzen wird der Lauf verworfen.

## Abnahme vor einer Freigabe

- npm run audit:marketing-index, npm run audit:wordpress, npm run audit:content-projects, npm run lint und npm run build ausführen.
- In Staging deaktivierten Schalter, Gast, unbestätigtes Konto und normales Mitglied gegen beide Routen prüfen. Mit zwei Admin-Konten getrennte Inhalte und verweigerten direkten Firestore-Zugriff prüfen.
- Pro Website zweimal synchronisieren, neu laden und Anzahl sowie Volltexte in DE, EN und PL kontrollieren. Parallele Schreibversuche und Ausfall der zweiten Seite simulieren. Letzten erfolgreichen Stand vergleichen.
- Kein Scheduler, kein WordPress-Schreibzugriff und keine Änderung von Abonnements.
