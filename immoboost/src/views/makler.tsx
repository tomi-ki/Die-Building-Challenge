import type { Konto } from "../konto/anmeldung.js";
import { LEAD_STATUS, LEAD_STATUS_TEXT, MAX_NOTIZ, type LeadAnsicht, type WeitergabeAnsicht } from "../vorgang/weitergabe.js";
import { KontoLeiste } from "./konto.js";
import { datumZeit, Seite } from "./layout.js";

/**
 * Die Karte auf den Seiten des Verkäufers (AK16): eigene, freiwillige Checkbox, nicht vorangekreuzt,
 * in einem eigenen Formular. Nichts anderes auf der Seite hängt davon ab.
 */
export function WeitergabeKarte(p: { id: string; w: WeitergabeAnsicht; token: string; zurueck: "report" | "dossier"; meldung?: string }) {
  const { w } = p;
  return (
    <section class="karte" id="makler">
      <span class="hand">Freiwillig</span>
      <h2 class="ohne-abstand">Kontakt an {w.makler.name}?</h2>
      {w.aktiv ? (
        <>
          <p class="hinweisbox" role="status">
            <strong>Sie haben eingewilligt</strong> am {datumZeit(w.aktiv.erteiltAm)}: Ihr Kontakt geht an {w.makler.name},{" "}
            {w.makler.firma}.
          </p>
          <details class="selbst">
            <summary>Wortlaut Ihrer Einwilligung</summary>
            <p class="hilfe">„{w.aktiv.text}“</p>
          </details>
          <form method="post" action={`/v/${p.id}/weitergabe-widerrufen`}>
            <input type="hidden" name="_t" value={p.token} />
            <input type="hidden" name="zurueck" value={p.zurueck} />
            <button type="submit" class="leise">
              Einwilligung widerrufen
            </button>
            <p class="hilfe">Ihr Kontakt verschwindet dann beim Makler. Report und Hausdossier bleiben Ihnen.</p>
          </form>
        </>
      ) : !w.moeglich ? (
        <p class="hilfe">
          Dafür braucht es eine bestätigte E-Mail-Adresse. Sie haben Ihre Einwilligung für Mails widerrufen, deshalb gibt
          es keinen Kontakt, den wir weitergeben könnten.
        </p>
      ) : (
        <form class="formular" method="post" action={`/v/${p.id}/weitergabe`}>
          <input type="hidden" name="_t" value={p.token} />
          <input type="hidden" name="zurueck" value={p.zurueck} />
          <p>
            {w.makler.name} von {w.makler.firma} hat Ihnen ImmoBoost empfohlen. Wenn Sie möchten, geben wir Ihren Kontakt
            weiter. Das ist freiwillig: Report und Hausdossier bekommen Sie auch ohne.
          </p>
          <label class="haken" for="haken">
            <input type="checkbox" id="haken" name="haken" value="ja" />
            <span>{w.text}</span>
          </label>
          <label for="wname">Ihr Name (freiwillig)</label>
          <input type="text" id="wname" name="name" maxlength={80} autocomplete="name" />
          <label for="wtelefon">Ihre Telefonnummer (freiwillig)</label>
          <input type="text" id="wtelefon" name="telefon" maxlength={25} autocomplete="tel" inputmode="tel" />
          {p.meldung && (
            <p class="meldung" role="alert">
              {p.meldung}
            </p>
          )}
          <button type="submit" class="leise">
            Einwilligung speichern
          </button>
        </form>
      )}
    </section>
  );
}

