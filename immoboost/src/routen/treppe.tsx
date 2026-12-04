import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Context, Hono } from "hono";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { findeMakler } from "../db.js";
import { istMindestens, type Zustand } from "../domain/zustand.js";
import { ladeMail, listeMails } from "../mail/mailer.js";
import { DRUCK_CSS } from "../pdf/druck-css.js";
import { PdfNichtBereit } from "../pdf/erzeuger.js";
import { baueReport } from "../report/report.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { Angebot, NeueAnzeigeSeite } from "../views/anzeige.js";
import { Ergebnis, Hinweisseite, KeinErgebnis } from "../views/ergebnis.js";
import { CheckLauf, CheckLaufSeite, SchreibLauf, SchreibLaufSeite } from "../views/fortschritt.js";
import { MusterExpose, musterBilder, type MusterExposeInhalt } from "../views/expose.js";
import { Abmelden, PostfachListe, PostfachMail } from "../views/postfach.js";
import { ReportDruck, ReportSeite } from "../views/report.js";
import { ladeVorgang, leseZustand, type VorgangAnsicht } from "../vorgang/dienst.js";
import { bezahleAnzeige, brichAnzeigeAb, exposeFrei, kaufeExpose, ladeNeueAnzeige, starteAnzeige } from "../vorgang/kauf.js";
import { anzeigeStand, checkStand } from "../vorgang/stand.js";
import { bestaetige, fordereReportAn, ladeKontakt, signaturStimmt, widerrufe } from "../vorgang/kontakt.js";
import { ladeWeitergabe } from "../vorgang/weitergabe.js";

const PDF_FUSS = "ImmoBoost-Report · Bessere Anzeige, keine Verkaufsgarantie";

type C = Context<Umgebung>;
type Antwort = Response | Promise<Response>;
type Zugang = { ok: true; v: VorgangAnsicht } | { ok: false; antwort: Antwort };

const EMAIL_MELDUNG: Record<string, string> = {
  email: "Das ist keine gültige E-Mail-Adresse. Bitte prüfen Sie die Schreibweise.",
  zu_oft: "Sie haben die Mail schon mehrmals angefordert. Bitte sehen Sie in Ihrem Postfach nach.",
};

/** Der Report als Seite. Auch die Einwilligung zur Weitergabe zeigt ihn, mit Meldung. */
export function zeigeReport(c: C, t: AppTeile, v: VorgangAnsicht, status: 200 | 422 = 200, meldung?: string): Antwort {
  return c.html(
    <ReportSeite
      v={v}
      r={baueReport(v.eckdaten, v.bewertung!)}
      token={formularToken(t.geheimnis, c.get("sitzung"))}
      weitergabe={ladeWeitergabe(t, v.id)}
      meldung={meldung}
    />,
    status,
  );
}

