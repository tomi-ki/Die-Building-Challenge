import { BEREICHE } from "../domain/bereiche.js";
import type { Makler } from "../db.js";
import { Seite } from "./layout.js";

export interface LandingProps {
  token: string;
  makler: Makler | null;
  demoLink: string;
  meldung?: string;
  werte?: { link: string; text: string; eigene: boolean };
}

export function Landing(p: LandingProps) {
  return (
    <Seite titel="ImmoBoost: Anzeige kostenlos prüfen" warte={{ text: "Ihre Anzeige wird geprüft …", dauer: "Das dauert bis zu einer Minute." }}>
      <main class="blatt">
        <section class="held">
          <p class="ueber">Für private Verkäufer</p>
          <h1>Ihre Immobilien-Anzeige kostenlos prüfen</h1>
          <p class="vorspann">
            Fügen Sie den Link Ihrer Anzeige ein. Nach etwa einer Minute sehen Sie Ihren Score und die zwei bis drei
            Stellen, an denen Sie am meisten gewinnen.
          </p>
          <p class="ehrlich">Wir versprechen eine bessere Anzeige, keine Verkaufsgarantie.</p>
          {p.makler && (
            <p class="makler">
              Empfohlen von <strong>{p.makler.name}</strong>, {p.makler.firma}
            </p>
          )}
        </section>

        <form class="karte formular" method="post" action="/pruefen" enctype="multipart/form-data" data-wartet>
          <input type="hidden" name="_t" value={p.token} />
          {p.meldung && (
            <p class="meldung" role="alert">
              {p.meldung}
            </p>
          )}

          <label for="link">Link zu Ihrer Anzeige auf Kleinanzeigen</label>
          <input id="link" name="link" type="url" inputmode="url" value={p.werte?.link ?? ""} placeholder="https://www.kleinanzeigen.de/s-anzeige/…" />
          <label class="haken">
            <input type="checkbox" name="eigene" value="ja" checked={p.werte?.eigene ?? false} />
            <span>Das ist meine eigene Anzeige. ImmoBoost darf Text und Bilder für die Prüfung abrufen.</span>
          </label>
          <p class="hilfe">
            Wir rufen die Seite genau einmal ab. Fremde Anzeigen prüfen wir nicht.{" "}
            <button type="button" class="textknopf" data-demo-link={p.demoLink}>
              Beispiel-Anzeige einsetzen
            </button>
          </p>

          <details class="selbst" open={Boolean(p.werte?.text)}>
            <summary>Lieber Text und Fotos selbst einfügen</summary>
            <label for="text">Text Ihrer Anzeige</label>
            <p class="hilfe">Kopieren Sie Titel, Preis und Beschreibung hier hinein. Dann rufen wir nichts ab.</p>
            <textarea id="text" name="text" rows={8} maxlength={20000} placeholder="Titel, Preis, Ort und Beschreibung …">
              {p.werte?.text ?? ""}
            </textarea>
            <label for="bilder">Fotos Ihrer Anzeige</label>
            <p class="hilfe">Bis zu 20 Bilder, JPG, PNG oder WebP, je höchstens 10 MB.</p>
            <input id="bilder" name="bilder" type="file" accept="image/jpeg,image/png,image/webp" multiple />
            <p class="hilfe" data-bildzahl></p>
          </details>

          <button type="submit" class="haupt">
            Kostenlos prüfen
          </button>
          <p class="hilfe mitte">Ohne Anmeldung, ohne E-Mail.</p>
        </form>

        <section class="schritte">
          <h2>So läuft es ab</h2>
          <ol>
            <li>
              <strong>Link einfügen.</strong> Oder Text und Fotos Ihrer Anzeige.
            </li>
            <li>
              <strong>Score sehen.</strong> Sofort, mit Ihren wichtigsten Hebeln.
            </li>
            <li>
              <strong>Report holen.</strong> Der ganze Bericht kommt kostenlos per E-Mail.
            </li>
          </ol>
        </section>

        <section class="bereiche">
          <h2>Das prüfen wir</h2>
          <ul class="marken">
            {BEREICHE.map((b) => (
              <li>{b.name}</li>
            ))}
          </ul>
        </section>

      </main>
    </Seite>
  );
}
