import type { Child } from "hono/jsx";
import type { BefundInhalt } from "../dossier/befund.js";
import type { FotoLeitfaden } from "../dossier/foto-leitfaden.js";
import { VERMERK, VERMERK_AUFGEHELLT } from "../domain/galerie.js";
import { LOGO_DATEN } from "../pdf/druck-css.js";
import type { Bereich, SeitenPlan } from "../pdf/zusammen.js";
import { STAND_TEXT, type UnterlageBeleg, type UnterlagenListe } from "../dossier/unterlagen.js";
import { FOTO_STAND_TEXT, type GrundBeleg, type Vermarktungsplan } from "../dossier/vermarktung.js";
import { KILLER_UNTER } from "../domain/hebel.js";
import type { PreisFehlt, Preisempfehlung, PreisRechnung } from "../domain/preisempfehlung.js";
import { preisSaetze } from "../report/report.js";
import type { AnhangHerkunft } from "../vorgang/dossier.js";
import { datum, euro, ganz } from "./layout.js";
import { Balkenliste, belegText, BereichKarte, ScoreRing } from "./teile.js";

export type { AnhangHerkunft } from "../vorgang/dossier.js";

export const EHRLICH_DOSSIER = "Marktwertschätzung, kein Verkehrswertgutachten";
/** Der Auftritt des Hausdossiers. Nie "ohne Makler": Der Makler bewirbt den Link. */
export const MAKLER_ZEILE = "Die Einschätzung, die sonst ein Makler macht";
export const EHRLICH_PREIS = "Schätzung, kein Verkehrswertgutachten";
/** Die drei Bausteine der Maklereinschätzung, so wie sie im Inhalt und auf der Angebotsseite heißen. */
export const BAUSTEINE = ["Preisempfehlung", "Unterlagen-Checkliste", "Vermarktungsplan"] as const;

/** Vor der Freigabe trägt das Dokument einen Vermerk, danach das Datum der Freigabe. */
export type Vermerk = { art: "offen" } | { art: "freigegeben"; am: string };

const KILLER_TITEL = ["", "Das größte Verkaufshindernis", "Die zwei größten Verkaufshindernisse", "Die drei größten Verkaufshindernisse"];

const wo = (b: Bereich): string => (b.von === b.bis ? `Seite ${b.von}` : `Seite ${b.von} bis ${b.bis}`);

/** Woher Teil 1 stammt. Steht am Anfang von Teil 2, weil dessen Annahmen in die Schätzung eingeflossen sind. */
/** Was vom Report fehlt, sagt das Dossier offen. Die letzte Seite ist im echten Export die Preisstrategie mit dem Ansprechpartner des Kontos. */
const ohneSatz = (weg: boolean): string =>
  weg
    ? " Sein Deckblatt haben wir durch unseres ersetzt. Seine letzte Seite (Preisstrategie von PriceHubble mit dem Ansprechpartner des PriceHubble-Kontos) ist nicht enthalten: Unsere Preisempfehlung steht hier in Teil 2."
    : " Sein Deckblatt haben wir durch unseres ersetzt.";

const ANHANG_TEXT: Record<AnhangHerkunft, (seiten: Bereich, letzteSeiteWeg: boolean) => string> = {
  echt: (b, weg) =>
    `Teil 1 (${wo(b)}) ist der Report aus PriceHubble: die Marktwertschätzung mit vergleichbaren Angeboten, erstellt aus den Angaben Ihrer Anzeige. Die Annahmen aus diesem Teil sind dort eingeflossen.${ohneSatz(weg)}`,
  hand: (b, weg) =>
    `Teil 1 (${wo(b)}) hat unser Team von Hand aus PriceHubble exportiert: die Marktwertschätzung mit vergleichbaren Angeboten. Die Annahmen aus diesem Teil gelten auch dort.${ohneSatz(weg)}`,
  nachbau: (b) =>
    `Demo: Teil 1 (${wo(b)}) stammt von einer nachgebauten Formularseite, nicht von PriceHubble. Er ist ein Platzhalter ohne Marktwertschätzung. Wie beim echten Report fehlen sein Deckblatt und seine letzte Seite (Preisstrategie mit Ansprechpartner).`,
};

/** Die Grenzen kommen aus dem Report. Im Dossier heißt das Dokument anders. */
const alsDossierText = (s: string): string => s.replace("Dieser Report beruht", "Dieser Befund beruht").replace("Der Report ist keine", "Das Dossier ist keine");

const prozent = (n: number): string => ganz(n).replace("-", "");

