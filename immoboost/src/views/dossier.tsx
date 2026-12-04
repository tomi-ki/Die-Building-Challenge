import { istMindestens, type Zustand } from "../domain/zustand.js";
import { TIPPFEHLER_AB_PROZENT, weichtStarkAb } from "../domain/preisempfehlung.js";
import { annahmenListe, type DossierEingabe, type Herkunft, type NachtragFeld } from "../ph/felder.js";
import type { PhGrund } from "../ph/treiber.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import type { Konto } from "../konto/anmeldung.js";
import { MARKTWERT_AUS_PDF, PREIS_DOSSIER_EUR, VERKAEUFER_ABBRUCH, type DossierAnsicht, type DossierZeile, type ExportZiel, type LaufAnsicht } from "../vorgang/dossier.js";
import type { DossierStand } from "../vorgang/stand.js";
import { DossierLauf } from "./fortschritt.js";
import { MAX_GRUND, MIN_GRUND, type PruefungAnsicht } from "../vorgang/freigabe.js";
import type { WeitergabeAnsicht } from "../vorgang/weitergabe.js";
import { BAUSTEINE, EHRLICH_DOSSIER, MAKLER_ZEILE } from "./hausdossier.js";
import { KontoLeiste } from "./konto.js";
import { datum, datumZeit, euro, Seite } from "./layout.js";
import { WeitergabeKarte } from "./makler.js";
import { Stufen, Zoom } from "./teile.js";

const EHRLICH = `${EHRLICH_DOSSIER}.`;

const HERKUNFT_TEXT: Record<Herkunft, string> = {
  anzeige: "aus der Anzeige",
  foto: "aus den Fotos",
  verkaeufer: "Ihre Angabe",
  annahme: "Annahme",
  leer: "bleibt leer",
};

const ZUSTAND_TEXT: Partial<Record<Zustand, string>> = {
  dossier_bezahlt: "wartet auf die Bildwerkstatt",
  bilder_fertig: "Bilder fertig, Lauf steht aus",
  ph_laeuft: "Lauf läuft",
  mensch_uebernimmt: "Mensch übernimmt",
  dossier_entwurf: "Entwurf, wartet auf Freigabe",
  freigegeben: "freigegeben",
  gesendet: "gesendet",
};

const STAND_KLASSE: Partial<Record<Zustand, string>> = {
  dossier_bezahlt: "status-offen",
  bilder_fertig: "status-offen",
  ph_laeuft: "status-offen",
  mensch_uebernimmt: "status-schlecht",
  dossier_entwurf: "status-offen",
  freigegeben: "status-gut",
  gesendet: "status-gut",
};

export const GRUND_TEXT: Record<PhGrund, string> = {
  angaben_fehlen: "In der Anzeige fehlen Pflichtangaben. Der Lauf ist nicht gestartet.",
  tageslimit: "Die Höchstzahl der Läufe für heute ist erreicht.",
  browser: "Der Browser für den Lauf startet nicht. Abhilfe: npm run einrichten",
  anmeldung: "Niemand hat sich rechtzeitig bei PriceHubble angemeldet.",
  sperre: "PriceHubble zeigt eine Sicherheitsabfrage oder Sperre. Das Skript umgeht sie nicht.",
  formular: "Das Formular ließ sich nicht ausfüllen.",
  adresse: "PriceHubble nimmt die Adresse nicht an.",
  trockenlauf: "Probelauf: Das Formular ist ausgefüllt, angelegt wurde nichts.",
  anlegen: "PriceHubble hat das Dossier nicht angelegt.",
  abgelehnt: "PriceHubble hat das Formular zurückgewiesen. Angelegt wurde nichts, ein neuer Lauf ist möglich.",
  fremdes_dossier: "Die Seite war nicht das eigene Dossier. Das Skript hat sie nicht angefasst.",
  export: "Der Export als PDF ist gescheitert.",
  abgebrochen: "Der Server wurde während des Laufs beendet.",
  zeit: "Der Lauf hat zu lange gedauert und wurde beendet.",
  doppelt: "Im Dash liegt wahrscheinlich schon ein Dossier aus einem früheren Lauf. Ein neuer Lauf würde ein zweites anlegen.",
  fehler: "Unerwarteter Fehler im Lauf.",
};

const NACHBAU_HINWEIS =
  "Demo: Der Lauf geht an eine nachgebaute Formularseite, nicht an PriceHubble. Das PDF daraus ist ein Platzhalter ohne Marktwertschätzung.";

