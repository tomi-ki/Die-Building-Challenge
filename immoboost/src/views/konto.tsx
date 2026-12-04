import { ROLLE_TEXT, type Konto, type Rolle } from "../konto/anmeldung.js";
import { Seite } from "./layout.js";

/** Zeile oben auf jeder Seite hinter der Anmeldung: wer angemeldet ist, und der Knopf zum Abmelden. */
export function KontoLeiste(p: { konto: Konto; token: string }) {
  return (
    <div class="konto-leiste">
      <span>
        Angemeldet als <strong>{p.konto.name}</strong> ({ROLLE_TEXT[p.konto.rolle]})
      </span>
      <form method="post" action="/anmelden/ende">
        <input type="hidden" name="_t" value={p.token} />
        <button type="submit" class="textknopf">
          Abmelden
        </button>
      </form>
    </div>
  );
}

export function Anmeldeseite(p: { token: string; weiter: string; eingerichtet: Rolle[]; login?: string; meldung?: string }) {
  return (
    <Seite titel="ImmoBoost: Anmelden" art="nuechtern">
      <main class="blatt schmal">
        <section class="held">
          <p class="ueber">Für Makler und Prüfer</p>
          <h1>Anmelden</h1>
          <p class="vorspann">Makler sehen hier ihre Kontakte. Prüfer geben Hausdossiers frei.</p>
        </section>
        <section class="karte">
          {p.eingerichtet.length === 0 ? (
            <p class="meldung" role="note">
              <strong>Es ist noch kein Zugang eingerichtet.</strong> Bitte in der Datei <code>.env</code> die Werte{" "}
              <code>DEMO_MAKLER_LOGIN</code>, <code>DEMO_MAKLER_PASSWORT</code>, <code>DEMO_PRUEFER_LOGIN</code> und{" "}
              <code>DEMO_PRUEFER_PASSWORT</code> setzen und den Server neu starten. Die Vorlage steht in{" "}
              <code>.env.example</code>.
            </p>
          ) : (
            <form class="formular" method="post" action="/anmelden" data-wartet>
              <input type="hidden" name="_t" value={p.token} />
              <input type="hidden" name="weiter" value={p.weiter} />
              <label for="login">Login</label>
              <input type="text" id="login" name="login" value={p.login ?? ""} required maxlength={40} autocomplete="username" autocapitalize="none" spellcheck={false} />
              <label for="passwort">Passwort</label>
              <input type="password" id="passwort" name="passwort" required maxlength={200} autocomplete="current-password" />
              {p.meldung && (
                <p class="meldung" role="alert">
                  {p.meldung}
                </p>
              )}
              <button type="submit" class="haupt">
                Anmelden
              </button>
              <p class="hilfe mitte">Demo: Die Zugänge stehen in der Datei .env auf diesem Rechner.</p>
            </form>
          )}
        </section>
      </main>
    </Seite>
  );
}
