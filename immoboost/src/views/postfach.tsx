import { ABSENDER, type GespeicherteMail } from "../mail/mailer.js";
import { datumZeit, Seite } from "./layout.js";

const HINWEIS =
  "Demo-Postfach: Hier steht jede Mail, die ImmoBoost verschickt hätte. Es verlässt keine Mail diesen Rechner. In einem echten Betrieb gäbe es diese Ansicht nicht.";

export function PostfachListe(p: { mails: GespeicherteMail[] }) {
  return (
    <Seite titel="ImmoBoost: Demo-Postfach" art="nuechtern">
      <main class="blatt">
        <section class="held">
          <p class="ueber">Demo</p>
          <h1>Postfach</h1>
          <p class="banner banner-leise" role="note">
            {HINWEIS}
          </p>
        </section>
        {p.mails.length === 0 ? (
          <p class="leer">Noch keine Mail. Fordern Sie auf einer Ergebnisseite den Report an.</p>
        ) : (
          <table class="liste postfach">
            <thead>
              <tr>
                <th scope="col">Betreff</th>
                <th scope="col">An</th>
                <th scope="col">Gesendet</th>
              </tr>
            </thead>
            <tbody>
              {p.mails.map((m) => (
                <tr>
                  <th scope="row">
                    <a href={`/postfach/${m.id}`}>{m.betreff}</a>
                  </th>
                  <td data-spalte="An">{m.empfaenger}</td>
                  <td data-spalte="Gesendet">{datumZeit(m.erstelltAm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </Seite>
  );
}

/** Macht aus Adressen des eigenen Servers anklickbare Links. Fremde Adressen bleiben Text. */
function MailText(p: { text: string; basisUrl: string }) {
  const teile = p.text.split(/(https?:\/\/[^\s]+)/);
  return (
    <div class="mailtext">
      {teile.map((t) =>
        t.startsWith(`${p.basisUrl}/`) ? <a href={t.slice(p.basisUrl.length)}>{t}</a> : t,
      )}
    </div>
  );
}

export function PostfachMail(p: { mail: GespeicherteMail; basisUrl: string }) {
  const m = p.mail;
  return (
    <Seite titel={`Demo-Postfach: ${m.betreff}`} art="nuechtern">
      <main class="blatt">
        <p class="zurueck">
          <a href="/postfach">Zurück zum Postfach</a>
        </p>
        <article class="karte mail">
          <h1>{m.betreff}</h1>
          <dl class="mailkopf">
            <dt>Von</dt>
            <dd>{ABSENDER}</dd>
            <dt>An</dt>
            <dd>{m.empfaenger}</dd>
            <dt>Gesendet</dt>
            <dd>{datumZeit(m.erstelltAm)}</dd>
          </dl>
          <MailText text={m.text} basisUrl={p.basisUrl} />
        </article>
        <p class="banner banner-leise" role="note">
          {HINWEIS}
        </p>
      </main>
    </Seite>
  );
}

export function Abmelden(p: { id: string; signatur: string; token: string; erledigt: boolean; weitergabe?: boolean }) {
  // Die Weitergabe an den Makler ist eine eigene Einwilligung. Der Widerruf für Mails berührt sie nicht.
  const weitergabe = p.weitergabe ? (
    <p class="hinweisbox">
      Die Weitergabe Ihres Kontakts an Ihren Makler ist eine eigene Einwilligung und gilt weiter: Ihr Makler behält
      Ihre Kontaktdaten, bis Sie auch diese Einwilligung widerrufen. Das geht auf{" "}
      <a href={`/v/${p.id}/report#makler`}>der Seite Ihres Reports</a>.
    </p>
  ) : null;
  return (
    <Seite titel="ImmoBoost: Einwilligung widerrufen">
      <main class="blatt">
        <section class="karte">
          {p.erledigt ? (
            <>
              <h1>Ihre Einwilligung ist widerrufen</h1>
              <p>
                Wir schicken Ihnen keine Mails mehr. Ihre E-Mail-Adresse und die an Sie gesendeten Mails haben wir
                gelöscht. Ihr Report bleibt über seinen Link erreichbar.
              </p>
              {weitergabe}
              <p>
                <a class="knopf" href={`/v/${p.id}`}>
                  Zum Ergebnis
                </a>
              </p>
            </>
          ) : (
            <>
              <h1>Einwilligung widerrufen</h1>
              <p>
                Mit dem Knopf widerrufen Sie Ihre Einwilligung für Mails von ImmoBoost. Wir löschen dann Ihre
                E-Mail-Adresse und die an Sie gesendeten Mails.
              </p>
              {weitergabe}
              <form method="post" action={`/abmelden/${p.id}/${p.signatur}`}>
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