const FEHLT_TEXT: Record<PreisFehlt, string> = {
  marktwert: "der Marktwert aus der Marktwertschätzung in Teil 1 (ein Mensch aus unserem Team liest ihn dort ab)",
  marktband: "ein hinterlegter Marktvergleich für den Ort der Anzeige",
  wohnflaeche: "die Wohnfläche",
};

function abstandSatz(a: NonNullable<PreisRechnung["anzeige"]>): string {
  const wo = a.abstandProzent === 0 ? "genau beim empfohlenen Angebotspreis" : `${prozent(a.abstandProzent)} % ${a.abstandProzent < 0 ? "unter" : "über"} dem empfohlenen Angebotspreis`;
  const lage = a.lage === "in" ? "innerhalb der Spanne" : a.lage === "unter" ? "unter der Spanne" : "über der Spanne";
  return `Ihr Preis in der Anzeige (${euro(a.preisEur)}) liegt ${wo} und ${lage}.`;
}

/** Die Formel mit eingesetzten Zahlen, damit jede Zahl nachzurechnen ist. */
function formelZeilen(r: PreisRechnung): string[] {
  const p = ganz(r.annahmen.verhandlungspufferProzent);
  const voll = `auf volle ${euro(r.annahmen.rundungEur)} gerundet`;
  if (r.quelle === "pricehubble") {
    return [
      `Angebotspreis: ${euro(r.grundlage.wertEur)} × (1 + ${p} %) = ${euro(r.startpreisEur)}, ${voll}.`,
      `Spanne: ${euro(r.grundlage.untenEur)} × (1 + ${p} %) = ${euro(r.spanneVonEur)} bis ${euro(r.grundlage.obenEur)} × (1 + ${p} %) = ${euro(r.spanneBisEur)}, ${voll}.`,
      `Erwarteter Abschluss: der Marktwert, ${euro(r.abschlussEur)}. Verhandlungsspielraum: ${euro(r.startpreisEur)} − ${euro(r.abschlussEur)} = ${euro(r.spielraumEur)}.`,
      `Der Verhandlungspuffer von ${p} % ist eine Rechenannahme, kein Erfahrungswert für Ihr Haus.`,
    ];
  }
  const m = r.marktband!;
  const f = `${ganz(r.wohnflaeche!.m2)} m²`;
  return [
    `Angebotspreis: ${f} × ${ganz(m.eur_m2_median)} € (mittlerer Wert) = ${euro(r.grundlage.wertEur)}, ${voll}: ${euro(r.startpreisEur)}.`,
    `Spanne: ${f} × ${ganz(m.eur_m2_p25)} € = ${euro(r.grundlage.untenEur)} bis ${f} × ${ganz(m.eur_m2_p75)} € = ${euro(r.grundlage.obenEur)}, ${voll}: ${euro(r.spanneVonEur)} bis ${euro(r.spanneBisEur)}.`,
    `Erwarteter Abschluss: ${euro(r.startpreisEur)} ÷ (1 + ${p} %) = ${euro(r.abschlussEur)}, ${voll}. Verhandlungsspielraum: ${euro(r.spielraumEur)}.`,
    `Der Verhandlungspuffer von ${p} % ist eine Rechenannahme. Das Marktband besteht aus Angebotspreisen, deshalb kommt kein Aufschlag obendrauf.`,
    `Wohnfläche: ${r.wohnflaeche!.herkunft === "verkaeufer" ? "von Ihnen beim Kauf angegeben" : "aus Ihrer Anzeige"}. Marktband: ${m.quelle}, Stand ${m.stand}.`,
  ];
}

