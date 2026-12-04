import { zitatOhnePortal } from "../anzeige/portaltext.js";
import type { Child } from "hono/jsx";
import type { BefundInhalt } from "../dossier/befund.js";
import type { FotoLeitfaden } from "../dossier/foto-leitfaden.js";
import type { ObjektInhalt, RaumStufen } from "../dossier/objekt.js";
import type { GalerieFoto } from "../vorgang/bildwerkstatt.js";
import { VERMERK, VERMERK_AUFGEHELLT } from "../domain/galerie.js";
import { LOGO_DATEN, LOGO_HELL_DATEN } from "../pdf/druck-css.js";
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

/**
 * Was hinter der Wert-Seite folgt. Das Hausdossier tritt als ein Dokument von ImmoBoost auf (ADR 0011):
 * Der Bewertungsdienst, von dem die Marktanalyse stammt, wird im Dossier nicht genannt.
 */
const ANALYSE_TEXT: Record<AnhangHerkunft, (seiten: Bereich) => string> = {
  echt: (b) =>
    `Auf ${wo(b)} folgt die Marktanalyse zu Ihrem Objekt: vergleichbare Angebote, Preisentwicklung, Lage und Umfeld. Sie beruht auf den Angaben Ihrer Anzeige und auf den Annahmen, die in Teil 2 einzeln stehen.`,
  hand: (b) =>
    `Auf ${wo(b)} folgt die Marktanalyse zu Ihrem Objekt: vergleichbare Angebote, Preisentwicklung, Lage und Umfeld. Unser Team hat sie von Hand angelegt. Die Annahmen dazu stehen einzeln in Teil 2.`,
  nachbau: (b) => `Demo: Die Marktanalyse auf ${wo(b)} stammt von einer nachgebauten Formularseite. Sie ist ein Platzhalter ohne Marktwertschätzung.`,
};

/**
 * Texte aus der Feldabbildung (src/ph/felder.ts) nennen den Bewertungsdienst beim Namen. Im Dossier steht dafür
 * „das Bewertungsmodell“: am Satzanfang groß, sonst klein.
 */
export const ohneQuelle = (s: string): string => s.replace(/(^|[.:!?]\s+)PriceHubble\b/g, "$1Das Bewertungsmodell").replace(/\bPriceHubble\b/g, "das Bewertungsmodell");

/** Die Grenzen kommen aus dem Report. Im Dossier heißt das Dokument anders. */
const alsDossierText = (s: string): string => s.replace("Dieser Report beruht", "Dieser Befund beruht").replace("Der Report ist keine", "Das Dossier ist keine");

const prozent = (n: number): string => ganz(n).replace("-", "");