/** Seite hinter dem Widerrufs-Link aus der Mail. Erst der Knopf widerruft, nicht schon der Aufruf. */
export function WeitergabeWiderruf(p: { id: string; signatur: string; token: string; erledigt: boolean }) {
  return (
    <Seite titel="ImmoBoost: Weitergabe widerrufen">
      <main class="blatt">
        <section class="karte">
          {p.erledigt ? (
            <>
              <h1>Ihr Kontakt wird nicht mehr weitergegeben</h1>
              <p>
                Die Einwilligung ist widerrufen. Beim Makler haben wir Ihre Kontaktdaten gelöscht. Report und Hausdossier
                bleiben über ihre Links erreichbar.
              </p>
              <p>
                <a class="knopf" href={`/v/${p.id}`}>
                  Zum Ergebnis
                </a>
              </p>
            </>
          ) : (
            <>
              <h1>Weitergabe an den Makler widerrufen</h1>
              <p>Mit dem Knopf widerrufen Sie Ihre Einwilligung. Ihr Kontakt verschwindet dann beim Makler.</p>
              <form method="post" action={`/weitergabe-widerrufen/${p.id}/${p.signatur}`}>
                <input type="hidden" name="_t" value={p.token} />
                <button type="submit" class="haupt">
                  Einwilligung widerrufen
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </Seite>
  );
}

const LEAD_KLASSE: Record<string, string> = { neu: "status-offen", kontaktiert: "", termin: "status-gut", kein_interesse: "status-schlecht" };

// Auf dieser Seite steht nie die Vorgangs-ID: Mit ihr käme der Makler an die Seiten des Verkäufers.
function Lead(p: { l: LeadAnsicht; token: string; meldung?: string }) {
  const { l } = p;
  return (
    <tr class="lead">
      <th scope="row">
        {l.objekt ?? "Anzeige ohne Titel"}
        <br />
        <span class="klein">{l.ort ?? "Ort unbekannt"}</span>
      </th>
      <td data-spalte="Anzeigen-Score">
        {l.score !== null ? `${l.score} von 100` : "nicht bewertet"}
        {l.scoreNachher !== null ? `, mit neuer Anzeige ${l.scoreNachher}` : ""}
      </td>
      <td data-spalte="Stufe">{l.stufe}</td>
      <td data-spalte="Kontakt" class="block">
        {l.kontaktName && (
          <>
            {l.kontaktName}
            <br />
          </>
        )}
        {l.kontaktEmail}
        {l.kontaktTelefon && (
          <>
            <br />
            {l.kontaktTelefon}
          </>
        )}
      </td>
      <td data-spalte="Einwilligung" class="block">
        Einwilligung vom {datumZeit(l.einwilligungAm)} <span class="klein">(Fassung {l.einwilligungFassung})</span>
        <details class="selbst">
          <summary>Wortlaut</summary>
          <p class="hilfe">„{l.einwilligungText}“</p>
        </details>
      </td>
      <td data-spalte="Status und Notiz" class="block">
        <p>
          <span class={`status ${LEAD_KLASSE[l.status] ?? ""}`}>{LEAD_STATUS_TEXT[l.status]}</span>
        </p>
        <form class="formular" method="post" action={`/makler/lead/${l.kennung}`}>
          <input type="hidden" name="_t" value={p.token} />
          <label for={`status-${l.kennung}`}>Status</label>
          <select id={`status-${l.kennung}`} name="status">
            {LEAD_STATUS.map((s) => (
              <option value={s} selected={s === l.status}>
                {LEAD_STATUS_TEXT[s]}
              </option>
            ))}
          </select>
          <label for={`notiz-${l.kennung}`}>Notiz</label>
          <textarea id={`notiz-${l.kennung}`} name="notiz" class="notiz" maxlength={MAX_NOTIZ} rows={3}>
            {l.notiz}
          </textarea>
          {p.meldung && (
            <p class="meldung" role="alert">
              {p.meldung}
            </p>
          )}
          <button type="submit" class="leise">
            Speichern
          </button>
        </form>
      </td>
    </tr>
  );
}

export function MaklerDashboard(p: {
  konto: Konto;
  token: string;
  leads: LeadAnsicht[];
  werbeLink: string;
  /** Meldung zu einem Lead, dessen Formular abgelehnt wurde. */
  fehler?: { kennung: string; meldung: string };
}) {
  const offen = p.leads.filter((l) => l.status === "neu").length;
  return (
    <Seite titel="ImmoBoost: Meine Kontakte" art="nuechtern">
      <main class="blatt">
        <KontoLeiste konto={p.konto} token={p.token} />
        <section class="held">
          <p class="ueber">Makler-Dashboard{p.konto.firma ? ` · ${p.konto.firma}` : ""}</p>
          <h1>Meine Kontakte</h1>
          <p class="vorspann">
            {p.leads.length === 0
              ? "Hier erscheinen Verkäufer, die über Ihren Link gekommen sind und der Weitergabe ihres Kontakts zugestimmt haben."
              : `${p.leads.length} ${p.leads.length === 1 ? "Kontakt" : "Kontakte"}, davon ${offen} neu.`}
          </p>
        </section>

        <section class="karte">
          <h2 class="ohne-abstand">Ihr Link</h2>
          <p>Wer über diesen Link kommt, sieht Sie als Empfehlung und kann Ihnen seinen Kontakt freigeben:</p>
          <p class="hinweisbox werbelink">{p.werbeLink}</p>
          <button type="button" class="leise" data-kopiere={p.werbeLink}>
            Link kopieren
          </button>
          <p class="hilfe">
            Sie sehen nur Kontakte mit Einwilligung. Widerruft ein Verkäufer, verschwindet er hier, mit seinen Daten und
            Ihrer Notiz.
          </p>
        </section>

        <h2>Kontakte mit Einwilligung</h2>
        {p.leads.length === 0 ? (
          <p class="leer">Noch kein Kontakt mit Einwilligung.</p>
        ) : (
          <table class="liste">
            <thead>
              <tr>
                <th scope="col">Objekt</th>
                <th scope="col">Anzeigen-Score</th>
                <th scope="col">Stufe</th>
                <th scope="col">Kontakt</th>
                <th scope="col">Einwilligung</th>
                <th scope="col">Status und Notiz</th>
              </tr>
            </thead>
            <tbody>
              {p.leads.map((l) => (
                <Lead l={l} token={p.token} meldung={p.fehler?.kennung === l.kennung ? p.fehler.meldung : undefined} />
              ))}
            </tbody>
          </table>
        )}
      </main>
    </Seite>
  );
}
