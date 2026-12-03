import { istMindestens, type Zustand } from "../domain/zustand.js";
import { annahmenListe, type DossierEingabe, type Herkunft } from "../ph/felder.js";
import type { PhGrund } from "../ph/treiber.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import type { Konto } from "../konto/anmeldung.js";
import { PREIS_DOSSIER_EUR, type DossierAnsicht, type DossierZeile, type LaufAnsicht } from "../vorgang/dossier.js";
import { MAX_GRUND, MIN_GRUND, type PruefungAnsicht } from "../vorgang/freigabe.js";
import type { WeitergabeAnsicht } from "../vorgang/weitergabe.js";
import { EHRLICH_DOSSIER } from "./hausdossier.js";
import { KontoLeiste } from "./konto.js";
import { datum, datumZeit, euro, Seite } from "./layout.js";
import { WeitergabeKarte } from "./makler.js";
import { Stufen } from "./teile.js";

const EHRLICH = `${EHRLICH_DOSSIER}.`;

const HERKUNFT_TEXT: Record<Herkunft, string> = {
  anzeige: "aus der Anzeige",
  foto: "aus den Fotos",
  verkaeufer: "Ihre Angabe",
  annahme: "Annahme",
  leer: "bleibt leer",
};

const ZUSTAND_TEXT: Partial<Record<Zustand, string>> = {
  dossier_bezahlt: "bezahlt, Lauf steht aus",
  ph_laeuft: "Lauf läuft",
  mensch_uebernimmt: "Mensch übernimmt",
  dossier_entwurf: "Entwurf, wartet auf Freigabe",
  freigegeben: "freigegeben",
  gesendet: "gesendet",
};

const STAND_KLASSE: Partial<Record<Zustand, string>> = {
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

export function DossierAngebot(p: {
  v: VorgangAnsicht;
  token: string;
  e: DossierEingabe;
  strasse: string;
  /** false = Der Lauf geht an das echte Dash. Dann warnt die Seite vor dem Kauf. */
  nachbau: boolean;
  meldung?: string;
}) {
  const { v, e } = p;
  const ausAnzeige = e.felder.filter((f) => f.herkunft === "anzeige" && f.feld !== "beschreibung");
  return (
    <Seite titel="ImmoBoost: Ihr Hausdossier">
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="dossier" />
        <section class="held">
          <span class="hand">Unser Angebot</span>
          <h1>Ihr Hausdossier für {euro(PREIS_DOSSIER_EUR)}</h1>
          <p class="vorspann">
            Ein Dokument für Ihr Haus: unser ganzer Befund und eine Marktwertschätzung mit Vergleichsangeboten. Ein
            Mensch prüft es, bevor es zu Ihnen geht.
          </p>
        </section>

        <section class="karte">
          <h2 class="ohne-abstand">Das bekommen Sie</h2>
          <ul class="haken-liste">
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
          <Hindernisse e={e} />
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
            <label for="strasse">Straße und Hausnummer (freiwillig)</label>
            <p class="hilfe">
              Die Lage bestimmt den Wert am stärksten. Mit Ihrer Adresse wird die Schätzung genauer. Ohne sie rechnen
              wir mit einer Näherung und schreiben das ins Dossier.
            </p>
            <input type="text" id="strasse" name="strasse" value={p.strasse} maxlength={80} autocomplete="street-address" placeholder="z. B. Am Hang 12" />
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
  lauf: LaufAnsicht | null;
  nachbau: boolean;
  token: string;
  /** null = Kein Makler hat ImmoBoost empfohlen. Dann gibt es keine Frage nach der Weitergabe. */
  weitergabe: WeitergabeAnsicht | null;
  meldung?: string;
}) {
  const { v, dossier, lauf } = p;
  const arbeitet = v.zustand === "dossier_bezahlt" || v.zustand === "ph_laeuft";
  const inPruefung = v.zustand === "dossier_entwurf";
  // Erst die Freigabe durch einen Menschen macht das Dossier für den Verkäufer sichtbar.
  const fertig = istMindestens(v.zustand, "freigegeben") && dossier.freigabeAm !== null;
  const zurueck = v.zustand === "mensch_uebernimmt" && v.fehler === "zurueckgewiesen";
  return (
    <Seite titel="ImmoBoost: Ihr Hausdossier" neuLadenSek={arbeitet ? 3 : undefined}>
      <main class="blatt">
        <Stufen id={v.id} zustand={v.zustand} hier="dossier" />
        <section class="held">
          <span class="hand">Ihr Hausdossier</span>
          {arbeitet && <h1>Ihr Hausdossier wird erstellt</h1>}
          {v.zustand === "mensch_uebernimmt" && !zurueck && <h1>Ein Mensch aus unserem Team übernimmt</h1>}
          {zurueck && <h1>Wir überarbeiten Ihr Hausdossier</h1>}
          {inPruefung && <h1>Ihr Hausdossier liegt zur Prüfung bei uns</h1>}
          {fertig && <h1>Ihr Hausdossier ist fertig</h1>}
          <p class="vorspann">
            {arbeitet && "Wir tragen die Angaben aus Ihrer Anzeige zusammen und lassen den Marktwert schätzen. Diese Seite lädt sich selbst neu."}
            {v.zustand === "mensch_uebernimmt" &&
              !zurueck &&
              "Die automatische Erstellung ist an einer Stelle nicht weitergekommen. Sie müssen nichts tun: Wir erstellen Ihr Dossier von Hand."}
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
          {lauf && lauf.schritte.length > 0 && (
            <>
              <h2>Stand</h2>
              <ol class="lauf-schritte">
                {lauf.schritte.map((s) => (
                  <li class={s.ok ? "ok" : "offen"}>{s.ok ? s.text : "Hier übernimmt ein Mensch."}</li>
                ))}
                {arbeitet && (
                  <li class="laeuft">
                    <span class="dreher" aria-hidden="true"></span>läuft …
                  </li>
                )}
              </ol>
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
  return (
    <Seite titel="ImmoBoost: Hausdossiers prüfen" art="nuechtern">
      <main class="blatt">
        <KontoLeiste konto={p.konto} token={p.token} />
        <section class="held">
          <p class="ueber">Prüfer</p>
          <h1>Hausdossiers</h1>
          <p class="vorspann">
            {offen === 0 ? "Kein Entwurf wartet auf Freigabe." : `${offen} ${offen === 1 ? "Entwurf wartet" : "Entwürfe warten"} auf Freigabe.`}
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
                <a href={`/pruefer/${p.id}/lauf/${l.id}/${s.screenshot}`}>
                  <img src={`/pruefer/${p.id}/lauf/${l.id}/${s.screenshot}`} alt={`Screenshot ${s.name}`} loading="lazy" width="200" />
                </a>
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
function Freigabe(p: { v: VorgangAnsicht; dossier: DossierAnsicht; pruefungen: PruefungAnsicht[]; token: string }) {
  const { v, dossier } = p;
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
          <Hindernisse e={dossier.eingabe} />
          <Annahmen e={dossier.eingabe} />
          <form method="post" action={`/pruefer/${v.id}/freigeben`} data-wartet>
            <input type="hidden" name="_t" value={p.token} />
            <input type="hidden" name="stand" value={dossier.geaendertAm} />
            <button type="submit" class="haupt">
              Freigeben und senden
            </button>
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
  meldung?: string;
}) {
  const { v, dossier } = p;
  const darfStarten = v.zustand === "mensch_uebernimmt" || v.zustand === "dossier_bezahlt";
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

        <Freigabe v={v} dossier={dossier} pruefungen={p.pruefungen} token={p.token} />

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
