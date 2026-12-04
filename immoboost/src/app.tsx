import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConnInfo } from "@hono/node-server/conninfo";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { MAX_BILDER } from "./anzeige/bilder.js";
import { istDemoLink, istWebLink, ladeDemoAnzeige } from "./anzeige/demo.js";
import { pruefeAnzeigenLink } from "./anzeige/kleinanzeigen.js";
import { findeMakler, type Makler } from "./db.js";
import type { AppTeile, Umgebung } from "./app-typen.js";
import { erstelleNachbau } from "./ph/nachbau.js";
import { haengeBildwerkstattAn } from "./routen/bildwerkstatt.js";
import { haengeDossierAn } from "./routen/dossier.js";
import { haengeKontoAn } from "./routen/konto.js";
import { haengeMaklerAn } from "./routen/makler.js";
import { haengeTreppeAn } from "./routen/treppe.js";
import { formularToken, istSitzungsId, neueSitzungsId, tokenStimmt } from "./sitzung.js";
import { Hinweisseite } from "./views/ergebnis.js";
import { Landing } from "./views/landing.js";
import { Textseite, VersionSeite } from "./views/version.js";
import { leseBloecke, versionsStand } from "./version.js";
import { brichCheckAb, formularWerte, MAX_TEXT, starteCheck } from "./vorgang/check.js";
import { bildPfad, leseZustand } from "./vorgang/dienst.js";

export type { AppTeile } from "./app-typen.js";

const OEFFENTLICH = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const BILDNACHWEISE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "bildnachweise.md");
/** Nur diese Dateien liefert der Server aus dem Ordner public aus. */
const STATISCH: Record<string, { typ: string; cache: string }> = {
  "stil.css": { typ: "text/css; charset=utf-8", cache: "no-cache" },
  "app.js": { typ: "text/javascript; charset=utf-8", cache: "no-cache" },
  "favicon.svg": { typ: "image/svg+xml", cache: "public, max-age=86400" },
  "logo.svg": { typ: "image/svg+xml", cache: "public, max-age=86400" },
  "logo-hell.svg": { typ: "image/svg+xml", cache: "public, max-age=86400" },
  "fonts/fraunces-latin.woff2": { typ: "font/woff2", cache: "public, max-age=604800" },
  "fonts/nunito-sans-latin.woff2": { typ: "font/woff2", cache: "public, max-age=604800" },
  "fonts/caveat-latin.woff2": { typ: "font/woff2", cache: "public, max-age=604800" },
  "img/haus-vorher.jpg": { typ: "image/jpeg", cache: "public, max-age=86400" },
  "img/musterexpose-vorschau.jpg": { typ: "image/jpeg", cache: "public, max-age=86400" },
  "img/haus-nachher.jpg": { typ: "image/jpeg", cache: "public, max-age=86400" },
};

const NACHBAU_PFAD = "/ph-nachbau";
const MIN_TEXT = 80;
const MAX_ANFRAGE_BYTES = 210 * 1024 * 1024;
const TAGE_30 = 60 * 60 * 24 * 30;

const KEIN_ANZEIGEN_LINK = "Das ist kein Link zu einer Anzeige auf kleinanzeigen.de.";
const SELBST_EINFUEGEN = " Bitte fügen Sie Text und Fotos Ihrer Anzeige selbst ein.";

function alsText(wert: unknown): string {
  return typeof wert === "string" ? wert : "";
}

function alsDateien(wert: unknown): File[] {
  const liste = Array.isArray(wert) ? wert : wert === undefined ? [] : [wert];
  return liste.filter((x): x is File => x instanceof File && x.size > 0);
}

function absender(c: Context<Umgebung>): string {
  try {
    return getConnInfo(c).remote.address ?? c.get("sitzung");
  } catch {
    return c.get("sitzung");
  }
}

