import { BEREICHE, type BereichKey } from "../domain/bereiche.js";
import type { Makler } from "../db.js";
import { istMindestens } from "../domain/zustand.js";
import type { KiBereich } from "../ki/schema.js";
import type { VorgangAnsicht } from "../vorgang/dienst.js";
import { EINWILLIGUNG_REPORT, MAX_BESTAETIGUNGSMAILS, type KontaktAnsicht } from "../vorgang/kontakt.js";
import { euro, ganz, Seite } from "./layout.js";
import { BereichKarte, DemoBanner, Punkte, ScoreRing, Stufen, Zoom } from "./teile.js";

export interface ErgebnisProps {
  v: VorgangAnsicht;
  makler: Makler | null;
  token: string;
  kontakt: KontaktAnsicht | null;
  meldung?: string;
}

function EmailFormular(p: { id: string; token: string; knopf: string }) {
  return (
    <form class="formular" method="post" action={`/v/${p.id}/email`}>
      <input type="hidden" name="_t" value={p.token} />
      <label for="email">Ihre E-Mail-Adresse</label>
      <input id="email" name="email" type="email" required maxlength={254} autocomplete="email" placeholder="name@beispiel.de" />
      <p class="hilfe">
        Mit dem Absenden willigen Sie ein: „{EINWILLIGUNG_REPORT.text}“ Zuerst kommt eine Mail mit einem Link zum
        Bestätigen. Ohne Ihren Klick darauf speichern wir nichts dauerhaft.
      </p>
      <button type="submit" class="haupt">
        {p.knopf}
      </button>
    </form>
  );
}