/** Hängt alle Stufen nach dem Gratis-Check an die App: Report, Postfach, neue Anzeige, Musterexposé. */
export function haengeTreppeAn(app: Hono<Umgebung>, t: AppTeile): void {
  const muster = JSON.parse(
    readFileSync(path.join(t.konfig.demoOrdner, "musterexpose.json"), "utf8"),
  ) as MusterExposeInhalt;
  const musterDateien = new Set(musterBilder(muster));

  const token = (c: C): string => formularToken(t.geheimnis, c.get("sitzung"));

  const nichtGefunden = (c: C): Antwort =>
    c.html(<Hinweisseite titel="Nicht gefunden" text="Diesen Vorgang gibt es nicht. Vielleicht wurde er abgebrochen oder gelöscht." />, 404);

  const abgelaufen = (c: C): Antwort =>
    c.html(
      <Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />,
      403,
    );

  /** Liest das Formular und prüft das Token gegen fremde Aufrufe. null = abgelehnt. */
  const formular = async (c: C): Promise<Record<string, unknown> | null> => {
    const body = await c.req.parseBody();
    return tokenStimmt(t.geheimnis, c.get("sitzung"), body._t) ? body : null;
  };

  /** Lädt den Vorgang und prüft, ob er die Stufe erreicht hat. */
  const zugang = (c: C, stufe: Zustand): Zugang => {
    const v = ladeVorgang(t.db, c.req.param("id") ?? "");
    if (!v) return { ok: false, antwort: nichtGefunden(c) };
    if (!v.bewertung || !istMindestens(v.zustand, stufe)) {
      return {
        ok: false,
        antwort: c.html(
          <Hinweisseite
            titel="Noch nicht freigeschaltet"
            text="Diesen Schritt gibt es erst, wenn der vorige abgeschlossen ist. Der Report zum Beispiel ist erst nach der Bestätigung Ihrer E-Mail-Adresse zu sehen."
            link={{ href: `/v/${v.id}`, text: "Zum Ergebnis" }}
          />,
          403,
        ),
      };
    }
    return { ok: true, v };
  };

  const zeigeErgebnis = (c: C, v: VorgangAnsicht, status: 200 | 422 = 200, meldung?: string): Antwort => {
    // Solange der Check läuft oder wenn er an einem Schritt gescheitert ist, zeigt die Seite die Schritte (AK25, AK28).
    if (v.zustand === "eingegeben" || v.zustand === "kein_ergebnis") {
      const stand = checkStand(t, v.id);
      if (stand) return c.html(<CheckLaufSeite id={v.id} stand={stand} grund={v.fehler} token={token(c)} />);
    }
    if (v.zustand === "kein_ergebnis" || !v.bewertung) return c.html(<KeinErgebnis grund={v.fehler} />);
    const makler = v.maklerKennung ? findeMakler(t.db, v.maklerKennung) : null;
    return c.html(
      <Ergebnis v={v} makler={makler} token={token(c)} kontakt={ladeKontakt(t, v.id)} meldung={meldung} />,
      status,
    );
  };

  // ---- S2: Ergebnis des Gratis-Checks ----
  app.get("/v/:id", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    return v ? zeigeErgebnis(c, v) : nichtGefunden(c);
  });

  // Der Stand des Checks als HTML-Stück. Das Skript der Seite fragt ihn zweimal je Sekunde ab (ADR 0009).
  app.get("/v/:id/stand", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    const stand = v ? checkStand(t, v.id) : null;
    if (!v || !stand) return c.notFound();
    return c.html(<CheckLauf id={v.id} stand={stand} grund={v.fehler} token={token(c)} />);
  });

  // ---- S3: Report gegen bestätigte E-Mail ----
  app.post("/v/:id/email", async (c) => {
    const body = await formular(c);
    if (!body) return abgelaufen(c);
    const id = c.req.param("id");
    const r = await fordereReportAn(t, id, typeof body.email === "string" ? body.email : "");
    if (r.ok || r.grund === "zustand") return c.redirect(`/v/${id}#report`, 303);
    const v = ladeVorgang(t.db, id);
    if (!v) return nichtGefunden(c);
    return zeigeErgebnis(c, v, 422, EMAIL_MELDUNG[r.grund]);
  });

  app.get("/bestaetigen/:token", async (c) => {
    const r = await bestaetige(t, c.req.param("token"));
    if (r.ok) return c.redirect(`/v/${r.id}/report`, 303);
    return c.html(
      <Hinweisseite
        titel={r.grund === "abgelaufen" ? "Dieser Link ist abgelaufen" : "Dieser Link ist ungültig"}
        text="Der Link aus der Mail gilt 24 Stunden und nur für eine Anfrage. Fordern Sie den Report auf Ihrer Ergebnisseite noch einmal an."
      />,
      r.grund === "abgelaufen" ? 410 : 404,
    );
  });

  app.get("/v/:id/report", (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return z.antwort;
    return zeigeReport(c, t, z.v);
  });

  app.get("/v/:id/report.pdf", async (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return z.antwort;
    const datei = path.join(t.konfig.datenOrdner, "pdf", z.v.id, "report.pdf");
    let pdf: Buffer;
    if (existsSync(datei)) {
      pdf = readFileSync(datei);
    } else {
      const seite = await c.html(<ReportDruck v={z.v} r={baueReport(z.v.eckdaten, z.v.bewertung!)} css={DRUCK_CSS} />);
      try {
        pdf = await t.pdf.ausHtml(`<!doctype html>${await seite.text()}`, PDF_FUSS);
      } catch (fehler) {
        if (!(fehler instanceof PdfNichtBereit)) throw fehler;
        t.log("pdf_fehler", { vorgang: z.v.id, fehler: fehler.message });
        return c.html(
          <Hinweisseite
            titel="Das PDF ist gerade nicht verfügbar"
            text="Auf diesem Rechner fehlt der Browser für die PDF-Erzeugung. Der Report steht als Seite bereit."
            link={{ href: `/v/${z.v.id}/report`, text: "Zum Report" }}
          />,
          503,
        );
      }
      mkdirSync(path.dirname(datei), { recursive: true });
      writeFileSync(datei, pdf);
      t.log("pdf", { vorgang: z.v.id, art: "report", bytes: pdf.length });
    }
    return c.body(new Uint8Array(pdf), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="immoboost-report.pdf"',
      "Cache-Control": "private, no-store",
    });
  });

  // ---- Widerruf der Einwilligung für Mails ----
  app.get("/abmelden/:id/:signatur", (c) => {
    const { id, signatur } = c.req.param();
    if (!leseZustand(t.db, id) || !signaturStimmt(t.geheimnis, id, signatur)) return nichtGefunden(c);
    return c.html(<Abmelden id={id} signatur={signatur} token={token(c)} erledigt={false} weitergabe={Boolean(ladeWeitergabe(t, id)?.aktiv)} />);
  });

  app.post("/abmelden/:id/:signatur", async (c) => {
    if (!(await formular(c))) return abgelaufen(c);
    const { id, signatur } = c.req.param();
    if (!widerrufe(t, id, signatur)) return nichtGefunden(c);
    return c.html(<Abmelden id={id} signatur={signatur} token={token(c)} erledigt weitergabe={Boolean(ladeWeitergabe(t, id)?.aktiv)} />);
  });

  // ---- Postfach der Demo: zeigt jede Mail, die verschickt worden wäre ----
  app.get("/postfach", (c) => c.html(<PostfachListe mails={listeMails(t.db)} />));

  app.get("/postfach/:nr", (c) => {
    const mail = ladeMail(t.db, Number(c.req.param("nr")));
    if (!mail) return c.html(<Hinweisseite titel="Nicht gefunden" text="Diese Mail gibt es nicht." />, 404);
    return c.html(<PostfachMail mail={mail} basisUrl={t.konfig.basisUrl} />);
  });

  // ---- S4: neue Anzeige für 15 € (Zahlung simuliert) ----
  app.get("/v/:id/angebot", (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return z.antwort;
    if (istMindestens(z.v.zustand, "anzeige_fertig")) return c.redirect(`/v/${z.v.id}/anzeige`, 303);
    return c.html(
      <Angebot
        v={z.v}
        token={token(c)}
        bezahlt={z.v.zustand === "anzeige_bezahlt"}
        fehler={c.req.query("fehler") === "1"}
        abgebrochen={c.req.query("abgebrochen") === "1"}
      />,
    );
  });

  // Das Schreiben läuft im Hintergrund. Der Aufruf antwortet sofort, die nächste Seite zeigt die Schritte (ADR 0009).
  const starteSchreiben = (c: C, id: string): Response => {
    const start = starteAnzeige(t, id);
    return c.redirect(start.ok || start.grund === "laeuft" ? `/v/${id}/anzeige` : `/v/${id}/angebot`, 303);
  };

  app.post("/v/:id/anzeige-kaufen", async (c) => {
    if (!(await formular(c))) return abgelaufen(c);
    const id = c.req.param("id");
    if (!leseZustand(t.db, id)) return nichtGefunden(c);
    if (!bezahleAnzeige(t, id)) return c.redirect(`/v/${id}/angebot`, 303);
    return starteSchreiben(c, id);
  });

  app.post("/v/:id/anzeige-erzeugen", async (c) => {
    if (!(await formular(c))) return abgelaufen(c);
    const id = c.req.param("id");
    if (!leseZustand(t.db, id)) return nichtGefunden(c);
    return starteSchreiben(c, id);
  });

  // AK29: Der Verkäufer bricht das Schreiben ab. Die Zahlung bleibt, er kann neu schreiben lassen.
  app.post("/v/:id/anzeige-abbrechen", async (c) => {
    if (!(await formular(c))) return abgelaufen(c);
    const id = c.req.param("id");
    if (!leseZustand(t.db, id)) return nichtGefunden(c);
    const steht = await brichAnzeigeAb(t, id);
    return c.redirect(steht ? `/v/${id}/angebot?abgebrochen=1` : `/v/${id}/anzeige`, 303);
  });

  app.get("/v/:id/anzeige", (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return z.antwort;
    if (z.v.zustand === "anzeige_bezahlt") {
      // Bezahlt und noch nicht fertig: Läuft das Schreiben oder ist es an einem Schritt gescheitert, zeigt die Seite die Schritte.
      const stand = anzeigeStand(t, z.v.id);
      if (stand && (stand.status === "laeuft" || stand.status === "fehler")) {
        return c.html(<SchreibLaufSeite v={z.v} stand={stand} token={token(c)} />);
      }
    }
    const dok = istMindestens(z.v.zustand, "anzeige_fertig") ? ladeNeueAnzeige(t, z.v.id) : null;
    if (!dok) return c.redirect(`/v/${z.v.id}/angebot`, 303);
    return c.html(<NeueAnzeigeSeite v={z.v} dok={dok} exposePreisEur={t.konfig.exposePreisEur} />);
  });

  app.get("/v/:id/anzeige/stand", (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return c.notFound();
    const stand = anzeigeStand(t, z.v.id);
    if (!stand) return c.notFound();
    return c.html(<SchreibLauf v={z.v} stand={stand} token={token(c)} />);
  });

  // ---- S5: Musterexposé, gratis oder gegen simulierte Zahlung (Schalter EXPOSE_PREIS_EUR) ----
  app.get("/v/:id/expose", (c) => {
    const z = zugang(c, "report_fertig");
    if (!z.ok) return z.antwort;
    const zurueck = istMindestens(z.v.zustand, "anzeige_fertig") ? `/v/${z.v.id}/anzeige` : `/v/${z.v.id}/report`;
    return c.html(
      <MusterExpose
        v={z.v}
        m={muster}
        frei={exposeFrei(t, z.v.id)}
        preisEur={t.konfig.exposePreisEur}
        token={token(c)}
        zurueck={zurueck}
        dossierFrei={istMindestens(z.v.zustand, "anzeige_fertig")}
      />,
    );
  });

  // Öffentlich von der Startseite aus (AK51), solange das Muster nichts kostet. Mit Preis bleibt es hinter dem Kauf.
  app.get("/musterexpose", (c) => {
    if (t.konfig.exposePreisEur > 0) return c.notFound();
    return c.html(<MusterExpose m={muster} frei={true} preisEur={0} token="" zurueck="/" dossierFrei={false} />);
  });

  app.post("/v/:id/expose-kaufen", async (c) => {
    if (!(await formular(c))) return abgelaufen(c);
    const id = c.req.param("id");
    if (!kaufeExpose(t, id)) return nichtGefunden(c);
    return c.redirect(`/v/${id}/expose`, 303);
  });

  app.get("/muster/bild/:datei", (c) => {
    const datei = c.req.param("datei");
    if (!musterDateien.has(datei)) return c.notFound();
    return c.body(new Uint8Array(readFileSync(path.join(t.konfig.demoOrdner, "bilder", datei))), 200, {
      // Fotos sind JPG, die zwei Grundrisse sind selbst gezeichnete SVG ohne Skript.
      "Content-Type": datei.endsWith(".svg") ? "image/svg+xml" : "image/jpeg",
      "Cache-Control": "public, max-age=3600",
    });
  });
}