/** AK22: empfohlener Angebotspreis mit Spanne, Spielraum und Abstand zur Anzeige. Ohne Grundlage keine Zahl. */
function PreisBaustein(p: { preis: Preisempfehlung }) {
  const r = p.preis;
  return (
    <section class="abschnitt">
      <h2>Preisempfehlung</h2>
      {r.ok ? (
        <>
          <p>
            {r.quelle === "pricehubble"
              ? `Grundlage ist der Marktwert aus der Marktwertschätzung in Teil 1: ${euro(r.grundlage.wertEur)}, Spanne ${euro(r.grundlage.untenEur)} bis ${euro(r.grundlage.obenEur)}. Ein Mensch aus unserem Team hat die Werte dort abgelesen.`
              : `Rechnung aus dem Marktband: Für dieses Dossier liegt keine Marktwertschätzung vor, Teil 1 ist ein Platzhalter. Gerechnet ist deshalb mit den Angebotspreisen vergleichbarer Objekte in ${r.marktband!.ort} je m² mal Ihrer Wohnfläche. Lage, Zustand und Ausstattung Ihres Hauses stecken darin nicht.`}
          </p>
          <div class="kacheln">
            <div class="kachel kachel-haupt">
              <span class="k-name">Empfohlener Angebotspreis</span>
              <span class="k-zahl">{euro(r.startpreisEur)}</span>
              <span class="k-zusatz">
                Spanne {euro(r.spanneVonEur)} bis {euro(r.spanneBisEur)}
              </span>
            </div>
            <div class="kachel">
              <span class="k-name">Verhandlungsspielraum</span>
              <span class="k-zahl">{euro(r.spielraumEur)}</span>
              <span class="k-zusatz">{ganz(r.annahmen.verhandlungspufferProzent)} % auf den erwarteten Abschluss</span>
            </div>
            <div class="kachel">
              <span class="k-name">Erwarteter Abschluss</span>
              <span class="k-zahl">{euro(r.abschlussEur)}</span>
              <span class="k-zusatz">nach der Verhandlung</span>
            </div>
          </div>
          <p>
            <strong>{r.anzeige ? abstandSatz(r.anzeige) : "In der Anzeige steht kein Preis. Ein Abstand zum empfohlenen Angebotspreis lässt sich nicht rechnen."}</strong>
          </p>
          <h3>So ist gerechnet</h3>
          <ul class="grenzen">
            {formelZeilen(r).map((z) => (
              <li>{z}</li>
            ))}
          </ul>
        </>
      ) : (
        <p class="banner">
          Es fehlt: {r.fehlt.map((f) => FEHLT_TEXT[f]).join(" und ")}. Ohne diese Grundlage nennen wir keinen Preis.
        </p>
      )}
      <p class="klein">
        {EHRLICH_PREIS}. Die Empfehlung ersetzt keine Besichtigung durch einen Sachverständigen und ist keine Zusage
        für einen Verkaufspreis.
      </p>
    </section>
  );
}

const unterlageBeleg = (b: UnterlageBeleg | null): string => (b === null ? "" : b.art === "bild" ? `Bild ${b.inhalt}` : `„${b.inhalt}“`);

