# ADR 0007: Anmeldung für Makler und Prüfer

**Datum:** 03.12.2026 · **Status:** angenommen · **Phase:** P4

## Kontext

Bis Phase 3 war die Ansicht des Prüfers (`/pruefer`) ohne Anmeldung erreichbar. Mit Phase 4 kommen zwei Dinge dazu, die niemand ohne Anmeldung sehen oder auslösen darf: die Freigabe eines Hausdossiers (AK15) und die Kontakte der Verkäufer im Makler-Dashboard (AK17). Ein Makler darf nur die eigenen Kontakte sehen.

Rahmen: Die Demo läuft lokal auf `127.0.0.1` ohne HTTPS, mit zwei Demo-Konten. Sie soll trotzdem so gebaut sein, dass ein späterer Betrieb darauf aufsetzen kann, ohne die Anmeldung neu zu schreiben.

## Optionen

**Passwort-Hash**
1. **scrypt aus `node:crypto`.** Eingebaut, kein neues Paket, von OWASP empfohlen.
2. **argon2id** über ein Paket mit nativem Code. Erste Wahl von OWASP, aber ein Paket mehr, das unter Windows gebaut oder geladen werden muss.
3. **bcrypt.** Verbreitet, aber auf 72 Bytes begrenzt und ebenfalls ein Paket mehr.

**Sitzung**
1. **Signierter Cookie ohne Tabelle.** Rolle, Kennung, Ablauf und ein Abdruck des Passwort-Hashs, signiert mit dem Geheimnis des Servers. Bei jedem Aufruf wird das Konto in der Datenbank nachgesehen.
2. **Sitzungstabelle** mit Zufallswert im Cookie. Einzelne Sitzungen lassen sich gezielt beenden, kostet eine Tabelle und Aufräumen.
3. **Fremder Anmeldedienst** (OAuth, Magic Link). Für eine lokale Demo ohne Mailversand zu viel.

**Konten**
1. **Login und Hash in den Tabellen `makler` und `pruefer`**, je Rolle eine Tabelle. Die Spalten `makler.login` und `makler.passwort_hash` gibt es seit Migration 1.
2. Eine gemeinsame Tabelle `konto` mit Rolle. Sauberer bei vielen Rollen, hier wären die vorhandenen Spalten in `makler` tot.

## Entscheidung

- **scrypt** mit eigenem Salz (16 Bytes) je Passwort, Kosten N = 2^17, r = 8, p = 1 (Empfehlung von OWASP). Gespeichert wird `scrypt$N$r$p$Salz$Hash`. Die Kosten stehen im Hash und können steigen. Beim Prüfen rechnet der Server nur Kosten in einem festen Rahmen, damit ein manipulierter Hash ihn nicht lahmlegt. Tests rechnen mit N = 2^10, damit sie schnell bleiben.
- **Signierter Cookie `ib_a`**: `HttpOnly`, `SameSite=Lax`, `Path=/`, 8 Stunden gültig. Die Signatur ist ein HMAC-SHA-256 mit dem Geheimnis aus `holeGeheimnis`, mit eigenem Zweck-Präfix, damit sie zu keinem Formular-Token und keinem Abmelde-Link passt. Der Cookie trägt einen Abdruck des Passwort-Hashs: Ändert sich das Passwort oder wird das Konto gesperrt, gilt keine alte Sitzung mehr.
- **Zwei Rollen, zwei Bereiche:** `/pruefer…` nur für Prüfer, `/makler…` nur für Makler. Der Schutz hängt als Middleware vor allen Routen dieser Bereiche (`src/routen/konto.tsx`). Ohne Anmeldung geht es zur Anmeldeseite, mit der falschen Rolle gibt es 403.
- **Makler sieht nur Eigenes:** Die Kennung des Maklers kommt immer aus der Sitzung, nie aus der Anfrage. Die Abfrage der Leads hängt an dieser Kennung und an einer geltenden Einwilligung.
- **Zugänge aus der Umgebung:** `DEMO_MAKLER_LOGIN`, `DEMO_MAKLER_PASSWORT`, `DEMO_PRUEFER_LOGIN`, `DEMO_PRUEFER_PASSWORT` in `.env`. Die Saat schreibt beim Start nur den Hash in die Datenbank. Die `.env` ist maßgeblich: neues Passwort ersetzt das alte, fehlende Angabe sperrt das Konto. Im Repo steht in `.env.example` nur der Name der Variablen, kein Wert. Passwörter brauchen mindestens 10 Zeichen.
- **Schutz der Anmeldung:** Formular-Token, höchstens 5 Fehlversuche je Login in 15 Minuten (richtige Anmeldungen zählen nicht), eine einzige Fehlermeldung für „Login unbekannt“ und „Passwort falsch“, gleich lange Rechenzeit in beiden Fällen. Im Log steht nur, ob eine Anmeldung gelang, nie Login oder Passwort. Nach der Anmeldung geht es nur auf eine Seite der eigenen Rolle, nie auf eine fremde Adresse. Mit der Anmeldung wechselt die Sitzung, an der die Formular-Token hängen.

## Folgen

- Kein neues Paket, keine neue Tabelle für Sitzungen. Migration 4 bringt nur die Tabelle `pruefer`.
- Eine einzelne Sitzung lässt sich nicht gezielt beenden. „Abmelden“ löscht den Cookie im Browser: Wer den Wert vorher kopiert hat, kommt bis zum Ablauf (höchstens 8 Stunden) weiter hinein. „Alle abmelden“ geht über ein neues Passwort in der `.env`. Für einen echten Betrieb mit vielen Konten gehört eine Sitzungstabelle dazu.
- Der Cookie hat kein `Secure`, weil die Demo ohne HTTPS auf `127.0.0.1` läuft. Mit einem echten Betrieb über HTTPS muss `Secure` dazu.
- Die Bremse zählt Fehlversuche je Login. Wer das Login kennt, kann den Zugang für eine Viertelstunde sperren. Versuche mit erfundenen Logins bremst nichts, jeder kostet den Server einige Zehntelsekunden. Lokal ist beides belanglos, im echten Betrieb braucht es zusätzlich eine Bremse je Absender.
- Die Klartext-Passwörter aus der `.env` nimmt der Server nach dem Start aus dem Umfeld des Prozesses, damit die Browser für PDF und Lauf sie nicht erben.
- Eine unabhängige Gegenprüfung am 03.12.2026 fand eine Lücke außerhalb der Anmeldung: Das Dashboard nannte dem Makler die Vorgangs-ID, mit der die Seiten des Verkäufers erreichbar sind. Seitdem trägt der Lead eine eigene Kennung (Migration 5).
- Der Hash rechnet synchron und hält den Server für einige Zehntelsekunden an. Bei zwei Demo-Konten und 5 Versuchen in 15 Minuten ist das belanglos. Mit vielen Nutzern gehört die Rechnung in einen eigenen Thread.
- Konten entstehen nur über die `.env`. Registrierung, „Passwort vergessen“ und Zwei-Faktor-Anmeldung gibt es nicht. Makler, die ein Team später anlegt, bekommen ihren Zugang auf demselben Weg oder über eine Verwaltung, die noch zu bauen ist.
- Das Demo-Postfach (`/postfach`) bleibt ohne Anmeldung (ADR 0004). Es zeigt Mails mit Adressen und Links und darf mit einem echten Versender nicht bestehen bleiben.
