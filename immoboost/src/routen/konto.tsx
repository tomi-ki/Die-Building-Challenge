import type { Context, Hono, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppTeile, Umgebung } from "../app-typen.js";
import {
  ANMELDE_COOKIE,
  eingerichteteRollen,
  kontoAusCookie,
  pruefeAnmeldung,
  ROLLE_TEXT,
  schreibeSitzung,
  SITZUNG_DAUER_MS,
  START,
  zielNachAnmeldung,
  type Rolle,
} from "../konto/anmeldung.js";
import { formularToken, neueSitzungsId, tokenStimmt } from "../sitzung.js";
import { Hinweisseite } from "../views/ergebnis.js";
import { Anmeldeseite } from "../views/konto.js";

type C = Context<Umgebung>;

const TAGE_30 = 60 * 60 * 24 * 30;

/** Bereiche hinter der Anmeldung. Jeder gehört genau einer Rolle. */
const GESCHUETZT: [string, Rolle][] = [
  ["/pruefer", "pruefer"],
  ["/pruefer/*", "pruefer"],
  ["/makler", "makler"],
  ["/makler/*", "makler"],
];

/**
 * Anmeldung für Makler und Prüfer (ADR 0007). Muss vor den Routen hängen, die sie schützt:
 * Wer nicht angemeldet ist, kommt zur Anmeldeseite, wer die falsche Rolle hat, bekommt 403.
 */
export function haengeKontoAn(app: Hono<Umgebung>, t: AppTeile): void {
  const token = (c: C): string => formularToken(t.geheimnis, c.get("sitzung"));

  app.use("*", async (c, next) => {
    c.set("konto", kontoAusCookie(t.db, t.geheimnis, getCookie(c, ANMELDE_COOKIE)));
    await next();
  });

  const verlange = (rolle: Rolle) => async (c: C, next: Next) => {
    const konto = c.get("konto");
    if (!konto) {
      const weiter = c.req.method === "GET" ? `?weiter=${encodeURIComponent(c.req.path)}` : "";
      return c.redirect(`/anmelden${weiter}`, 303);
    }
    if (konto.rolle !== rolle) {
      return c.html(
        <Hinweisseite
          titel="Kein Zugriff"
          text={`Diese Seite ist für die Rolle ${ROLLE_TEXT[rolle]}. Sie sind als ${ROLLE_TEXT[konto.rolle]} angemeldet.`}
          link={{ href: START[konto.rolle], text: "Zu meiner Übersicht" }}
        />,
        403,
      );
    }
    await next();
  };
  for (const [pfad, rolle] of GESCHUETZT) app.use(pfad, verlange(rolle));

  const zeige = (c: C, status: 200 | 401 | 429, extra: { weiter?: string; login?: string; meldung?: string } = {}) =>
    c.html(
      <Anmeldeseite token={token(c)} weiter={extra.weiter ?? ""} eingerichtet={eingerichteteRollen(t.db)} login={extra.login} meldung={extra.meldung} />,
      status,
    );

  app.get("/anmelden", (c) => {
    const konto = c.get("konto");
    if (konto) return c.redirect(START[konto.rolle], 303);
    return zeige(c, 200, { weiter: c.req.query("weiter") ?? "" });
  });

  app.post("/anmelden", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) {
      return c.html(
        <Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und melden Sie sich noch einmal an." link={{ href: "/anmelden", text: "Zur Anmeldung" }} />,
        403,
      );
    }
    const login = typeof body.login === "string" ? body.login.trim().toLowerCase().slice(0, 40) : "";
    const passwort = typeof body.passwort === "string" ? body.passwort : "";
    const weiter = typeof body.weiter === "string" ? body.weiter : "";
    // Gezählt werden nur Fehlversuche. Wer sich richtig anmeldet, wird nie gebremst.
    if (t.anmeldeBegrenzer.voll(login)) {
      t.log("anmeldung", { ok: false, gebremst: true });
      return zeige(c, 429, { weiter, login, meldung: "Zu viele Versuche. Bitte warten Sie eine Viertelstunde." });
    }
    const konto = pruefeAnmeldung(t.db, login, passwort);
    if (!konto) {
      t.anmeldeBegrenzer.erlaube(login);
      // Im Log steht weder das Login noch das Passwort.
      t.log("anmeldung", { ok: false });
      return zeige(c, 401, { weiter, login, meldung: "Login oder Passwort stimmen nicht." });
    }
    setCookie(c, ANMELDE_COOKIE, schreibeSitzung(t.geheimnis, konto), {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: SITZUNG_DAUER_MS / 1000,
    });
    // Neue Sitzung für die Formular-Token: Was vor der Anmeldung galt, gilt danach nicht mehr.
    setCookie(c, "ib_s", neueSitzungsId(), { httpOnly: true, sameSite: "Lax", path: "/", maxAge: TAGE_30 });
    t.log("anmeldung", { ok: true, rolle: konto.rolle });
    return c.redirect(zielNachAnmeldung(konto.rolle, weiter), 303);
  });

  app.post("/anmelden/ende", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) {
      return c.html(<Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />, 403);
    }
    deleteCookie(c, ANMELDE_COOKIE, { path: "/" });
    setCookie(c, "ib_s", neueSitzungsId(), { httpOnly: true, sameSite: "Lax", path: "/", maxAge: TAGE_30 });
    return c.redirect("/anmelden", 303);
  });
}
