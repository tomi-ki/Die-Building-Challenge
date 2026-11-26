# Whiteboard: Website-Röntgen Akquise-System

**Kernsatz:** Kostenloser Check bringt Leads, die 3 Hebel bringen Aufträge.

Live-Board (Claude Whiteboard): https://claude.ai/artifact/Vqm2LV1TGvT7LdpMN4wyEy
Rohdaten aller Board-Elemente: [whiteboard-export.json](whiteboard-export.json)

## Prozess-Ansicht: vom Fremden zum Kunden

```mermaid
flowchart LR
  A["Sichtbar werden<br/>Posts, Clips, Empfehlungen"] --> B["Webseiten-Check<br/>Adresse, E-Mail, Einwilligung"]
  B --> C["Röntgen-Scan<br/>Lighthouse + 12 Prüfregeln"]
  C --> D["3 Hebel<br/>verständlich erklärt"]
  D --> E["Freigabe<br/>Mensch prüft im CRM"]
  E --> F["Angebot + CRM<br/>Festpreis, nachfassen nach 7 Tagen"]
  F -. Empfehlungen bringen neue Anfragen .-> B
  style D fill:#f0922b,color:#1a1206,stroke:#f0922b
```

## Fester Prüf-Ablauf: 12 Prüfpunkte

| Bereich | Prüfpunkte |
| --- | --- |
| Erster Eindruck | Botschaft in 5 Sekunden klar · Button sichtbar · echte Bilder |
| Tempo & Handy | Ladezeit Hauptinhalt (LCP) · Layout-Springen (CLS) · Handy-Ansicht |
| Bei Google gefunden | Title + Description · Überschriften-Struktur · Schema + Sitemap |
| Vertrauen & Kontakt | HTTPS · Impressum + Datenschutz · Kontakt mit 1 Klick |

**Bewertung:** Hebel = Wirkung × Schwere ÷ Aufwand. Die Top 3 sind die **3 Hebel** im Bericht.

## Mitbewerber-Radar: warum gehen die viral?

```mermaid
flowchart LR
  P["Posten + messen<br/>Postiz, Umami"] --> B["Beobachten<br/>5 Mitbewerber + 3 Creator"]
  B --> A["Auswerten<br/>Hook, Format, Timing, Reaktionen"]
  A --> N["Anpassen<br/>Vorlagen, Themen, Ton"]
  N --> V["Video schneiden<br/>Kdenlive, auto-editor"]
  V --> P
```

Dazu einmal im Quartal: **Tiefen-Recherche** (Zielgruppe, Kanäle, Budget) → Werbe-Strategie.

## Offene Fragen (Vorschlag in Klammern)

- Name für Kunden: Röntgen oder Check? *(Röntgen = unser System, Kunden sehen „Webseiten-Check“)*
- Welche Mitbewerber beobachten wir? *(5 Webagenturen aus der Region + 3 große Creator)*
- Wo lebt die Kundenliste (CRM)? *(Twenty CRM, Daten in Postgres)*
- Wer schreibt dem Lead zurück? *(Vertrieb, nach Freigabe im CRM)*

## Was wir brauchen: nur Open Source

| Baustein | Open-Source-Tools | Claude-Skills | MCP |
| --- | --- | --- | --- |
| Lead-Magnet-Seite | statisches HTML/CSS/JS, Umami oder Matomo | design-taste-frontend, lead-magnets, cro | Playwright MCP |
| Röntgen-Scan | Lighthouse CLI, axe-core, Activepieces/Node-RED | seo-audit, seo-technical, schema | Playwright MCP, Lighthouse MCP |
| 3 Hebel + Freigabe | Bericht als HTML/PDF (Gotenberg), ntfy, Listmonk | copywriting, tone-of-voice | Filesystem MCP |
| Mitbewerber-Radar | Crawl4AI, changedetection.io, Postiz | competitor-profiling, reverse-engineer-marketing, social | Firecrawl MCP (selbst gehostet) |
| Tiefen-Recherche | SearXNG, Crawl4AI | tiefe-recherche, marketing-plan, content-strategy | SearXNG MCP |
| Angebot + CRM | Twenty CRM, Supabase, Cal.com | offers, pricing, referrals | Supabase MCP, Postgres MCP |
| Content | Postiz, Penpot | social, ad-creative | Postiz MCP |
| Video-Cutter | Kdenlive, LosslessCut, auto-editor, FFmpeg | video, social | FFmpeg MCP (Community) |
