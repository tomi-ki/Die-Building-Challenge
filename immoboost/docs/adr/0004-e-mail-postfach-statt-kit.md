# ADR 0004: E-Mail in der Demo über ein simuliertes Postfach

**Stand:** 02.12.2026 · **Status:** vorgeschlagen

## Kontext

Der Report geht nach Double-Opt-in per Mail raus, dazu Angebote für die nächsten Stufen. Zu entscheiden war: echter Versand über Kit oder Simulation. Regel aus dem Bauauftrag: Kit anbinden, wenn ein echter Ablauf in unter einem halben Tag Laufzeit erreichbar ist.

## Prüfung der Kit-API v4 (Doku vom 02.12.2026)

| Bedarf | Kit | Befund |
|---|---|---|
| Double-Opt-in | `POST /v4/forms/{form_id}/subscribers` löst bei Formularen mit Double-Opt-in die Bestätigungsmail aus | geht |
| Bestätigung erkennen | Webhook `subscriber.subscriber_activate` oder Abfrage des Abonnenten-Status | Webhook braucht eine öffentliche Adresse, Abfrage geht lokal |
| Stufe markieren | Tags | geht |
| Einzelne Mail mit Inhalt aus der App | kein Endpunkt für Einzelmails. Nur Broadcast mit Filter auf ein Tag oder eine Sequenz mit Platzhaltern aus Kundenfeldern | umständlich: ein Broadcast oder ein Tag je Mail |
| PDF anhängen | nicht vorgesehen | Report nur als Link |

## Schätzung

| Weg | Claude-Laufzeit | Handarbeit Konto-Inhaber |
|---|---|---|
| Kit echt | 3-5 Stunden (geschätzt) | 45-90 Minuten: API-Schlüssel, Formular mit Double-Opt-in, Absender, Test-Abonnent (geschätzt) |
| Postfach simuliert | 0,5-1 Stunde (geschätzt) | keine |

## Entscheidung

Simulation. Die Laufzeit läge unter einem halben Tag, aber ein **echter Ablauf** kommt damit nicht zustande: Bestätigungslink und Report-Link zeigen auf `127.0.0.1` und funktionieren nur auf dem Demo-Rechner, Webhooks erreichen ihn gar nicht, und ein PDF lässt sich nicht anhängen. Kit lohnt sich erst mit öffentlichem Hosting, und das ist Out of Scope.

Der Versand liegt hinter einer Schnittstelle `Mailer` mit einer Umsetzung `postfach`. Jede Mail landet in der Tabelle `mail` und in der Postfach-Ansicht. Die Mails sind fertige Texte mit Betreff, Bestätigungslink, Abmeldelink und Angebot.

## Folgen

- Das Video zeigt jede Mail im Postfach der Demo.
- Kit lässt sich später als zweite Umsetzung derselben Schnittstelle anbinden. Der Weg steht in der Tabelle oben.
- Bleibt nach P5 Zeit, ist der kleinste sinnvolle Schritt: nur das Double-Opt-in über ein Kit-Formular mit Status-Abfrage (2-3 Stunden, geschätzt).

## Nachtrag 03.12.2026 (P2 gebaut)

- Der Versand läuft über die Schnittstelle `Mailer` (`src/mail/mailer.ts`). Die einzige Umsetzung schreibt in die Tabelle `mail`.
- Die Postfach-Ansicht (`/postfach`) zeigt jede Mail mit Empfänger und Links, also auch Bestätigungslinks. Das ist nur vertretbar, weil keine Mail den Rechner verlässt und der Server nur auf `127.0.0.1` hört. **Mit einem echten Versender muss die Ansicht weg, und Mailtexte dürfen nicht mehr gespeichert werden.**
- Kit kann laut Prüfung in P0 keine Einzelmail mit eigenem Inhalt senden. Für die Report-Mail bräuchte es deshalb einen Transaktionsdienst oder eine Kit-Sequenz mit Feldern je Abonnent.