const FEHLT_TEXT: Record<PreisFehlt, string> = {
  marktwert: "der Marktwert aus der Marktwertschätzung (ein Mensch aus unserem Team trägt ihn vor der Freigabe ein)",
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

const anteil = (wert: number, unten: number, oben: number): number => (oben > unten ? Math.min(100, Math.max(0, ((wert - unten) / (oben - unten)) * 100)) : 50);

/** Marktwert groß, daneben die Spanne als Balken: wo der Wert liegt und, wenn bekannt, wo der Preis der Anzeige liegt. */
function WertHeld(p: { r: PreisRechnung; wohnflaecheM2: number | null }) {
  const { r } = p;
  const g = r.grundlage;
  const m2 = p.wohnflaecheM2 ?? r.wohnflaeche?.m2 ?? null;
  const preis = r.anzeige?.preisEur ?? null;
  return (
    <div class="wert-held">
      <div class="wert-zahl">
        <span class="k-name">{r.quelle === "pricehubble" ? "Geschätzter Marktwert" : "Wert nach Marktband"}</span>
        <span class="wert-gross">{euro(g.wertEur)}</span>
        {m2 !== null && m2 > 0 && (
          <span class="k-zusatz">
            {ganz(g.wertEur / m2)} € je m² bei {ganz(m2)} m² Wohnfläche
          </span>
        )}
      </div>
      <div class="wert-spanne">
        <span class="k-name">Preisspanne</span>
        <div class="spanne-bahn">
          <i class="spanne-wert" style={`left:${anteil(g.wertEur, g.untenEur, g.obenEur).toFixed(1)}%`}></i>
          {preis !== null && preis >= g.untenEur && preis <= g.obenEur && <i class="spanne-anzeige" style={`left:${anteil(preis, g.untenEur, g.obenEur).toFixed(1)}%`}></i>}
        </div>
        <div class="spanne-enden">
          <span>
            <strong>{euro(g.untenEur)}</strong> untere Grenze
          </span>
          <span>
            obere Grenze <strong>{euro(g.obenEur)}</strong>
          </span>
        </div>
        <p class="spanne-legende">
          <i class="punkt punkt-wert"></i> Marktwert
          {preis !== null && preis >= g.untenEur && preis <= g.obenEur && (
            <>
              {" "}
              <i class="punkt punkt-anzeige"></i> Ihr Preis in der Anzeige ({euro(preis)})
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/** Der Preis der Anzeige je m² im Marktband. Steht auf der Wert-Seite, kompakt: ein Absatz und vier Kacheln. */
function Marktband(p: { b: Pick<BefundInhalt, "report"> }) {
  const r = p.b.report;
  const m = r.preis.marktband;
  return (
    <>
      <section class="abschnitt kompakt">
        <h2>Marktband: Ihr Preis je m² im Vergleich</h2>
        <p>{preisSaetze(r.preis).join(" ")}</p>
        {m && (
          <>
            <div class="fakten">
              <div class="fakt">
                <span class="k-name">Unteres Viertel bis</span>
                <span class="fakt-wert">{ganz(m.eur_m2_p25)} € je m²</span>
              </div>
              <div class="fakt">
                <span class="k-name">Mittlerer Wert</span>
                <span class="fakt-wert">{ganz(m.eur_m2_median)} € je m²</span>
              </div>
              <div class="fakt">
                <span class="k-name">Oberes Viertel ab</span>
                <span class="fakt-wert">{ganz(m.eur_m2_p75)} € je m²</span>
              </div>
              {r.preis.eurM2 !== null && (
                <div class="fakt fakt-eigen">
                  <span class="k-name">Ihre Anzeige</span>
                  <span class="fakt-wert">{ganz(r.preis.eurM2)} € je m²</span>
                </div>
              )}
            </div>
            <p class="klein">
              Grundlage: {m.quelle}, Stand {m.stand}. Das sind Angebotspreise, keine Kaufpreise.
            </p>
          </>
        )}
      </section>
    </>
  );
}

/** Stufe als Punkte: gefüllt bis zur Stufe, daneben das Wort. Ersetzt die Sterne des Exports. */
function Stufe(p: { s: RaumStufen["qualitaet"] }) {
  if (!p.s) return <span class="klein">keine Angabe</span>;
  return (
    <span class="stufe">
      <span class="stufe-punkte">
        {Array.from({ length: p.s.von }, (_, i) => (
          <i class={i < p.s!.stufe ? "an" : ""}></i>
        ))}
      </span>
      {p.s.wort}
    </span>
  );
}

/**
 * Eigene Seite „Ihr Objekt“ (AK49): Objektangaben, Qualität und Zustand, Beschreibung aus der Anzeige.
 * Sie ersetzt zwei Seiten des Exports. Der Inhalt kommt aus der Eingabe für die Marktwertschätzung und dem Text der Anzeige.
 */
function ObjektSeite(p: { o: ObjektInhalt }) {
  const { o } = p;
  const mitAnnahme = o.angaben.some((a) => a.annahme) || o.raeume.some((r) => r.annahme);
  return (
    <section class="abschnitt neue-seite">
      <p class="ueber">Teil 1 · Ihr Objekt</p>
      <h1>Mit diesen Angaben ist gerechnet</h1>
      {o.angaben.length > 0 && (
        <>
          <h2>Objektangaben</h2>
          <div class="fakten fakten-objekt">
            {o.angaben.map((a) => (
              <div class="fakt">
                <span class="k-name">
                  {a.name}
                  {a.annahme && <span class="marke-annahme">Annahme</span>}
                </span>
                <span class="fakt-wert">{a.wert}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {o.raeume.length > 0 && (
        <div class="kompakt">
          <h2>Qualität und Zustand</h2>
          <table class="tabelle stufen">
            <thead>
              <tr>
                <th scope="col">Bereich</th>
                <th scope="col">Qualität</th>
                <th scope="col">Zustand</th>
              </tr>
            </thead>
            <tbody>
              {o.raeume.map((r) => (
                <tr>
                  <th scope="row">
                    {r.raum}
                    {r.annahme && <span class="marke-annahme">Annahme</span>}
                  </th>
                  <td>
                    <Stufe s={r.qualitaet} />
                  </td>
                  <td>
                    <Stufe s={r.zustand} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mitAnnahme && <p class="klein">„Annahme“ heißt: Die Anzeige sagt dazu nichts. Grund und Folgen jeder Annahme stehen in Teil 2.</p>}
      {(o.text.titel || o.text.angaben.length > 0 || o.text.absaetze.length > 0) && (
        <>
          <h2>Beschreibung aus Ihrer Anzeige</h2>
          <div class="anzeigentext">
            {o.text.titel && <p class="anzeige-titel">{o.text.titel}</p>}
            {o.text.angaben.length > 0 && (
              <dl class="anzeige-angaben">
                {o.text.angaben.map((a) => (
                  <div>
                    <dt>{a.name}</dt>
                    <dd>{a.wert}</dd>
                  </div>
                ))}
              </dl>
            )}
            {o.text.absaetze.map((a) =>
              // Manche Portale liefern Zwischenüberschriften als „# Lage“. Im Dossier stehen sie als Überschrift, ohne das Zeichen.
              /^#+\s/.test(a) ? <p class="anzeige-zwischen">{a.replace(/^#+\s*/, "")}</p> : <p>{a}</p>,
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Eigene Seite „Galerie“ (AK49): alle Fotos der Galerie im selben Format, mit Abstand. Ersetzt die Galerie-Seite des Exports. */
function GalerieSeite(p: { bilder: GalerieFoto[] }) {
  return (
    <section class="abschnitt neue-seite">
      <p class="ueber">Teil 1 · Galerie</p>
      <h1>Die Fotos Ihrer Anzeige</h1>
      <p class="klein">In dieser Reihenfolge, das erste Foto ist das Titelbild. Alle Fotos sind auf dasselbe Format beschnitten.</p>
      <div class="galerie">
        {p.bilder.map((b, i) => (
          <figure>
            <div class="galerie-bild">
              <img src={b.bild} alt={`Foto ${i + 1}: ${b.motiv}`} />
              {b.vermerk && <span class="lf-vermerk">{b.vermerk}</span>}
            </div>
            <figcaption>
              <strong>{i + 1}</strong> {b.motiv}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export interface WertProps {
  /** Eigene Seite „Ihr Objekt“ hinter der Wert-Seite. null = ohne. */
  objekt: ObjektInhalt | null;
  /** Fotos für die eigene Galerie-Seite. Leer = ohne Galerie-Seite. */
  galerie: GalerieFoto[];
  /** Aus dem Befund: Preisempfehlung und Preisvergleich mit dem Marktband. */
  b: Pick<BefundInhalt, "preis" | "report">;
  /** Wohnfläche aus Anzeige oder Angabe des Verkäufers, für den Wert je m². null = unbekannt. */
  wohnflaecheM2: number | null;
  herkunft: AnhangHerkunft;
  /** Die Seiten der Marktanalyse, die auf diese Seite folgen. */
  analyse: Bereich;
  css: string;
}

/**
 * Teil 1 des Hausdossiers, eigene Seite (AK46): Marktwert und Spanne groß, darunter die Preisempfehlung
 * (AK22) mit Spielraum, Abstand zur Anzeige und der Rechnung. Ohne Grundlage keine Zahl.
 */
export function WertDruck(p: WertProps) {
  const r = p.b.preis;
  return (
    <Dokument titel="ImmoBoost-Hausdossier: Marktwert" css={p.css}>
      <section class="abschnitt">
        <p class="ueber">Teil 1 · Marktwert</p>
        <h1>Was Ihre Immobilie wert ist</h1>
        {p.herkunft === "nachbau" && <p class="banner">{ANALYSE_TEXT.nachbau(p.analyse)}</p>}
      </section>
      <section class="abschnitt">
      {r.ok ? (
        <>
          <WertHeld r={r} wohnflaecheM2={p.wohnflaecheM2} />
          <h2>Unsere Preisempfehlung</h2>
          <p>
            {r.quelle === "pricehubble"
              ? "Grundlage ist die Marktwertschätzung für Ihr Objekt. Ein Mensch aus unserem Team hat die Werte vor der Freigabe geprüft."
              : `Rechnung aus dem Marktband: Für dieses Dossier liegt keine Marktwertschätzung vor. Gerechnet ist deshalb mit den Angebotspreisen vergleichbarer Objekte in ${r.marktband!.ort} je m² mal Ihrer Wohnfläche. Lage, Zustand und Ausstattung Ihres Hauses stecken darin nicht.`}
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
      <Marktband b={p.b} />
      {p.herkunft !== "nachbau" && <p class="weiter">{ANALYSE_TEXT[p.herkunft](p.analyse)}</p>}
      {p.objekt && <ObjektSeite o={p.objekt} />}
      {p.galerie.length > 0 && <GalerieSeite bilder={p.galerie} />}
    </Dokument>
  );
}

const unterlageBeleg = (b: UnterlageBeleg | null): string => (b === null ? "" : b.art === "bild" ? `Bild ${b.inhalt}` : zitatOhnePortal(b.inhalt));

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

const grundBeleg = (b: GrundBeleg): string => (b.art === "eckdaten" ? `Eckdaten der Anzeige: ${b.inhalt}` : `Aus Ihrer Anzeige: ${zitatOhnePortal(b.inhalt)}`);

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
      <body class="dossier">{p.children}</body>
    </html>
  );
}

/**
 * Die Vorlage für Kopf und Fußlinie (AK46): eine Seite ohne Inhalt und ohne Hintergrund. Das Zusammenführen
 * legt sie auf jede Seite ab Seite 2, auch auf die Seiten der Marktanalyse. So trägt das ganze Dossier denselben Kopf.
 */
export function RahmenDruck(p: { rechts: string; css: string }) {
  return (
    <Dokument titel="ImmoBoost-Hausdossier" css={p.css}>
      <div class="rahmen-seite">
        <header class="rahmen-kopf">
          <img class="marke-logo" src={LOGO_DATEN} alt="ImmoBoost" />
          <span>{p.rechts}</span>
        </header>
        <div class="rahmen-fuss"></div>
      </div>
    </Dokument>
  );
}

/** Die Eckdaten, die auf dem Deckblatt stehen, wenn die Anzeige sie nennt. */
const DECK_FAKTEN = ["Wohnfläche", "Grundstück", "Zimmer", "Baujahr"];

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
  /** Marktwert und Spanne für die Karte auf dem Bild. Ohne Grundlage steht dort keine Zahl. */
  preis: Preisempfehlung;
  /** Eckdaten der Anzeige. Auf dem Deckblatt stehen bis zu vier davon. */
  eckdaten: { name: string; wert: string | null }[];
  css: string;
}

/**
 * Das Deckblatt des Hausdossiers (AK31, AK46), genau eine Seite: oben das Titelbild über die ganze Breite mit
 * Objekt, Ort und der Karte mit Marktwert und Spanne. Darunter Eckdaten, Auftritt, der ehrliche Hinweis,
 * der Vermerk zur Freigabe und der Inhalt mit Seitenzahlen.
 */
export function DeckblattDruck(p: DeckblattProps) {
  const nachbau = p.anhangHerkunft === "nachbau";
  const r = p.preis;
  const fakten = DECK_FAKTEN.flatMap((name) => p.eckdaten.filter((z) => z.name === name && z.wert));
  return (
    <Dokument titel="ImmoBoost-Hausdossier" css={p.css}>
      <div class={`titelseite${p.titelbild ? "" : " titelseite-ohne-bild"}`}>
        <div class="deck-bild">
          {p.titelbild && <img class="deck-foto" src={p.titelbild.bild} alt="" />}
          <div class="deck-schleier"></div>
          <header class="deck-kopf">
            <img class="marke-logo" src={LOGO_HELL_DATEN} alt="ImmoBoost" />
            <span>Hausdossier · Stand {datum(p.standAm)}</span>
          </header>
          {p.titelbild?.ki && <span class="lf-vermerk">{VERMERK.aufgewertet}</span>}
          <div class="deck-titel">
            <p class="deck-marke">Hausdossier</p>
            <h1>{p.titel ?? "Ihre Immobilie"}</h1>
            {p.ort && <p class="titel-ort">{p.ort}</p>}
          </div>
          {r.ok && (
            <div class="deck-wert">
              <span class="k-name">{r.quelle === "pricehubble" ? "Marktwert" : "Wert nach Marktband"}</span>
              <span class="k-zahl">{euro(r.grundlage.wertEur)}</span>
              <span class="k-zusatz">
                Spanne {euro(r.grundlage.untenEur)} bis {euro(r.grundlage.obenEur)}
              </span>
            </div>
          )}
        </div>
        <div class="deck-unten">
          {fakten.length > 0 && (
            <div class="fakten">
              {fakten.map((z) => (
                <div class="fakt">
                  <span class="k-name">{z.name}</span>
                  <span class="fakt-wert">{z.wert}</span>
                </div>
              ))}
            </div>
          )}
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
        <section class="titel-inhalt">
          <h2>Inhalt</h2>
          <table class="inhalt">
            <tbody>
              <tr>
                <th scope="row">
                  <strong>Teil 1: Marktwert</strong>
                  <span>
                    {nachbau
                      ? "Preisempfehlung aus dem Marktband. Die Marktanalyse ist in dieser Demo ein Platzhalter von einer nachgebauten Formularseite."
                      : `Marktwert, Spanne, ${BAUSTEINE[0]} und Marktband. Ihr Objekt mit Galerie. Dahinter die Marktanalyse: vergleichbare Angebote, Preisentwicklung, Lage und Umfeld.`}
                  </span>
                </th>
                <td>{wo(p.plan.marktwert)}</td>
              </tr>
              <tr>
                <th scope="row">
                  <strong>Teil 2: Unsere Einschätzung</strong>
                  <span>
                    Kapitalbindung, Verkaufshindernisse, alle 8 Bereiche, Fragen der Kaufinteressenten,{" "}
                    {BAUSTEINE[1]}, {BAUSTEINE[2]}, Annahmen, Grenzen.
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
      </div>
    </Dokument>
  );
}

export interface BefundProps {
  b: BefundInhalt;
  css: string;
}

/**
 * Teil 2 des Hausdossiers als eigenständiges Druckdokument: Stile stehen im Dokument, nichts wird
 * nachgeladen, kein Skript. Davor stehen Deckblatt und Teil 1 (Marktwert mit Marktanalyse), dahinter der
 * Foto-Leitfaden (src/pdf/zusammen.ts). Kopf und Fuß legt das Zusammenführen auf jede Seite.
 */
export function BefundDruck(p: BefundProps) {
  const { b } = p;
  const r = b.report;
  const gesetzt = b.annahmen.filter((z) => z.herkunft === "annahme");
  const leer = b.annahmen.filter((z) => z.herkunft === "leer");
  return (
    <Dokument titel="ImmoBoost-Hausdossier: Unsere Einschätzung" css={p.css}>
      <section class="abschnitt">
        <p class="ueber">Teil 2 · Unsere Einschätzung</p>
        <h1>{MAKLER_ZEILE}</h1>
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
        <div class="fakten fakten-voll">
          {r.eckdaten.map((z) => (
            <div class={`fakt${z.wert ? "" : " fakt-fehlt"}`}>
              <span class="k-name">{z.name}</span>
              <span class="fakt-wert">{z.wert ?? "fehlt in der Anzeige"}</span>
            </div>
          ))}
        </div>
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
                <li>{ohneQuelle(h)}</li>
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
                  <p>{ohneQuelle(z.grund)}</p>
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
                  <p>{ohneQuelle(z.grund)}</p>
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
            steht auch in der Marktanalyse in Teil 1.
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
          <div class="lf-liste">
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
          </div>
        </section>
      )}
    </Dokument>
  );
}