function GesperrteListe(p: { v: VorgangAnsicht; nachKey: Map<BereichKey, KiBereich> }) {
  const bw = p.v.bewertung!;
  return (
    <ul class="bereichsliste">
      {BEREICHE.map((b) => {
        const offen = bw.hebel.includes(b.key) ? p.nachKey.get(b.key) : undefined;
        const nichtBewertet = bw.nichtBewertet.includes(b.key);
        return (
          <li>
            <span>{b.name}</span>
            {offen ? (
              <Punkte punkte={offen.punkte} />
            ) : nichtBewertet ? (
              <span class="zu">nicht bewertet</span>
            ) : (
              <span class="zu">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7h1zm2 0h4V5a2 2 0 0 0-4 0v2z" />
                </svg>
                gesperrt
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Die Karte unter den Hebeln: je nach Stufe E-Mail-Formular, Bitte um Bestätigung oder Weg zum Report. */
function ReportKarte(p: ErgebnisProps & { nachKey: Map<BereichKey, KiBereich> }) {
  const { v } = p;
  if (istMindestens(v.zustand, "report_fertig")) {
    return (
      <section class="karte frei" id="report">
        <span class="hand">Geschafft</span>
        <h2>Ihr Report ist freigeschaltet</h2>
        <p>
          Alle 8 Bereiche mit Begründung, Ihr Preis im Vergleich und die Fragen, die Kaufinteressenten stellen werden.
        </p>
        <a class="knopf breit" href={`/v/${v.id}/report`}>
          Report öffnen
        </a>
      </section>
    );
  }
  const wartet = v.zustand === "mail_offen" || v.zustand === "bestaetigt";
  const darfNochmal = (p.kontakt?.mailsGesendet ?? 0) < MAX_BESTAETIGUNGSMAILS;
  return (
    <section class="karte gesperrt" id="report">
      <span class="hand">Kostenlos für Sie</span>
      <h2>Im Report: alle 8 Bereiche</h2>
      <GesperrteListe v={v} nachKey={p.nachKey} />
      <p>
        Der Report zeigt jeden Bereich mit Begründung, Ihren Preis im Vergleich und die Fragen, die Kaufinteressenten
        stellen werden. Er kommt kostenlos per E-Mail, als Seite und als PDF.
      </p>
      {p.meldung && (
        <p class="meldung" role="alert">
          {p.meldung}
        </p>
      )}
      {wartet ? (
        <>
          <p class="hinweisbox" role="status">
            <strong>Fast geschafft.</strong> Wir haben eine Mail an {p.kontakt?.emailMaskiert ?? "Ihre Adresse"}{" "}
            geschickt. Bitte klicken Sie auf den Link darin. Erst dann gibt es den Report.
          </p>
          <p class="banner banner-leise" role="note">
            Demo: Es wird keine echte E-Mail verschickt. Die Mail liegt im <a href="/postfach">Demo-Postfach</a>.
          </p>
          {v.zustand === "mail_offen" && (
            <details class="selbst">
              <summary>Keine Mail bekommen oder Adresse falsch?</summary>
              {darfNochmal ? (
                <EmailFormular id={v.id} token={p.token} knopf="Mail noch einmal senden" />
              ) : (
                <p class="hilfe">Sie haben die Mail schon {MAX_BESTAETIGUNGSMAILS}-mal angefordert. Mehr geht nicht.</p>
              )}
            </details>
          )}
        </>
      ) : (
        <EmailFormular id={v.id} token={p.token} knopf="Report kostenlos per E-Mail" />
      )}
    </section>
  );
}

export function Ergebnis(p: ErgebnisProps) {
  const bw = p.v.bewertung!;
  const nachKey = new Map<BereichKey, KiBereich>(bw.bereiche.map((b) => [b.bereich, b]));
  const hebel = bw.hebel.map((k) => nachKey.get(k)).filter((b): b is KiBereich => b !== undefined);
  const e = p.v.eckdaten;
  const proM2 = e?.preis_eur && e.wohnflaeche_m2 ? e.preis_eur / e.wohnflaeche_m2 : null;
  const bildNummern = Array.from({ length: p.v.bildAnzahl }, (_, i) => i + 1);

  return (
    <Seite titel={`Ihr Anzeigen-Score: ${bw.score} von 100`}>
      <main class="blatt">
        <Stufen id={p.v.id} zustand={p.v.zustand} hier="check" />
        <DemoBanner attrappe={bw.pruefer === "attrappe"} beispiel={p.v.quelle === "demo"} was="Dieses Ergebnis" />

        <section class="score karte">
          <ScoreRing score={bw.score} />
          <div>
            <span class="hand">Ihr Anzeigen-Score</span>
            <h1>{e?.titel ?? "Ihre Anzeige"}</h1>
            <p class="kurzurteil">{bw.kurzurteil}</p>
            {e?.preis_eur && (
              <p class="eckdaten">
                {euro(e.preis_eur)}
                {e.wohnflaeche_m2 ? ` · ${ganz(e.wohnflaeche_m2)} m²` : ""}
                {proM2 ? ` · ${ganz(proM2)} € je m²` : ""}
                {e.ort ? ` · ${e.ort}` : ""}
              </p>
            )}
            {bw.marktband ? (
              <p class="klein">
                Marktband {bw.marktband.ort}: {ganz(bw.marktband.eur_m2_p25)} bis {ganz(bw.marktband.eur_m2_p75)} € je m²
                (Angebotspreise, {bw.marktband.anzahl} Angebote, Stand {bw.marktband.stand}).
              </p>
            ) : (
              <p class="klein">Für diesen Ort ist kein Marktvergleich hinterlegt.</p>
            )}
          </div>
        </section>

        <section>
          <h2>Ihre {hebel.length} wichtigsten Hebel</h2>
          <ol class="hebel">
            {hebel.map((b, i) => (
              <BereichKarte nummer={i + 1} b={b} bildBasis={`/v/${p.v.id}/bild/`} />
            ))}
          </ol>
        </section>

        {bildNummern.length > 0 && (
          <section>
            <h2>Ihre Bilder</h2>
            <ul class="bilder">
              {bildNummern.map((n) => (
                <li>
                  <Zoom src={`/v/${p.v.id}/bild/${n}`} titel={`Bild ${n} Ihrer Anzeige`} gruppe="anzeige">
                    <img src={`/v/${p.v.id}/bild/${n}`} alt={`Bild ${n} Ihrer Anzeige`} loading="lazy" width="160" height="120" />
                  </Zoom>
                  <span>Bild {n}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ReportKarte {...p} nachKey={nachKey} />

        {p.makler && (
          <p class="makler">
            Empfohlen von <strong>{p.makler.name}</strong>, {p.makler.firma}
          </p>
        )}
        <p class="mitte">
          <a href="/">Eine andere Anzeige prüfen</a>
        </p>
      </main>
    </Seite>
  );
}

const GRUENDE: Record<string, { titel: string; text: string }> = {
  nicht_eingerichtet: {
    titel: "Die KI-Prüfung ist hier noch nicht eingerichtet",
    text: "Auf diesem Rechner fehlt der Schlüssel für die KI. Ohne Schlüssel prüft die Demo nur die Beispiel-Anzeige.",
  },
  abgelehnt: {
    titel: "Diese Anzeige konnten wir nicht prüfen",
    text: "Die KI hat die Prüfung dieser Anzeige abgelehnt.",
  },
  fehler: {
    titel: "Die Prüfung ist gerade nicht erreichbar",
    text: "Bitte versuchen Sie es in ein paar Minuten noch einmal.",
  },
};
const STANDARD_GRUND = {
  titel: "Kein verlässliches Ergebnis",
  text: "Die Prüfung hat für zu viele Aussagen keinen Beleg in Ihrer Anzeige gefunden. Wir zeigen lieber nichts als etwas Falsches.",
};

export function KeinErgebnis(p: { grund: string | null }) {
  const g = (p.grund && GRUENDE[p.grund]) || STANDARD_GRUND;
  return (
    <Seite titel="ImmoBoost: kein Ergebnis">
      <main class="blatt">
        <section class="karte">
          <p class="ueber">Kein Ergebnis</p>
          <h1>{g.titel}</h1>
          <p>{g.text}</p>
          <p>
            <a class="knopf" href="/">
              Zurück zur Eingabe
            </a>
          </p>
        </section>
      </main>
    </Seite>
  );
}

export function Hinweisseite(p: { titel: string; text: string; link?: { href: string; text: string } }) {
  const link = p.link ?? { href: "/", text: "Zur Startseite" };
  return (
    <Seite titel={`ImmoBoost: ${p.titel}`}>
      <main class="blatt">
        <section class="karte">
          <h1>{p.titel}</h1>
          <p>{p.text}</p>
          <p>
            <a class="knopf" href={link.href}>
              {link.text}
            </a>
          </p>
        </section>
      </main>
    </Seite>
  );
}