/** Annahmen und bewusst leere Felder, so wie sie später im Dossier stehen. */
function Annahmen(p: { e: DossierEingabe }) {
  const liste = annahmenListe(p.e);
  const gesetzt = liste.filter((z) => z.herkunft === "annahme");
  const leer = liste.filter((z) => z.herkunft === "leer");
  return (
    <>
      {gesetzt.length > 0 && (
        <>
          <h3>Das nehmen wir an</h3>
          <ul class="annahmen">
            {gesetzt.map((z) => (
              <li>
                <strong>
                  {z.namen.join(", ")}: {z.anzeige}
                </strong>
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
    </>
  );
}

function Hindernisse(p: { e: DossierEingabe }) {
  if (p.e.hindernisse.length === 0) return null;
  return (
    <div class="meldung" role="note">
      <p>
        <strong>Dieses Dossier legt ein Mensch von Hand an.</strong> Der Grund:
      </p>
      <ul>
        {p.e.hindernisse.map((h) => (
          <li>{h}</li>
        ))}
      </ul>
    </div>
  );
}

const ECHT_HINWEIS =
  "Achtung, echter Lauf: Der Kauf legt ein Dossier im echten PriceHubble-Dash an. Der Konto-Inhaber muss am Rechner sein und sich im Fenster selbst anmelden.";

/** Ein Feld für eine Angabe des Verkäufers, mit Hilfe und der Meldung, wenn die Eingabe nicht stimmt. */
function NachtragFeldZeile(p: { name: NachtragFeld; titel: string; hilfe: string; wert: string; fehler?: string; pflicht?: boolean; beispiel?: string; ziffern?: boolean; auto?: string }) {
  return (
    <>
      <label for={p.name}>{p.titel}</label>
      <p class="hilfe">{p.hilfe}</p>
      <input
        type="text"
        id={p.name}
        name={p.name}
        value={p.wert}
        maxlength={80}
        required={p.pflicht}
        inputmode={p.ziffern ? "decimal" : undefined}
        autocomplete={p.auto ?? "off"}
        placeholder={p.beispiel}
        aria-invalid={p.fehler ? "true" : undefined}
      />
      {p.fehler && (
        <p class="meldung" role="alert">
          {p.fehler}
        </p>
      )}
    </>
  );
}

export function DossierAngebot(p: {
  v: VorgangAnsicht;
  token: string;
  /** Die Eingabe ohne Angaben des Verkäufers: Sie zeigt, was in der Anzeige fehlt. */
  e: DossierEingabe;
  /** Was der Verkäufer schon eingetragen hat (nach einer Meldung bleibt es stehen). */
  werte?: Partial<Record<NachtragFeld, string>>;
  fehler?: Partial<Record<NachtragFeld, string>>;
  /** false = Der Lauf geht an das echte Dash. Dann warnt die Seite vor dem Kauf. */
  nachbau: boolean;
  meldung?: string;
}) {
  const { v, e } = p;
  const werte = p.werte ?? {};
  const fehler = p.fehler ?? {};
  const fehlt = e.fehlt ?? [];
  const strassePflicht = fehlt.includes("strasse");
  // Lücken, die der Verkäufer nicht schließen kann (Mehrfamilienhaus): Dann legt ein Mensch das Dossier an.
  const nurMensch = e.hindernisse.length > fehlt.length;
  const fragtNach = fehlt.some((k) => k !== "strasse");
  const ausAnzeige = e.felder.filter((f) => f.herkunft === "anzeige" && f.feld !== "beschreibung");
  return (
    <Seite titel="ImmoBoost: Ihr Hausdossier">
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="dossier" />
        <section class="held">
          <span class="hand">Unser Angebot</span>
          <h1>Ihr Hausdossier für {euro(PREIS_DOSSIER_EUR)}</h1>
          <p class="vorspann">
            {MAKLER_ZEILE}: ein Dokument für Ihr Haus mit Preisempfehlung, Unterlagen-Checkliste, Vermarktungsplan und
            einer Marktwertschätzung mit Vergleichsangeboten. Ein Mensch prüft es, bevor es zu Ihnen geht.
          </p>
        </section>

        <section class="karte">
          <h2 class="ohne-abstand">Das bekommen Sie</h2>
          <ul class="haken-liste">
            <li>{BAUSTEINE[0]}: Angebotspreis mit Spanne, Verhandlungsspielraum und Abstand zu Ihrem heutigen Preis</li>
            <li>{BAUSTEINE[1]}: was Käufer und Bank sehen wollen, und was Ihre Anzeige davon schon nennt</li>
            <li>{BAUSTEINE[2]}: Zielgruppe, Foto-Liste, Ablauf einer Besichtigung, Zeitplan für vier Wochen</li>
            <li>Befund in allen 8 Bereichen mit den größten Verkaufshindernissen</li>
            <li>Marktwertschätzung mit vergleichbaren Angeboten aus Ihrer Gegend</li>
            <li>Fragen, die Kaufinteressenten stellen werden</li>
            <li>Liste aller Annahmen, offen ausgewiesen</li>
            <li>Prüfung durch einen Menschen vor dem Versand</li>
          </ul>
        </section>

        <section>
          <h2>Damit rechnen wir</h2>
          <p>
            Die Schätzung braucht mehr Angaben, als in Ihrer Anzeige stehen. Was fehlt, erfinden wir nicht
            stillschweigend: Jede Annahme steht mit Grund im Dossier.
          </p>
          {nurMensch && <Hindernisse e={e} />}
          <h3>Das steht in Ihrer Anzeige</h3>
          <table class="tabelle">
            <tbody>
              {ausAnzeige.map((f) => (
                <tr>
                  <th scope="row">{f.name}</th>
                  <td>{f.anzeige}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Annahmen e={e} />
        </section>

        <section class="karte angebot">
          {!p.nachbau && (
            <p class="meldung" role="note">
              {ECHT_HINWEIS}
            </p>
          )}
          <form class="formular" method="post" action={`/v/${v.id}/dossier-kaufen`} data-wartet>
            <input type="hidden" name="_t" value={p.token} />
            {fragtNach && (
              <>
                <h2 class="ohne-abstand">Das fehlt in Ihrer Anzeige</h2>
                <p>
                  Diese Angaben stehen nicht in Ihrer Anzeige. Bitte tragen Sie sie ein: Wir raten sie nicht. Im Dossier
                  steht, dass sie von Ihnen stammen. Bleibt ein Feld leer, kann die Schätzung nicht automatisch laufen.
                  Dann übernimmt ein Mensch aus unserem Team.
                </p>
              </>
            )}
            {fehlt.includes("typ") && (
              <>
                <label for="objektart">Objektart</label>
                <p class="hilfe">Die Anzeige sagt nicht eindeutig, ob es ein Haus oder eine Wohnung ist.</p>
                <select id="objektart" name="objektart">
                  <option value="">Bitte wählen</option>
                  <option value="Haus" selected={werte.objektart === "Haus"}>
                    Haus
                  </option>
                  <option value="Wohnung" selected={werte.objektart === "Wohnung"}>
                    Wohnung
                  </option>
                </select>
                {fehler.objektart && (
                  <p class="meldung" role="alert">
                    {fehler.objektart}
                  </p>
                )}
              </>
            )}
            {fehlt.includes("baujahr") && (
              <NachtragFeldZeile name="baujahr" titel="Baujahr" hilfe="Das Jahr, in dem das Haus fertig wurde." wert={werte.baujahr ?? ""} fehler={fehler.baujahr} beispiel="z. B. 1978" ziffern />
            )}
            {fehlt.includes("wohnflaeche_m2") && (
              <NachtragFeldZeile name="wohnflaeche" titel="Wohnfläche in m²" hilfe="Ohne Keller, Garage und Dachboden." wert={werte.wohnflaeche ?? ""} fehler={fehler.wohnflaeche} beispiel="z. B. 140" ziffern />
            )}
            {fehlt.includes("grundstueck_m2") && (
              <NachtragFeldZeile name="grundstueck" titel="Grundstücksfläche in m²" hilfe="Die Fläche steht im Grundbuch und im Kaufvertrag." wert={werte.grundstueck ?? ""} fehler={fehler.grundstueck} beispiel="z. B. 620" ziffern />
            )}
            {fehlt.includes("ort") && (
              <>
                <NachtragFeldZeile name="plz" titel="Postleitzahl" hilfe="Die Anzeige nennt keine vollständige Ortsangabe." wert={werte.plz ?? ""} fehler={fehler.plz} pflicht beispiel="z. B. 99089" ziffern auto="postal-code" />
                <NachtragFeldZeile name="ort" titel="Ort" hilfe="Stadt oder Gemeinde." wert={werte.ort ?? ""} fehler={fehler.ort} pflicht beispiel="z. B. Erfurt" auto="address-level2" />
              </>
            )}
            <NachtragFeldZeile
              name="strasse"
              titel={strassePflicht ? "Straße und Hausnummer (Pflicht)" : "Straße und Hausnummer (freiwillig)"}
              hilfe={
                strassePflicht
                  ? "Die Lage bestimmt den Wert am stärksten. Für Ihre Postleitzahl haben wir keine Näherung hinterlegt, und wir raten keine Adresse. Ohne Straße und Hausnummer gibt es deshalb keine Schätzung."
                  : "Die Lage bestimmt den Wert am stärksten. Mit Ihrer Adresse wird die Schätzung genauer. Ohne sie rechnen wir mit einer Näherung und schreiben das ins Dossier."
              }
              wert={werte.strasse ?? ""}
              fehler={fehler.strasse}
              pflicht={strassePflicht}
              beispiel="z. B. Am Hang 12"
              auto="street-address"
            />
            {p.meldung && (
              <p class="meldung" role="alert">
                {p.meldung}
              </p>
            )}
            <button type="submit" class="haupt">
              Für {euro(PREIS_DOSSIER_EUR)} kaufen
            </button>
            <p class="hilfe mitte">Demo: Der Knopf simuliert die Zahlung. Es wird kein Geld abgebucht.</p>
          </form>
        </section>

        <p class="ehrlich">{EHRLICH}</p>
        <p class="mitte">
          <a href={`/v/${v.id}/expose`}>Zurück zum Musterexposé</a>
        </p>
      </main>
    </Seite>
  );
}

/** Die Seite des Verkäufers nach dem Kauf: Stand des Dossiers ohne technische Einzelheiten. */
export function DossierStatus(p: {
  v: VorgangAnsicht;
  dossier: DossierAnsicht;
  /** Stand des neuesten Laufs für die Anzeige der Schritte. null, solange noch keiner begonnen hat. */
  stand: DossierStand | null;
  nachbau: boolean;
  token: string;
  /** null = Kein Makler hat ImmoBoost empfohlen. Dann gibt es keine Frage nach der Weitergabe. */
  weitergabe: WeitergabeAnsicht | null;
  meldung?: string;
  /** Meldung zum Lauf selbst, zum Beispiel wenn Abbrechen nicht mehr ging. */
  laufMeldung?: string;
}) {
  const { v, dossier, stand } = p;
  const arbeitet = v.zustand === "dossier_bezahlt" || v.zustand === "bilder_fertig" || v.zustand === "ph_laeuft";
  // AK32: Solange ein Mensch an den Fotos arbeitet, läuft kein Lauf. Die Seite verspricht dann keine Zeit.
  const bildwerkstatt = v.zustand === "dossier_bezahlt";
  // Läuft der Lauf, holt das Skript den Stand selbst. Ohne Skript und beim Warten auf den Start lädt die Seite sich neu.
  const mitSkript = arbeitet && stand?.status === "laeuft" && !stand.wartet;
  const selbstAbgebrochen = v.zustand === "mensch_uebernimmt" && v.fehler === VERKAEUFER_ABBRUCH;
  const inPruefung = v.zustand === "dossier_entwurf";
  // Erst die Freigabe durch einen Menschen macht das Dossier für den Verkäufer sichtbar.
  const fertig = istMindestens(v.zustand, "freigegeben") && dossier.freigabeAm !== null;
  const zurueck = v.zustand === "mensch_uebernimmt" && v.fehler === "zurueckgewiesen";
  const uebernimmt = v.zustand === "mensch_uebernimmt" && !zurueck && !selbstAbgebrochen;
  return (
    <Seite
      titel="ImmoBoost: Ihr Hausdossier"
      neuLadenSek={arbeitet && !mitSkript ? (bildwerkstatt ? 10 : 3) : undefined}
      neuLadenOhneSkript={mitSkript ? 3 : undefined}
      warte={mitSkript ? { text: "Wird abgebrochen …", dauer: "Das dauert nur einen Moment." } : undefined}
    >
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="dossier" />
        <section class="held">
          <span class="hand">Ihr Hausdossier</span>
          {arbeitet && <h1>{bildwerkstatt ? "Wir bereiten Ihre Fotos auf" : "Ihr Hausdossier wird erstellt"}</h1>}
          {uebernimmt && <h1>Ein Mensch aus unserem Team übernimmt</h1>}
          {selbstAbgebrochen && <h1>Sie haben die Erstellung abgebrochen</h1>}
          {zurueck && <h1>Wir überarbeiten Ihr Hausdossier</h1>}
          {inPruefung && <h1>Ihr Hausdossier liegt zur Prüfung bei uns</h1>}
          {fertig && <h1>Ihr Hausdossier ist fertig</h1>}
          <p class="vorspann">
            {arbeitet &&
              (bildwerkstatt
                ? "Bevor wir den Marktwert schätzen lassen, sieht ein Mensch aus unserem Team Ihre Fotos durch und bereitet sie auf. Das ist Handarbeit, deshalb nennen wir dafür keine Zeit. Danach sehen Sie hier jeden weiteren Schritt."
                : "Wir tragen die Angaben aus Ihrer Anzeige zusammen und lassen den Marktwert schätzen. Sie sehen hier jeden Schritt. Die Seite können Sie offen lassen oder später wieder aufrufen.")}
            {uebernimmt &&
              "Die automatische Erstellung ist an einer Stelle nicht weitergekommen. Sie müssen nichts tun: Wir erstellen Ihr Dossier von Hand."}
            {selbstAbgebrochen &&
              "Bei PriceHubble ist nichts angelegt. Ihr Hausdossier bleibt bezahlt. Sie können die Erstellung jederzeit neu starten."}
            {zurueck &&
              "Bei der Prüfung ist unserem Team etwas aufgefallen. Wir bessern nach, bevor das Dossier zu Ihnen geht. Sie müssen nichts tun."}
            {inPruefung && "Kein Dossier geht ohne Prüfung durch einen Menschen raus. Sie bekommen es per E-Mail, sobald es freigegeben ist."}
            {fertig && `Ein Mensch aus unserem Team hat es am ${datum(dossier.freigabeAm!)} geprüft und freigegeben.`}
          </p>
          {fertig && (
            <p>
              <a class="knopf" href={`/v/${v.id}/hausdossier.pdf`}>
                Hausdossier als PDF öffnen
              </a>
            </p>
          )}
          {p.nachbau && (
            <p class="banner" role="note">
              {NACHBAU_HINWEIS}
            </p>
          )}
        </section>

        <section class="karte">
          <p class="hinweisbox">Zahlung erhalten (simuliert): {euro(PREIS_DOSSIER_EUR)}.</p>
          {p.laufMeldung && (
            <p class="meldung" role="alert">
              {p.laufMeldung}
            </p>
          )}
          {selbstAbgebrochen && (
            <form method="post" action={`/v/${v.id}/dossier-starten`} data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <button type="submit" class="haupt">
                Erstellung neu starten
              </button>
              <p class="hilfe mitte">Bezahlt haben Sie nur einmal.</p>
            </form>
          )}
          {stand && !selbstAbgebrochen && (
            <>
              <h2>Stand</h2>
              <DossierLauf id={v.id} stand={stand} token={p.token} />
            </>
          )}
        </section>

        <section>
          <h2>Damit rechnen wir</h2>
          <p>{fertig ? "Diese Liste steht auch in Ihrem Dossier." : "Diese Liste steht später auch in Ihrem Dossier."}</p>
          <Hindernisse e={dossier.eingabe} />
          <Annahmen e={dossier.eingabe} />
        </section>

        {p.weitergabe && <WeitergabeKarte id={v.id} w={p.weitergabe} token={p.token} zurueck="dossier" meldung={p.meldung} />}

        <p class="ehrlich">{EHRLICH}</p>
        <p class="mitte">
          <a href={`/v/${v.id}/anzeige`}>Zurück zur neuen Anzeige</a> · <a href={`/pruefer/${v.id}`}>Ansicht des Prüfers (Demo)</a>
        </p>
      </main>
    </Seite>
  );
}

const PRUEFER_HINWEIS = "Ansicht des Prüfers. Kein Hausdossier geht ohne Freigabe durch einen Menschen an den Verkäufer.";

export function PrueferListe(p: { zeilen: DossierZeile[]; nachbau: boolean; konto: Konto; token: string }) {
  const offen = p.zeilen.filter((z) => z.zustand === "dossier_entwurf").length;
  const bilder = p.zeilen.filter((z) => z.zustand === "dossier_bezahlt").length;
  return (
    <Seite titel="ImmoBoost: Hausdossiers prüfen" art="nuechtern">
      <main class="blatt">
        <KontoLeiste konto={p.konto} token={p.token} />
        <section class="held">
          <p class="ueber">Prüfer</p>
          <h1>Hausdossiers</h1>
          <p class="vorspann">
            {offen === 0 ? "Kein Entwurf wartet auf Freigabe." : `${offen} ${offen === 1 ? "Entwurf wartet" : "Entwürfe warten"} auf Freigabe.`}
            {bilder > 0 ? ` ${bilder} ${bilder === 1 ? "Dossier wartet" : "Dossiers warten"} auf die Bildwerkstatt.` : ""}
          </p>
          <p class="banner banner-leise" role="note">
            {PRUEFER_HINWEIS}
          </p>
          {p.nachbau && (
            <p class="banner" role="note">
              {NACHBAU_HINWEIS}
            </p>
          )}
        </section>
        {p.zeilen.length === 0 ? (
          <p class="leer">Noch kein Hausdossier bezahlt.</p>
        ) : (
          <table class="liste">
            <thead>
              <tr>
                <th scope="col">Objekt</th>
                <th scope="col">Dossier</th>
                <th scope="col">Ort</th>
                <th scope="col">Stand</th>
                <th scope="col" class="zahl">
                  Läufe
                </th>
                <th scope="col">Bezahlt am</th>
              </tr>
            </thead>
            <tbody>
              {p.zeilen.map((z) => (
                <tr>
                  <th scope="row">
                    <a href={`/pruefer/${z.id}`}>{z.objekt ?? z.titel}</a>
                  </th>
                  <td data-spalte="Dossier">{z.titel}</td>
                  <td data-spalte="Ort">{z.ort ?? "Ort unbekannt"}</td>
                  <td data-spalte="Stand">
                    <span class={`status ${STAND_KLASSE[z.zustand] ?? ""}`}>{ZUSTAND_TEXT[z.zustand] ?? z.zustand}</span>
                  </td>
                  <td data-spalte="Läufe" class="zahl">
                    {z.laeufe}
                  </td>
                  <td data-spalte="Bezahlt am">{datumZeit(z.erstelltAm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </Seite>
  );
}

function Lauf(p: { id: string; l: LaufAnsicht }) {
  const { l } = p;
  return (
    <article class="karte lauf">
      <h3>
        Lauf {l.id} · {l.ziel === "echt" ? "PriceHubble" : "nachgebaute Seite"} ·{" "}
        {l.status === "fertig" ? "fertig" : l.status === "laeuft" ? "läuft" : "Mensch übernimmt"}
      </h3>
      <p class="klein">
        Start {datumZeit(l.gestartetAm)}
        {l.beendetAm ? ` · Ende ${datumZeit(l.beendetAm)}` : ""}
      </p>
      {l.grund && (
        <p class="meldung" role="note">
          <strong>{GRUND_TEXT[l.grund]}</strong> {l.detail}
        </p>
      )}
      {!l.grund && l.detail && <p class="hinweisbox">Hinweise aus dem Lauf: {l.detail}</p>}
      {l.dashUrl && (
        <p>
          Dossier im Dash: <a href={l.dashUrl} rel="noreferrer">{l.dashUrl}</a>
        </p>
      )}
      {l.schritte.length > 0 && (
        <ol class="protokoll">
          {l.schritte.map((s) => (
            <li class={s.ok ? "ok" : "offen"}>
              <div>
                <strong>{s.name}</strong> <span class="klein">{datumZeit(s.zeit)}</span>
                <p>{s.text}</p>
              </div>
              {s.screenshot ? (
                <Zoom src={`/pruefer/${p.id}/lauf/${l.id}/${s.screenshot}`} titel={`Screenshot: ${s.name}`} gruppe={`lauf-${l.id}`}>
                  <img src={`/pruefer/${p.id}/lauf/${l.id}/${s.screenshot}`} alt={`Screenshot ${s.name}`} loading="lazy" width="200" />
                </Zoom>
              ) : (
                <span class="klein">kein Bild</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/** AK15: Vorschau, Annahmenliste und der Knopf "Freigeben und senden". Dazu der Weg zurück und der Verlauf. */
function Freigabe(p: { v: VorgangAnsicht; dossier: DossierAnsicht; pruefungen: PruefungAnsicht[]; token: string; brauchtMarktwert: boolean }) {
  const { v, dossier } = p;
  const mw = dossier.marktwert;
  const mwFehlt = p.brauchtMarktwert && !mw;
  const ls = dossier.letzteSeite;
  const lsFehlt = p.brauchtMarktwert && !ls;
  const entwurf = v.zustand === "dossier_entwurf";
  const freigegeben = istMindestens(v.zustand, "freigegeben") && dossier.freigabeAm !== null;
  if (!entwurf && !freigegeben && p.pruefungen.length === 0) return null;
  return (
    <section class="karte angebot" id="freigabe">
      <h2 class="ohne-abstand">Freigabe</h2>
      {entwurf && (
        <>
          <p>
            Bitte die Vorschau lesen und die Annahmen prüfen. Erst mit Ihrer Freigabe bekommt der Verkäufer das Dossier,
            per E-Mail und auf seiner Seite.
          </p>
          <p>
            <a class="knopf leise" href={`/pruefer/${v.id}/hausdossier.pdf`} target="_blank" rel="noopener">
              Vorschau des Hausdossiers öffnen
            </a>
          </p>
          {p.brauchtMarktwert ? (
            <form class="formular" method="post" action={`/pruefer/${v.id}/marktwert`}>
              <input type="hidden" name="_t" value={p.token} />
              <h3>Werte aus dem PriceHubble-PDF</h3>
              <p class="hilfe">
                Die App liest Marktwert, untere und obere Grenze selbst aus dem PriceHubble-PDF (Seite „Preisstrategie“).
                Bitte mit der Vorschau vergleichen. Zum Ändern die Felder überschreiben und speichern. Daraus rechnet das
                Dossier die Preisempfehlung. Kommt ein neues PDF, liest die App neu.
              </p>
              <label for="mw-wert">Marktwert in €</label>
              <input type="text" id="mw-wert" name="wert" inputmode="numeric" required maxlength={14} value={mw ? String(mw.wertEur) : ""} placeholder="z. B. 512.000" />
              <label for="mw-unten">Untere Grenze in €</label>
              <input type="text" id="mw-unten" name="unten" inputmode="numeric" required maxlength={14} value={mw ? String(mw.untenEur) : ""} placeholder="z. B. 470.000" />
              <label for="mw-oben">Obere Grenze in €</label>
              <input type="text" id="mw-oben" name="oben" inputmode="numeric" required maxlength={14} value={mw ? String(mw.obenEur) : ""} placeholder="z. B. 548.000" />
              <button type="submit" class="leise">
                Werte speichern
              </button>
              {mw ? (
                <p class="hinweisbox" role="status">
                  {mw.durch === MARKTWERT_AUS_PDF ? `Aus dem PDF gelesen am ${datumZeit(mw.am)}` : `Von Hand eingetragen am ${datumZeit(mw.am)} durch ${mw.durch}`}:{" "}
                  {euro(mw.wertEur)}, Spanne {euro(mw.untenEur)} bis {euro(mw.obenEur)}. Bitte die Vorschau danach noch einmal öffnen.
                </p>
              ) : (
                <p class="meldung" role="note">
                  Noch keine Werte. Unten „Werte neu aus dem PDF lesen“ wählen oder die drei Werte von Hand eintragen. Ohne sie
                  gibt es keine Freigabe.
                </p>
              )}
              {mw && weichtStarkAb(mw.wertEur, v.eckdaten?.preis_eur) && (
                <p class="meldung" role="note">
                  Der Marktwert weicht um mehr als {TIPPFEHLER_AB_PROZENT} % vom Preis der Anzeige ab ({euro(v.eckdaten!.preis_eur!)}). Bitte einen
                  Tippfehler ausschließen.
                </p>
              )}
            </form>
          ) : (
            <p class="hinweisbox">
              Teil 1 ist ein Platzhalter der nachgebauten Seite, ohne Marktwert. Die Preisempfehlung rechnet deshalb aus dem
              Marktband und sagt das im Dossier.
            </p>
          )}
          {p.brauchtMarktwert && (
            <form method="post" action={`/pruefer/${v.id}/marktwert-lesen`} data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <button type="submit" class="textknopf">
                Werte neu aus dem PDF lesen
              </button>
            </form>
          )}
          {p.brauchtMarktwert && (
            <form class="formular" method="post" action={`/pruefer/${v.id}/letzte-seite`}>
              <input type="hidden" name="_t" value={p.token} />
              <h3>Letzte Seite des PriceHubble-Reports</h3>
              <p class="hilfe">
                Pflicht vor der Freigabe. Seite 1 des Reports ersetzt unser Deckblatt. Im Export vom 03.12.2026 war die letzte
                Seite die Seite „Preisstrategie“ mit dem Ansprechpartner des Kontos (Name, Telefon, E-Mail). Bitte das
                PriceHubble-PDF öffnen und die letzte Seite ansehen. Der Code erkennt die Seite nicht, er zählt nur.
                Steht ein Ansprechpartner auf einer anderen Seite als der ersten oder der letzten: nicht freigeben,
                sondern zurückweisen.
              </p>
              <label class="haken">
                <input type="radio" name="wahl" value="entfernen" required checked={ls?.wahl === "entfernen"} />
                <span>Letzte Seite entfernen: Dort steht der Ansprechpartner des Kontos. Unsere Preisempfehlung steht in Teil 2.</span>
              </label>
              <label class="haken">
                <input type="radio" name="wahl" value="behalten" required checked={ls?.wahl === "behalten"} />
                <span>Letzte Seite behalten: Dort steht kein Ansprechpartner.</span>
              </label>
              <button type="submit" class="leise">
                Entscheidung speichern
              </button>
              {ls ? (
                <p class="hinweisbox" role="status">
                  Entschieden am {datumZeit(ls.am)} durch {ls.durch}: letzte Seite {ls.wahl === "entfernen" ? "entfällt" : "bleibt"}. Bitte die
                  Vorschau danach noch einmal öffnen. Bis zur Entscheidung zeigt die Vorschau die letzte Seite nicht.
                </p>
              ) : (
                <p class="meldung" role="note">
                  Noch nicht entschieden. Ohne diese Entscheidung gibt es keine Freigabe.
                </p>
              )}
            </form>
          )}
          <Hindernisse e={dossier.eingabe} />
          <Annahmen e={dossier.eingabe} />
          <form method="post" action={`/pruefer/${v.id}/freigeben`} data-wartet>
            <input type="hidden" name="_t" value={p.token} />
            <input type="hidden" name="stand" value={dossier.geaendertAm} />
            <button type="submit" class="haupt" disabled={mwFehlt || lsFehlt}>
              Freigeben und senden
            </button>
            {mwFehlt && <p class="hilfe">Erst die drei Werte aus dem PriceHubble-PDF eintragen.</p>}
            {lsFehlt && <p class="hilfe">Erst über die letzte Seite des PriceHubble-Reports entscheiden.</p>}
          </form>
          <details class="selbst">
            <summary>Nicht in Ordnung? Zurückweisen</summary>
            <form class="formular" method="post" action={`/pruefer/${v.id}/zurueckweisen`}>
              <input type="hidden" name="_t" value={p.token} />
              <label for="grund">Grund</label>
              <p class="hilfe">
                Der Verkäufer bekommt nichts. Danach laden Sie ein neues PDF von Hand hoch oder starten den Lauf noch einmal.
              </p>
              <textarea id="grund" name="grund" class="notiz" required minlength={MIN_GRUND} maxlength={MAX_GRUND} rows={3}></textarea>
              <button type="submit" class="leise">
                Zurückweisen
              </button>
            </form>
          </details>
        </>
      )}
      {freigegeben && (
        <>
          <p class="hinweisbox" role="status">
            <strong>Freigegeben am {datumZeit(dossier.freigabeAm!)}</strong> durch {dossier.freigabeDurch}.{" "}
            {dossier.gesendetAm ? `Gesendet am ${datumZeit(dossier.gesendetAm)}.` : "Noch nicht gesendet."}
          </p>
          <p>
            <a class="knopf leise" href={`/pruefer/${v.id}/hausdossier.pdf`} target="_blank" rel="noopener">
              Hausdossier öffnen
            </a>
          </p>
          {v.zustand === "freigegeben" && (
            <form method="post" action={`/pruefer/${v.id}/senden`}>
              <input type="hidden" name="_t" value={p.token} />
              <p class="meldung" role="note">
                Der Versand an den Verkäufer hat nicht geklappt. Das Dossier liegt schon auf seiner Seite.
              </p>
              <button type="submit" class="haupt">
                Noch einmal senden
              </button>
            </form>
          )}
        </>
      )}
      {p.pruefungen.length > 0 && (
        <>
          <h3>Verlauf</h3>
          <ul class="grenzen">
            {p.pruefungen.map((x) => (
              <li>
                {datumZeit(x.erstelltAm)}: {x.entscheidung === "freigegeben" ? "freigegeben" : "zurückgewiesen"} durch {x.durch}
                {x.grund ? `. Grund: ${x.grund}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function PrueferVorgang(p: {
  v: VorgangAnsicht;
  dossier: DossierAnsicht;
  laeufe: LaufAnsicht[];
  pruefungen: PruefungAnsicht[];
  konto: Konto;
  token: string;
  nachbau: boolean;
  belegt: boolean;
  /** true = Teil 2 ist ein echtes PriceHubble-PDF. Dann trägt der Prüfer den Marktwert ein. */
  brauchtMarktwert: boolean;
  /** Ein früherer Lauf hat ein Dossier angelegt: Dann lässt sich nur das PDF noch einmal holen. null = kein solcher Lauf. */
  exportZiel: ExportZiel | null;
  meldung?: string;
}) {
  const { v, dossier } = p;
  const darfNurExport = v.zustand === "mensch_uebernimmt" && p.exportZiel !== null;
  const darfStarten = v.zustand === "mensch_uebernimmt" || v.zustand === "bilder_fertig";
  const bildwerkstattOffen = v.zustand === "dossier_bezahlt";
  const darfHochladen = v.zustand === "mensch_uebernimmt" || v.zustand === "dossier_entwurf";
  return (
    <Seite titel={`ImmoBoost Prüfer: ${dossier.titel}`} neuLadenSek={v.zustand === "ph_laeuft" ? 3 : undefined} art="nuechtern">
      <main class="blatt">
        <KontoLeiste konto={p.konto} token={p.token} />
        <p class="zurueck">
          <a href="/pruefer">Alle Hausdossiers</a>
        </p>
        <section class="held">
          <p class="ueber">Prüfer · {ZUSTAND_TEXT[v.zustand] ?? v.zustand}</p>
          <h1>{dossier.titel}</h1>
          <p class="vorspann">{v.eckdaten?.titel ?? "Anzeige ohne Titel"}</p>
          <p class="banner banner-leise" role="note">
            {PRUEFER_HINWEIS}
          </p>
          {p.nachbau && (
            <p class="banner" role="note">
              {NACHBAU_HINWEIS}
            </p>
          )}
          {p.meldung && (
            <p class="meldung" role="alert">
              {p.meldung}
            </p>
          )}
        </section>

        <section class={`karte${bildwerkstattOffen ? " angebot" : ""}`}>
          <h2 class="ohne-abstand">Bildwerkstatt</h2>
          <p>
            {bildwerkstattOffen
              ? "Dieser Vorgang wartet auf die Bildwerkstatt. Erst ihr Abschluss startet den PriceHubble-Lauf."
              : dossier.bilderStand === "freigegeben"
                ? `Abgeschlossen mit KI-Bildern${dossier.bilderDurch ? ` durch ${dossier.bilderDurch}` : ""}.`
                : dossier.bilderStand === "ohne_ki"
                  ? `Abgeschlossen ohne KI-Bilder${dossier.bilderDurch ? ` durch ${dossier.bilderDurch}` : ""}.`
                  : "Dieser Vorgang ist älter als die Bildwerkstatt."}
          </p>
          <p>
            <a class={bildwerkstattOffen ? "knopf" : "knopf leise"} href={`/pruefer/${v.id}/bilder`}>
              {bildwerkstattOffen ? "Zur Bildwerkstatt" : "Bildwerkstatt ansehen"}
            </a>
          </p>
        </section>

        <Freigabe v={v} dossier={dossier} pruefungen={p.pruefungen} token={p.token} brauchtMarktwert={p.brauchtMarktwert} />

        <section class="karte">
          <h2 class="ohne-abstand">PriceHubble-PDF</h2>
          {dossier.phPdf ? (
            <p>
              <a class="knopf leise" href={`/pruefer/${v.id}/pricehubble.pdf`}>
                PDF öffnen
              </a>{" "}
              <span class="klein">{dossier.phPdfQuelle === "hand" ? "von Hand hochgeladen" : "vom Skript exportiert"}</span>
            </p>
          ) : (
            <p>Noch kein PDF.</p>
          )}
          {darfHochladen && (
            <form class="formular" method="post" action={`/pruefer/${v.id}/hand-upload`} enctype="multipart/form-data" data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <label for="pdf">PriceHubble-PDF von Hand hochladen</label>
              <p class="hilfe">
                Der Ausweg ohne Skript: Dossier im Dash selbst anlegen, als PDF exportieren und hier hochladen. Höchstens
                30 MB.
              </p>
              <input type="file" id="pdf" name="pdf" accept="application/pdf" required />
              <button type="submit" class="leise">
                PDF hochladen
              </button>
            </form>
          )}
          {darfStarten && (
            <form method="post" action={`/pruefer/${v.id}/neu-starten`}>
              <input type="hidden" name="_t" value={p.token} />
              <button type="submit" class="leise" disabled={p.belegt}>
                Lauf {p.laeufe.length > 0 ? "noch einmal " : ""}starten
              </button>
              {p.belegt && <p class="hilfe">Gerade läuft ein anderer Lauf. Es läuft immer nur einer.</p>}
            </form>
          )}
          {darfNurExport && p.exportZiel?.art === "moeglich" && (
            <form method="post" action={`/pruefer/${v.id}/nur-export`} data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <p class="hilfe">
                Ein früherer Lauf hat das Dossier schon angelegt. Dieser Knopf öffnet genau dieses Dossier und holt nur das PDF.
                Angelegt wird nichts.
              </p>
              <button type="submit" class="leise" disabled={p.belegt}>
                Nur das PDF neu holen
              </button>
            </form>
          )}
          {darfNurExport && p.exportZiel?.art === "anderes_ziel" && (
            <p class="hilfe">
              Ein früherer Lauf hat das Dossier schon angelegt, und zwar {p.exportZiel.ziel === "echt" ? "im echten Dash" : "auf der nachgebauten Seite"}.
              Der Server geht gerade woandershin. Das PDF lässt sich deshalb von hier nicht neu holen: bitte von Hand
              exportieren und oben hochladen.
            </p>
          )}
        </section>

        <section>
          <h2>Eingabe für PriceHubble</h2>
          <Hindernisse e={dossier.eingabe} />
          <table class="tabelle herkunft">
            <thead>
              <tr>
                <th scope="col">Feld</th>
                <th scope="col">Wert</th>
                <th scope="col">Herkunft</th>
              </tr>
            </thead>
            <tbody>
              {dossier.eingabe.felder.map((f) => (
                <tr>
                  <th scope="row">{f.name}</th>
                  <td>{f.anzeige}</td>
                  <td>
                    <span class={`h h-${f.herkunft}`}>{f.herkunft === "verkaeufer" ? "Verkäufer" : HERKUNFT_TEXT[f.herkunft]}</span>
                    <span class="klein"> {f.grund}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Läufe</h2>
          {p.laeufe.length === 0 ? <p>Noch kein Lauf.</p> : p.laeufe.map((l) => <Lauf id={v.id} l={l} />)}
        </section>
      </main>
    </Seite>
  );
}