export function erstelleApp(t: AppTeile): Hono<Umgebung> {
  const app = new Hono<Umgebung>();
  const demo = ladeDemoAnzeige(t.konfig.demoOrdner);
  const bildnachweise = leseBloecke(readFileSync(BILDNACHWEISE, "utf8"));

  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        styleSrc: ["'self'"],
        scriptSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
    }),
  );

  // Sitzung: ein zufälliger Wert im Cookie, an den das Formular-Token gebunden ist.
  app.use("*", async (c, next) => {
    let sitzung = getCookie(c, "ib_s");
    if (!istSitzungsId(sitzung)) {
      sitzung = neueSitzungsId();
      setCookie(c, "ib_s", sitzung, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: TAGE_30 });
    }
    c.set("sitzung", sitzung);
    await next();
    if ((c.res.headers.get("content-type") ?? "").startsWith("text/html")) {
      c.res.headers.set("Cache-Control", "no-store");
    }
  });

  app.get("/static/:pfad{.+}", (c) => {
    const pfad = c.req.param("pfad");
    const eintrag = Object.hasOwn(STATISCH, pfad) ? STATISCH[pfad] : undefined;
    if (!eintrag) return c.notFound();
    const inhalt = readFileSync(path.join(OEFFENTLICH, ...pfad.split("/")));
    return c.body(new Uint8Array(inhalt), 200, { "Content-Type": eintrag.typ, "Cache-Control": eintrag.cache });
  });

  // Versions-Vermerk im Seitenfuß: Die Seite zeigt den Changelog, neueste Version oben.
  app.get("/version", (c) => c.html(<VersionSeite stand={versionsStand()} />));

  app.get("/bildnachweise", (c) => c.html(<Textseite titel="Bildnachweise" bloecke={bildnachweise} />));

  const aktuellerMakler = (c: Context<Umgebung>): Makler | null => {
    const ausLink = c.req.query("m");
    if (ausLink) {
      const makler = findeMakler(t.db, ausLink);
      if (makler) setCookie(c, "ib_m", makler.kennung, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: TAGE_30 });
      return makler;
    }
    const gemerkt = getCookie(c, "ib_m");
    return gemerkt ? findeMakler(t.db, gemerkt) : null;
  };

  const zeigeLanding = (
    c: Context<Umgebung>,
    status: 200 | 422 | 429,
    extra: { meldung?: string; hinweis?: string; selbstOffen?: boolean; werte?: { link: string; text: string; eigene: boolean } } = {},
  ) =>
    c.html(
      <Landing token={formularToken(t.geheimnis, c.get("sitzung"))} makler={aktuellerMakler(c)} demoLink={demo.link} musterFrei={t.konfig.exposePreisEur === 0} {...extra} />,
      status,
    );

  app.get("/", (c) => {
    // Zurück aus einem gescheiterten Check (AK28): Link und selbst eingefügter Text stehen wieder im Formular.
    const aus = c.req.query("aus");
    const werte = aus && leseZustand(t.db, aus) === "kein_ergebnis" ? formularWerte(t.db, aus) : null;
    return werte ? zeigeLanding(c, 200, { werte, selbstOffen: true }) : zeigeLanding(c, 200);
  });

  app.post(
    "/pruefen",
    bodyLimit({
      maxSize: MAX_ANFRAGE_BYTES,
      onError: (c) => c.html(<Hinweisseite titel="Zu viele Daten" text="Die Bilder sind zusammen zu groß." />, 413),
    }),
    async (c) => {
      const body = await c.req.parseBody({ all: true });
      if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) {
        return c.html(
          <Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Startseite neu und senden Sie das Formular noch einmal." />,
          403,
        );
      }
      const link = alsText(body.link).trim();
      const text = alsText(body.text).trim();
      const eigene = alsText(body.eigene) === "ja";
      const werte = { link, text, eigene };

      if (!t.begrenzer.erlaube(absender(c))) {
        return zeigeLanding(c, 429, {
          werte,
          meldung: "Sie haben in der letzten Stunde schon mehrere Anzeigen geprüft. Bitte versuchen Sie es später noch einmal.",
        });
      }
      const makler = aktuellerMakler(c);

      // Ab hier antwortet der Aufruf sofort: Der Check läuft im Hintergrund, die nächste Seite zeigt die Schritte (ADR 0009).
      const maklerKennung = makler?.kennung ?? null;

      // Der Link der Beispiel-Anzeige lädt die Demo-Daten aus dem Repo. Abgerufen wird nichts.
      if (link && istDemoLink(link, demo)) {
        return c.redirect(`/v/${starteCheck(t, { quelle: "demo", maklerKennung }).id}`, 303);
      }

      if (link && !istWebLink(link)) {
        return zeigeLanding(c, 422, { werte, meldung: "Der Link ist keine gültige Webadresse." });
      }

      // Nur ein Link, kein Text: Einzelabruf der eigenen Anzeige (ADR 0005).
      if (link && text.length < MIN_TEXT) {
        if (!pruefeAnzeigenLink(link)) {
          return zeigeLanding(c, 422, { werte, meldung: KEIN_ANZEIGEN_LINK + SELBST_EINFUEGEN });
        }
        if (!eigene) {
          return zeigeLanding(c, 422, {
            werte,
            meldung: "Bitte bestätigen Sie mit dem Häkchen, dass es Ihre eigene Anzeige ist. Fremde Anzeigen rufen wir nicht ab.",
          });
        }
        if (!t.abrufBegrenzer.erlaube("alle")) {
          return zeigeLanding(c, 429, {
            werte,
            meldung: "Gerade wurden schon viele Anzeigen abgerufen." + SELBST_EINFUEGEN,
          });
        }
        return c.redirect(`/v/${starteCheck(t, { quelle: "link", link, maklerKennung }).id}`, 303);
      }

      if (text.length < MIN_TEXT) {
        return zeigeLanding(c, 422, {
          werte,
          meldung: `Bitte fügen Sie den Link Ihrer Anzeige ein oder den Text, mindestens ${MIN_TEXT} Zeichen.`,
        });
      }
      if (text.length > MAX_TEXT) {
        return zeigeLanding(c, 422, { werte, meldung: "Der Text ist zu lang. Erlaubt sind 20.000 Zeichen." });
      }
      const hochgeladen = alsDateien(body.bilder);
      if (hochgeladen.length > MAX_BILDER) {
        return zeigeLanding(c, 422, { werte, meldung: `Bitte laden Sie höchstens ${MAX_BILDER} Bilder hoch.` });
      }
      // Die Bilder prüft und verkleinert der Schritt "Fotos aufbereiten". Bis dahin liegen sie im Arbeitsspeicher.
      const dateien: Buffer[] = [];
      for (const datei of hochgeladen) dateien.push(Buffer.from(await datei.arrayBuffer()));
      return c.redirect(`/v/${starteCheck(t, { quelle: "text", link: link || null, text, dateien, maklerKennung }).id}`, 303);
    },
  );

  // AK29: Der Nutzer bricht den laufenden Check ab. Abruf und KI-Aufruf enden, der Vorgang wird gelöscht.
  // Die Antwort ist das Formular mit dem, was er selbst eingegeben hat.
  app.post("/v/:id/abbrechen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) {
      return c.html(
        <Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />,
        403,
      );
    }
    const id = c.req.param("id");
    const r = await brichCheckAb(t, id);
    // Der Check war schneller und hat ein Ergebnis, oder es gibt den Vorgang nicht mehr (zweiter Klick, Seite neu geladen).
    if (!r.ok) return c.redirect(r.grund === "fertig" ? `/v/${id}` : "/", 303);
    return zeigeLanding(c, 200, {
      werte: r.werte,
      hinweis:
        "Die Prüfung ist abgebrochen. Was wir dazu abgerufen hatten, ist gelöscht. Ihre Eingaben stehen noch hier." +
        (r.werte.text ? " Ihre Fotos wählen Sie bitte neu aus." : ""),
    });
  });

  // Anmeldung für Makler und Prüfer. Hängt vor den Routen, die sie schützt.
  haengeKontoAn(app, t);

  // Alles nach dem Gratis-Check: Report gegen E-Mail, Postfach, neue Anzeige, Musterexposé.
  haengeTreppeAn(app, t);

  // Hausdossier für 300 €: Kauf, PriceHubble-Lauf, Ansicht des Prüfers.
  haengeDossierAn(app, t);

  // Bildwerkstatt des Prüfers zwischen Kauf und Lauf (ADR 0010).
  haengeBildwerkstattAn(app, t);

  // S7: Einwilligung zur Weitergabe, Widerruf, Makler-Dashboard.
  haengeMaklerAn(app, t);

  // Die nachgebaute Formularseite gibt es nur, solange der Lauf nicht an das echte Dash geht.
  if (t.konfig.ph.ziel === "nachbau") app.route(NACHBAU_PFAD, erstelleNachbau({ praefix: NACHBAU_PFAD }).app);

  app.get("/v/:id/bild/:nummer", (c) => {
    const pfad = bildPfad(t.db, t.konfig.datenOrdner, c.req.param("id"), Number(c.req.param("nummer")));
    if (!pfad) return c.notFound();
    return c.body(new Uint8Array(readFileSync(pfad)), 200, {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    });
  });

  app.notFound((c) => c.html(<Hinweisseite titel="Nicht gefunden" text="Diese Seite gibt es nicht." />, 404));

  app.onError((fehler, c) => {
    t.log("server_fehler", { pfad: c.req.path, fehler: String(fehler) });
    return c.html(
      <Hinweisseite titel="Das hat nicht geklappt" text="Ein Fehler ist aufgetreten. Bitte versuchen Sie es noch einmal." />,
      500,
    );
  });

  return app;
}
