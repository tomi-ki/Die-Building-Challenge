# Design-Werkzeuge für Claude Code

Stand: 2026-12-02 · eingerichtet auf dem Rechner von Sascha, nachbaubar für alle im Team

Diese Werkzeuge helfen Claude Code beim Gestalten der ImmoBoost-Mockups und beim Demo-Video. Sie sind **global für einen Benutzer** installiert, nicht im Repo. Wer sie auch will, führt die Befehle unten auf dem eigenen Rechner aus.

## Was installiert ist

| Werkzeug | Art | Wofür | Aufruf in Claude Code |
|---|---|---|---|
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | Plugin `emil` | Animationen, Bewegung, Design-Review (20 Skills) | `/emil:animate`, `/emil:review-animations`, `/emil:ask-emil` |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Plugin | Design-System erzeugen: Stile, Farben, Schriftpaare | `/ui-ux-pro-max` |
| [taste-skill](https://github.com/Leonxlnx/taste-skill) | Plugin | Firmen-Webseiten mit „Geschmack“, prüft im echten Browser | Skill `design-taste-frontend` |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | 6 Skills | Videos aus HTML, z. B. das Demo-Video | `/hyperframes` |
| [motion-design](https://github.com/LottieFiles/motion-design-skill) | Skill | Regeln für Timing, Easing, Choreografie | `/motion-design` |
| [Open Design](https://github.com/nexu-io/open-design) | Desktop-App + MCP | Design-Studio, 151 Design-Systeme, Vorschau | App starten, dann in Claude Code nutzen |

Neue Plugins erscheinen erst in einer **neuen Claude-Code-Session**.

## Voraussetzungen

| Was | Version | Warum |
|---|---|---|
| Node.js | 22.19 oder neuer | taste-skill, HyperFrames |
| Python | 3.x | Suche in der Stil-Datenbank von ui-ux-pro-max |
| FFmpeg | beliebig | HyperFrames rendert damit MP4 |
| Edge oder Chrome | aktuell | taste-skill prüft Seiten im Browser |

## Nachbauen auf dem eigenen Rechner (Windows, PowerShell)

Alle Befehle laufen in einem beliebigen Ordner, zum Beispiel im Benutzerordner.

Python über uv (falls `python3 --version` nichts liefert):

```powershell
uv python install 3.13 --default
```

FFmpeg:

```powershell
winget install --id Gyan.FFmpeg --exact --scope user
```

Plugins (jede Zeile einzeln):

```powershell
claude plugin marketplace add emilkowalski/skills
```

```powershell
claude plugin install emil@emilkowalski --scope user
```

```powershell
claude plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
```

```powershell
claude plugin install ui-ux-pro-max@ui-ux-pro-max-skill --scope user
```

```powershell
claude plugin marketplace add Leonxlnx/taste-skill
```

```powershell
claude plugin install taste-skill@taste-skill --scope user
```

Skills:

```powershell
npx -y hyperframes@latest skills update
```

```powershell
npx -y skills@latest add LottieFiles/motion-design-skill -g -y -a claude-code
```

Open Design: Installer `open-design-<version>-win-x64-setup.exe` nur von [GitHub Releases](https://github.com/nexu-io/open-design/releases) laden. Prüfsumme vergleichen:

```powershell
Get-FileHash "$env:USERPROFILE\Downloads\open-design-0.27.3-win-x64-setup.exe" -Algorithm SHA256
```

Der Wert muss genau dem in der `.sha256`-Datei auf der Release-Seite entsprechen. Windows warnt beim Start („Unbekannter Herausgeber“), weil der Installer nicht signiert ist: „Weitere Informationen“ → „Trotzdem ausführen“.

### Open Design mit Claude Code verbinden (Windows-Falle)

Laut README reicht `od mcp install claude`. Auf Windows klappt das nicht: Es gibt keinen `od`-Befehl, und das mitgelieferte Werkzeug findet `claude` nicht (Fehler `spawn claude ENOENT`, weil der Befehl unter Windows `claude.cmd` heißt). So geht es:

1. Open Design starten.
2. In der App unter **Settings → MCP server** den Eintrag für Claude Code kopieren. Er enthält die vollständigen Pfade.
3. In PowerShell mit `claude mcp add-json --scope user open-design '<kopiertes JSON>'` eintragen.
4. Prüfen:

```powershell
claude mcp get open-design
```

Erwartet: `Status: ✓ Connected`. Die App muss dafür nicht offen sein, Claude Code startet sie bei Bedarf im Hintergrund.

**Datenschutz:** In der Konfiguration der App sind Telemetrie-Dienste eingetragen (PostHog, Langfuse). In den Einstellungen nachsehen, ob sich das abschalten lässt, bevor echte Kundendaten in Open Design landen.

## Updates

```powershell
claude plugin marketplace update
```

```powershell
npx -y hyperframes@latest skills update
```

## Sicherheit, kurz geprüft

- Die drei Plugins enthalten nur Skills: keine Hooks (Befehle, die automatisch bei jeder Aktion laufen), keine Hintergrund-Server.
- Skills laufen mit allen Rechten von Claude Code. Neue Skills vor dem ersten Einsatz kurz ansehen.
- Open Design 0.27.3: Prüfsumme am 02.12.2026 verglichen, stimmt mit der Release-Seite überein. MCP-Verbindung zu Claude Code am selben Tag geprüft: verbunden.
- ui-ux-pro-max: Suche in der Stil-Datenbank mit Python 3.13 getestet, läuft.