/** AK23: Was Käufer und Bank sehen wollen, mit dem Stand aus der Anzeige. Nie "vorhanden" ohne Beleg. */
function UnterlagenBaustein(p: { u: UnterlagenListe }) {
  const { u } = p;
  return (
    <section class="abschnitt">
      <h2>Unterlagen-Checkliste</h2>
      <p>
        Diese Unterlagen wollen Käufer und Bank sehen{u.objektart ? ` (Objektart: ${u.objektart})` : ""}. Ihre Anzeige nennt{" "}
        <strong>
          {u.genannt} von {u.zeilen.length}
        </strong>
        . Der Stand zeigt nur, was in der Anzeige steht: „Genannt“ heißt, die Anzeige erwähnt die Unterlage. Ob sie
        vollständig und aktuell bei Ihnen liegt, haben wir nicht gesehen.
      </p>
      {u.objektart === null && <p class="klein">Die Objektart ist unklar. Bei einer Wohnung kommen Teilungserklärung, Protokolle und Hausgeld dazu.</p>}
      <table class="tabelle unterlagen">
        <thead>
          <tr>
            <th scope="col">Unterlage</th>
            <th scope="col">Stand</th>
            <th scope="col">Beleg aus Ihrer Anzeige</th>
          </tr>
        </thead>
        <tbody>
          {u.zeilen.map((z) => (
            <tr>
              <th scope="row">
                <strong>{z.name}</strong>
                <span class="klein u-wofuer">{z.wofuer}</span>
              </th>
              <td>
                <span class={`u-stand u-${z.stand}`}>{STAND_TEXT[z.stand]}</span>
              </td>
              <td class="klein">{unterlageBeleg(z.beleg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const grundBeleg = (b: GrundBeleg): string => (b.art === "eckdaten" ? `Eckdaten der Anzeige: ${b.inhalt}` : `Aus Ihrer Anzeige: „${b.inhalt}“`);

/** AK24: Zielgruppe, Foto-Liste, Besichtigung und die ersten vier Wochen. Alles nach festen Regeln. */
function VermarktungBaustein(p: { plan: Vermarktungsplan; unterlagenOffen: string[] }) {
  const { plan } = p;
  return (
    <section class="abschnitt">
      <div class="kompakt">
      <h2>Vermarktungsplan</h2>
      <p class="klein">Der Plan entsteht nach festen Regeln aus Ihrer Anzeige und dem Befund. Er ersetzt kein Gespräch mit jemandem, der Ihr Haus kennt.</p>

      <h3>Zielgruppe</h3>
      {plan.zielgruppeFehlt ? (
        <p>{plan.zielgruppeFehlt}</p>
      ) : (
        plan.zielgruppen.map((z, i) => (
          <div class="zielgruppe">
            <p>
              <strong>
                {i === 0 ? "Am besten passt: " : "Auch möglich: "}
                {z.name}.
              </strong>{" "}
              {z.sucht}
            </p>
            <ul class="belege">
              {z.gruende.map((g) => (
                <li>
                  {g.text} <span class="klein">{grundBeleg(g.beleg)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      </div>

      <h3>Foto-Liste</h3>
      <p>
        {plan.fotosOhneBilder
          ? "Zu dieser Anzeige lagen keine Bilder vor. Alle Motive sind deshalb offen."
          : "Diese Motive braucht Ihre Anzeige, in dieser Reihenfolge. Der Stand kommt aus der Bildbewertung des Checks."}{" "}
        Wie Sie fehlende Motive selbst aufnehmen, zeigt der Foto-Leitfaden in Teil 3.
      </p>
      <table class="tabelle unterlagen">
        <thead>
          <tr>
            <th scope="col">Motiv</th>
            <th scope="col">Stand</th>
            <th scope="col">Ihre Bilder</th>
          </tr>
        </thead>
        <tbody>
          {plan.fotos.map((f) => (
            <tr>
              <th scope="row">
                <strong>{f.name}</strong>
                <span class="klein u-wofuer">{f.tipp}</span>
              </th>
              <td>
                <span class={`u-stand f-${f.stand}`}>{FOTO_STAND_TEXT[f.stand]}</span>
              </td>
              <td class="klein">{f.bilder.map((b) => `Bild ${b.nummer} (${b.qualitaet}${b.hinweis ? `: ${b.hinweis}` : ""})`).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div class="kompakt">
        <h3>So läuft eine Besichtigung</h3>
        <ol class="schritte">
          {plan.besichtigung.map((s) => (
            <li>{s}</li>
          ))}
        </ol>
        {p.unterlagenOffen.length > 0 && <p class="klein">In die Mappe gehören noch: {p.unterlagenOffen.join(", ")}.</p>}
      </div>
      {plan.besichtigungFragen.length > 0 && (
        <div class="kompakt">
          <p>
            <strong>Darauf sollten Sie eine Antwort haben:</strong>
          </p>
          <ul class="grenzen">
            {plan.besichtigungFragen.map((f) => (
              <li>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <h3>Die ersten vier Wochen</h3>
      <div class="wochen">
        {plan.wochen.map((w) => (
          <div class="woche">
            <p class="ueber">Woche {w.woche}</p>
            <p class="woche-titel">{w.titel}</p>
            <ul>
              {w.punkte.map((x) => (
                <li>{x}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Dokument(p: { titel: string; css: string; children?: Child }) {
  return (
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <title>{p.titel}</title>
        <style dangerouslySetInnerHTML={{ __html: p.css }} />
      </head>
      <body>{p.children}</body>
    </html>
  );
}

function Druckkopf(p: { rechts: string }) {
  return (
    <header class="druckkopf">
      <img class="marke-logo" src={LOGO_DATEN} alt="ImmoBoost" />
      <span>{p.rechts}</span>
    </header>
  );
}

export interface DeckblattProps {
  titel: string | null;
  ort: string | null;
  vermerk: Vermerk;
  /** Stand des Dokuments: der Tag der Freigabe oder, bei der Vorschau, der Tag der Vorschau. */
  standAm: string;
  anhangHerkunft: AnhangHerkunft;
  plan: SeitenPlan;
  /** Das Titelbild der Galerie als data-Adresse. null = ohne Bild. */
  titelbild: { bild: string; ki: boolean } | null;
  /** true = Im Foto-Leitfaden stehen KI-Bilder. Dann sagt das Deckblatt, woran man sie erkennt. */
  mitKiBildern: boolean;
  /** true = Die Bewertung ist die feste Beispielantwort ohne KI-Schlüssel. */
  attrappe: boolean;
  css: string;
}

/**
 * Das eigene Deckblatt des Hausdossiers (AK31). Es ersetzt Seite 1 des PriceHubble-Reports und ist genau
 * eine Seite: Objekt, Datum, Auftritt, der ehrliche Hinweis, der Vermerk zur Freigabe und der Inhalt mit Seitenzahlen.
 */
export function DeckblattDruck(p: DeckblattProps) {
  const nachbau = p.anhangHerkunft === "nachbau";
  return (
    <Dokument titel="ImmoBoost-Hausdossier" css={p.css}>
      <div class={`titelseite${p.titelbild ? "" : " titelseite-ohne-bild"}`}>
        <header class="titel-kopf">
          <img class="marke-logo" src={LOGO_DATEN} alt="ImmoBoost" />
          <span>Hausdossier · Stand {datum(p.standAm)}</span>
        </header>
        {p.titelbild && (
          <div class="titel-bild">
            <img src={p.titelbild.bild} alt="" />
            {p.titelbild.ki && <span class="lf-vermerk">{VERMERK.aufgewertet}</span>}
          </div>
        )}
        <section class="titel-text">
          <p class="ueber">Hausdossier</p>
          <h1>{p.titel ?? "Ihre Immobilie"}</h1>
          {p.ort && <p class="titel-ort">{p.ort}</p>}
          <p class="leitsatz">{MAKLER_ZEILE}.</p>
          <p class="ehrlich-gross">{EHRLICH_DOSSIER}.</p>
          {p.vermerk.art === "offen" ? (
            <p class="vermerk vermerk-offen">
              <strong>Entwurf zur Prüfung.</strong> Noch nicht freigegeben, nicht zur Weitergabe.
            </p>
          ) : (
            <p class="vermerk">
              <strong>Geprüft und freigegeben am {datum(p.vermerk.am)}.</strong> Ein Mensch aus unserem Team hat dieses
              Dossier vor dem Versand geprüft.
            </p>
          )}
        </section>
        <section class="titel-inhalt">
          <h2>Inhalt</h2>
          <table class="inhalt">
            <tbody>
              <tr>
                <th scope="row">
                  <strong>Teil 1: Marktwertschätzung</strong>
                  <span>
                    {nachbau
                      ? "In dieser Demo ein Platzhalter von einer nachgebauten Formularseite, ohne Marktwertschätzung."
                      : "Der Report aus PriceHubble: Objekt, vergleichbare Angebote, Preisentwicklung, Lage und Umfeld."}
                  </span>
                </th>
                <td>{wo(p.plan.marktwert)}</td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Teil 2: Unsere Einschätzung</strong>
                  <span>
                    {BAUSTEINE[0]}, Marktband, Kapitalbindung, Verkaufshindernisse, alle 8 Bereiche, Fragen der
                    Kaufinteressenten, {BAUSTEINE[1]}, {BAUSTEINE[2]}, Annahmen, Grenzen.
                  </span>
                </th>
                <td>{wo(p.plan.befund)}</td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Teil 3: Foto-Leitfaden</strong>
                  <span>Welche Fotos Ihrer Anzeige fehlen und wie Sie sie selbst aufnehmen.</span>
                </th>
                <td>{wo(p.plan.leitfaden)}</td>
              </tr>
            </tbody>
          </table>
          {(p.mitKiBildern || p.titelbild?.ki) && (
            <p class="klein">
              Bilder mit dem Vermerk „{VERMERK.aufgewertet}“ sind Ihre Fotos, nachbearbeitet. Bilder mit dem Vermerk „
              {VERMERK.vorlage}“ sind erzeugte Beispiele und zeigen nicht Ihr Haus.
            </p>
          )}
          {p.attrappe && <p class="banner">Demo ohne KI-Schlüssel: Der Befund beruht auf einer festen Beispielantwort für die Beispiel-Anzeige.</p>}
        </section>
      </div>
    </Dokument>
  );
}

export interface BefundProps {
  b: BefundInhalt;
  /** Woher Teil 1 stammt und auf welchen Seiten er steht. */
  anhang: { herkunft: AnhangHerkunft; seiten: Bereich; letzteSeiteWeg: boolean };
  css: string;
}

/**
 * Teil 2 des Hausdossiers als eigenständiges Druckdokument: Stile stehen im Dokument, nichts wird
 * nachgeladen, kein Skript. Davor stehen Deckblatt und PriceHubble-Report, dahinter der Foto-Leitfaden
 * (src/pdf/zusammen.ts).
 */
export function BefundDruck(p: BefundProps) {
  const { b } = p;
  const r = b.report;
  const m = r.preis.marktband;
  const gesetzt = b.annahmen.filter((z) => z.herkunft === "annahme");
  const leer = b.annahmen.filter((z) => z.herkunft === "leer");
  return (
    <Dokument titel="ImmoBoost-Hausdossier: Unsere Einschätzung" css={p.css}>
      <Druckkopf rechts="Hausdossier · Teil 2" />

      <section class="abschnitt">
        <p class="ueber">Teil 2 · Unsere Einschätzung</p>
        <h1>{MAKLER_ZEILE}</h1>
        <p class={p.anhang.herkunft === "nachbau" ? "banner" : "klein"}>{ANHANG_TEXT[p.anhang.herkunft](p.anhang.seiten, p.anhang.letzteSeiteWeg)}</p>
        <section class="score">
          <ScoreRing score={r.score} />
          <div>
            <p class="ueber">Anzeigen-Score</p>
            <p class="kurzurteil">{r.kurzurteil}</p>
            {b.nachher && (
              <p class="klein">
                Mit der neuen Anzeige („{b.nachher.titel}“): {b.nachher.vorher} → {b.nachher.nachher} von 100 Punkten.
              </p>
            )}
          </div>
        </section>
        <h2>Eckdaten aus Ihrer Anzeige</h2>
        <table class="tabelle">
          <tbody>
            {r.eckdaten.map((z) => (
              <tr>
                <th scope="row">{z.name}</th>
                <td class={z.wert ? "" : "fehlt"}>{z.wert ?? "fehlt in der Anzeige"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {b.vomVerkaeufer.length > 0 && (
          <>
            <h3>Ihre Angaben beim Kauf</h3>
            <p class="klein">Das stand nicht in der Anzeige. Sie haben es beim Kauf des Dossiers selbst eingetragen.</p>
            <table class="tabelle">
              <tbody>
                {b.vomVerkaeufer.map((f) => (
                  <tr>
                    <th scope="row">{f.name}</th>
                    <td>{f.anzeige}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <PreisBaustein preis={b.preis} />
      <section class="abschnitt kompakt">
        <h2>Marktband: Ihr Preis je m² im Vergleich</h2>
        {preisSaetze(r.preis).map((s) => (
          <p>{s}</p>
        ))}
        {m && (
          <>
            <table class="tabelle">
              <tbody>
                <tr>
                  <th scope="row">Unteres Viertel der Angebote bis</th>
                  <td>{ganz(m.eur_m2_p25)} € je m²</td>
                </tr>
                <tr>
                  <th scope="row">Mittlerer Wert</th>
                  <td>{ganz(m.eur_m2_median)} € je m²</td>
                </tr>
                <tr>
                  <th scope="row">Oberes Viertel der Angebote ab</th>
                  <td>{ganz(m.eur_m2_p75)} € je m²</td>
                </tr>
                {r.preis.eurM2 !== null && (
                  <tr>
                    <th scope="row">Ihre Anzeige</th>
                    <td>
                      <strong>{ganz(r.preis.eurM2)} € je m²</strong>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <p class="klein">
              Grundlage: {m.quelle}, Stand {m.stand}. Das sind Angebotspreise, keine Kaufpreise.
            </p>
          </>
        )}
      </section>

      <section class="abschnitt kompakt">
        <h2>Kapitalbindung: was Warten mindestens kostet</h2>
        {b.kapital ? (
          <>
            <p>
              Solange das Haus nicht verkauft ist, liegt der Kaufpreis fest. Gerechnet mit {ganz(b.kapital.prozentPa)} %
              pro Jahr auf Ihren Angebotspreis von {euro(b.kapital.preisEur)} sind das rund{" "}
              <strong>{euro(b.kapital.jahrEur)} im Jahr</strong>, also rund <strong>{euro(b.kapital.monatEur)} je Monat</strong>.
            </p>
            <p class="klein">
              Das ist eine Untergrenze: Laufende Kosten wie Heizung, Versicherung, Grundsteuer und Instandhaltung kommen
              dazu. Der Zinssatz ist eine Rechenannahme, keine Finanzberatung.
            </p>
          </>
        ) : (
          <p>In der Anzeige steht kein Preis. Ohne Preis lässt sich die Kapitalbindung nicht rechnen.</p>
        )}
      </section>

      <section class="abschnitt">
        <h2>{KILLER_TITEL[b.verkaufskiller.length] || "Verkaufshindernisse"}</h2>
        {b.verkaufskiller.length === 0 ? (
          <p>Kein Bereich liegt unter {KILLER_UNTER} Punkten. Ihre Anzeige hat kein großes Verkaufshindernis.</p>
        ) : (
          <>
            <p>Diese Punkte kosten Sie am meisten Anfragen. Mit ihnen fangen Sie an.</p>
            <ol class="hebel">
              {b.verkaufskiller.map((x, i) => (
                <BereichKarte b={x} nummer={i + 1} />
              ))}
            </ol>
          </>
        )}
      </section>

      <section class="abschnitt">
        <h2>Alle 8 Bereiche im Einzelnen</h2>
        <Balkenliste bereiche={r.bereiche} nichtBewertet={r.nichtBewertet} />
        <ul class="hebel hebel-voll">
          {r.bereiche.map((x) => (
            <BereichKarte b={x} ruhig={x.punkte >= KILLER_UNTER} />
          ))}
        </ul>
      </section>

      <section class="abschnitt">
        <h2>Fragen, die Kaufinteressenten stellen werden</h2>
        {r.fragen.length === 0 ? (
          <p>Zu dieser Anzeige gibt es keine Frage, die sich an einer Stelle der Anzeige belegen lässt.</p>
        ) : (
          <ol class="fragen">
            {r.fragen.map((f) => (
              <li>
                <span class="frage">{f.frage}</span>
                <span class="anlass">{belegText(f.beleg)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <UnterlagenBaustein u={b.unterlagen} />
      <VermarktungBaustein plan={b.vermarktung} unterlagenOffen={b.unterlagen.zeilen.filter((z) => z.stand !== "genannt").map((z) => z.name)} />

      <section class="abschnitt">
        <h2>Annahmen in diesem Dossier</h2>
        <p>
          Die Marktwertschätzung braucht mehr Angaben, als in Ihrer Anzeige stehen. Was fehlte, haben wir nicht
          stillschweigend ergänzt: Jede Annahme steht hier mit ihrem Grund. Stimmt eine nicht, ändert sich die
          Schätzung.
        </p>
        {b.hindernisse.length > 0 && (
          <>
            <h3>Von Hand angelegt</h3>
            <ul class="grenzen">
              {b.hindernisse.map((h) => (
                <li>{h}</li>
              ))}
            </ul>
          </>
        )}
        {gesetzt.length > 0 && (
          <>
            <h3>Das nehmen wir an</h3>
            <ul class="annahmen">
              {gesetzt.map((z) => (
                <li>
                  <strong>
                    {z.namen.join(", ")}: {z.anzeige}
                  </strong>{" "}
                  <span class="marke-annahme">Annahme</span>
                  <p>{z.grund}</p>
                </li>
              ))}
            </ul>
          </>
        )}
        {leer.length > 0 && (
          <>
            <h3>Das lassen wir leer</h3>
            <ul class="annahmen">
              {leer.map((z) => (
                <li>
                  <strong>{z.namen.join(", ")}</strong>
                  <p>{z.grund}</p>
                </li>
              ))}
            </ul>
          </>
        )}
        {gesetzt.length === 0 && leer.length === 0 && <p>Dieses Dossier kommt ohne Annahmen aus.</p>}
      </section>

      <section class="abschnitt kompakt">
        <h2>Grenzen dieses Dossiers</h2>
        <ul class="grenzen">
          <li>{EHRLICH_DOSSIER}. Für Gericht, Bank oder Finanzamt brauchen Sie einen Sachverständigen.</li>
          {r.grenzen.map((g) => (
            <li>{alsDossierText(g)}</li>
          ))}
        </ul>
      </section>
    </Dokument>
  );
}

function LeitfadenBild(p: { bild: string; vermerk?: string; alt: string }) {
  return (
    <div class="lf-rahmen">
      <img src={p.bild} alt={p.alt} />
      {p.vermerk && <span class="lf-vermerk">{p.vermerk}</span>}
    </div>
  );
}

/**
 * Teil 3 des Hausdossiers (AK38): erst Vorher und Nachher je aufgewertetem Foto, dann die Motive, die fehlen
 * oder neu aufzunehmen sind, je mit Beispielbild, Vermerk und Anleitung. Ohne KI-Bilder nur die Anleitungen.
 */
export function LeitfadenDruck(p: { l: FotoLeitfaden; css: string }) {
  const { l } = p;
  return (
    <Dokument titel="ImmoBoost-Hausdossier: Foto-Leitfaden" css={p.css}>
      <Druckkopf rechts="Hausdossier · Teil 3" />
      <section class="abschnitt">
        <p class="ueber">Teil 3 · Foto-Leitfaden</p>
        <h1>Bessere Fotos für Ihre Anzeige</h1>
        <p class="kurzurteil">
          {l.motive.length === 0
            ? "Ihre Anzeige zeigt alle Motive der Foto-Liste aus Teil 2. Nachzuholen gibt es nichts."
            : `Diese ${l.motive.length === 1 ? "Aufnahme fehlt" : `${l.motive.length} Aufnahmen fehlen`} Ihrer Anzeige noch oder ${l.motive.length === 1 ? "sollte" : "sollten"} neu entstehen. So nehmen Sie sie selbst auf, mit dem Handy und ohne Zubehör.`}
        </p>
        {l.mitKi && (
          <p class="banner">
            In diesem Teil stehen KI-Bilder, jedes mit Vermerk. „{VERMERK.aufgewertet}“: Ihr eigenes Foto, nachbearbeitet. „
            {VERMERK.vorlage}“: ein erzeugtes Beispiel, das nur zeigt, wie die Aufnahme aussehen soll. „
            {VERMERK.einrichtung}“: Ihr Raum mit Möbeln, die es nicht gibt. Als Foto des Zustands taugen nur Fotos Ihres
            Hauses.
          </p>
        )}
      </section>

      {l.vergleiche.length > 0 && (
        <section class="abschnitt">
          <h2>Vorher und Nachher</h2>
          <p>
            Diese Fotos aus Ihrer Anzeige haben wir heller und klarer gemacht. „{VERMERK_AUFGEHELLT}“ heißt: nur
            Helligkeit und Kontrast, ohne KI. „{VERMERK.aufgewertet}“ heißt: zusätzlich Himmel, Farben, schiefe Linien
            und kleine lose Gegenstände. Am Haus selbst ist nichts hinzugefügt und nichts entfernt. Die neue Fassung
            steht auch in der Galerie von Teil 1.
          </p>
          {l.vergleiche.map((v) => (
            <div class="lf-paar">
              <figure>
                <LeitfadenBild bild={v.vorher} alt={`Foto ${v.nummer} Ihrer Anzeige`} />
                <figcaption>
                  <strong>Vorher.</strong> Foto {v.nummer} Ihrer Anzeige ({v.motiv}).
                </figcaption>
              </figure>
              <figure>
                <LeitfadenBild
                  bild={v.nachher}
                  vermerk={v.nurAufgehellt ? VERMERK_AUFGEHELLT : VERMERK.aufgewertet}
                  alt={`Foto ${v.nummer}, ${v.nurAufgehellt ? VERMERK_AUFGEHELLT : VERMERK.aufgewertet}`}
                />
                <figcaption>
                  <strong>Nachher.</strong> {v.nurAufgehellt ? `${VERMERK_AUFGEHELLT}.` : `${VERMERK.aufgewertet} mit ${v.modell}.`}
                </figcaption>
              </figure>
            </div>
          ))}
        </section>
      )}

      {l.einrichtungen.length > 0 && (
        <section class="abschnitt">
          <h2>Ist und Soll: So könnten Ihre Räume wirken</h2>
          <p>
            Links Ihr Foto, rechts derselbe Raum vom selben Standpunkt mit einem Einrichtungsvorschlag. Die Möbel
            gibt es nicht: Das Bild ist mit KI erstellt und zeigt nur, wie der Raum eingerichtet wirken kann. In Ihre
            Anzeige gehört es nur mit dem Hinweis „Einrichtungsvorschlag“, nie als Foto des Zustands.
          </p>
          {l.einrichtungen.map((v) => (
            <div class="lf-paar">
              <figure>
                <LeitfadenBild bild={v.ist} alt={`Foto ${v.nummer} Ihrer Anzeige`} />
                <figcaption>
                  <strong>Ist.</strong> Foto {v.nummer} Ihrer Anzeige ({v.motiv}).
                </figcaption>
              </figure>
              <figure>
                <LeitfadenBild bild={v.soll} vermerk={VERMERK.einrichtung} alt={`Foto ${v.nummer}, ${VERMERK.einrichtung}`} />
                <figcaption>
                  <strong>Soll.</strong> {VERMERK.einrichtung} ({v.modell}).
                </figcaption>
              </figure>
            </div>
          ))}
        </section>
      )}

      {l.motive.length > 0 && (
        <section class="abschnitt">
          <h2>So nehmen Sie die fehlenden Motive auf</h2>
          {l.motive.map((m) => (
            <article class={`lf-motiv${m.beispiel ? "" : " lf-ohne-bild"}`}>
              {m.beispiel && (
                <figure>
                  <LeitfadenBild bild={m.beispiel.bild} vermerk={VERMERK.vorlage} alt={`Beispielbild ${m.name}`} />
                  <figcaption class="klein">Erzeugt mit {m.beispiel.modell}.</figcaption>
                </figure>
              )}
              <div>
                <h3>
                  {m.name} <span class={`u-stand f-${m.stand}`}>{FOTO_STAND_TEXT[m.stand]}</span>
                </h3>
                <p class="klein">{m.tipp}</p>
                <dl class="lf-anleitung">
                  <dt>Standpunkt</dt>
                  <dd>{m.anleitung.standpunkt}</dd>
                  <dt>Höhe</dt>
                  <dd>{m.anleitung.hoehe}</dd>
                  <dt>Tageszeit</dt>
                  <dd>{m.anleitung.tageszeit}</dd>
                  <dt>Format</dt>
                  <dd>{m.anleitung.format}</dd>
                  <dt>Vorher wegräumen</dt>
                  <dd>{m.anleitung.wegraeumen}</dd>
                </dl>
              </div>
            </article>
          ))}
        </section>
      )}
    </Dokument>
  );
}
