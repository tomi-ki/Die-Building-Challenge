import { BEREICHE, bereichName, type BereichKey } from "../domain/bereiche.js";
import { istMindestens, type Zustand } from "../domain/zustand.js";
import type { KiBeleg, KiBereich } from "../ki/schema.js";

export function stufe(wert: number, mitte: number, gut: number): "schwach" | "mittel" | "gut" {
  return wert >= gut ? "gut" : wert >= mitte ? "mittel" : "schwach";
}

export const punkteStufe = (punkte: number) => stufe(punkte, 4, 7);

export function ScoreRing(p: { score: number; klein?: boolean; unter?: string }) {
  const umfang = 2 * Math.PI * 54;
  const teil = (Math.max(0, Math.min(100, p.score)) / 100) * umfang;
  return (
    <svg
      class={`ring ring-${stufe(p.score, 40, 70)}${p.klein ? " ring-klein" : ""}`}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Score ${p.score} von 100`}
    >
      <circle class="ring-bahn" cx="60" cy="60" r="54" />
      <circle
        class="ring-wert"
        cx="60"
        cy="60"
        r="54"
        stroke-dasharray={`${teil.toFixed(1)} ${umfang.toFixed(1)}`}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="66" text-anchor="middle" class="ring-zahl">
        {p.score}
      </text>
      <text x="60" y="86" text-anchor="middle" class="ring-von">
        {p.unter ?? "von 100"}
      </text>
    </svg>
  );
}

export function belegText(b: KiBeleg): string {
  switch (b.art) {
    case "zitat":
      return `Aus Ihrer Anzeige: „${b.inhalt}“`;
    case "bild":
      return `Bild ${b.inhalt}`;
    case "fehlt":
      return `Fehlt im Text: ${b.inhalt}`;
    case "motiv_fehlt":
      return `Fehlendes Foto: ${b.inhalt}`;
  }
}

export function Punkte(p: { punkte: number }) {
  return <span class={`punkte punkte-${punkteStufe(p.punkte)}`}>{p.punkte} von 10</span>;
}

/** Ein Bereich mit Hebel, Begründung und Belegen. Mit Nummer sieht die Karte wie ein Hebel aus. */
export function BereichKarte(p: { b: KiBereich; nummer?: number; ruhig?: boolean }) {
  return (
    <li class={`hebel-karte${p.ruhig ? " hebel-ruhig" : ""}`}>
      <div class="hebel-kopf">
        {p.nummer !== undefined && <span class="hebel-nr">{p.nummer}</span>}
        <span class="hebel-bereich">{bereichName(p.b.bereich)}</span>
        <Punkte punkte={p.b.punkte} />
      </div>
      {!p.ruhig && <p class="hebel-text">{p.b.hebel}</p>}
      <p class="hebel-grund">{p.b.begruendung}</p>
      <ul class="belege">
        {p.b.belege.map((x) => (
          <li>{belegText(x)}</li>
        ))}
      </ul>
      {!p.ruhig && <p class="aufwand">Aufwand für Sie: {p.b.aufwand}</p>}
    </li>
  );
}

/** Alle 8 Bereiche als Balken. Breite über Klassen, weil die Seite keine Inline-Stile erlaubt. */
export function Balkenliste(p: { bereiche: KiBereich[]; nichtBewertet: BereichKey[] }) {
  const nachKey = new Map(p.bereiche.map((b) => [b.bereich, b]));
  return (
    <ul class="balkenliste">
      {BEREICHE.map((b) => {
        const x = nachKey.get(b.key);
        return (
          <li>
            <span class="b-name">{b.name}</span>
            <span class="b-bahn">{x && <span class={`b-wert b-${punkteStufe(x.punkte)} w-${x.punkte}`}></span>}</span>
            <span class="b-zahl">{x ? `${x.punkte} von 10` : "nicht bewertet"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Hebt Lücken wie [Bitte ergänzen: …] hervor, damit der Verkäufer sie nicht überliest. */
export function MitLuecken(p: { text: string }) {
  const teile = p.text.split(/(\[[^\]]*\])/);
  return <>{teile.map((t) => (t.startsWith("[") && t.endsWith("]") ? <mark class="luecke">{t}</mark> : t))}</>;
}

export function DemoBanner(p: { attrappe: boolean; beispiel: boolean; was: string; statt?: string }) {
  return (
    <>
      {p.attrappe && (
        <p class="banner" role="note">
          Demo ohne KI-Schlüssel: {p.was} ist eine feste Beispielantwort für die Beispiel-Anzeige,{" "}
          {p.statt ?? "keine echte Prüfung"}.
        </p>
      )}
      {p.beispiel && (
        <p class="banner banner-leise" role="note">
          Beispiel-Anzeige: erfundenes Objekt. Die Fotos sind Beispielbilder, mit einem Bildgenerator erzeugt (
          <a href="/bildnachweise">Bildnachweise</a>).
        </p>
      )}
    </>
  );
}

export type Stufe = "check" | "report" | "anzeige" | "dossier";

const STUFEN: { key: Stufe; name: string; ab: Zustand; pfad: string }[] = [
  { key: "check", name: "Gratis-Check", ab: "geprueft", pfad: "" },
  { key: "report", name: "Report", ab: "report_fertig", pfad: "/report" },
  { key: "anzeige", name: "Neue Anzeige", ab: "anzeige_fertig", pfad: "/anzeige" },
  { key: "dossier", name: "Hausdossier", ab: "freigegeben", pfad: "/dossier" },
];

/** Wo der Verkäufer auf der Treppe steht. Erreichte Stufen sind Links, die übrigen nur Text. */
export function Stufen(p: { id: string; zustand: Zustand; hier: Stufe }) {
  return (
    <ol class="stufen" aria-label="Ihre Schritte">
      {STUFEN.map((s) => {
        const fertig = istMindestens(p.zustand, s.ab);
        if (s.key === p.hier) {
          return (
            <li class="hier" aria-current="step">
              {s.name}
            </li>
          );
        }
        return <li class={fertig ? "fertig" : undefined}>{fertig ? <a href={`/v/${p.id}${s.pfad}`}>{s.name}</a> : s.name}</li>;
      })}
    </ol>
  );
}
