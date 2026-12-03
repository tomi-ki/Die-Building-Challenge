import { readFileSync } from "node:fs";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { istMindestens } from "../domain/zustand.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { DossierAngebot, DossierStatus, PrueferListe, PrueferVorgang } from "../views/dossier.js";
import { Hinweisseite } from "../views/ergebnis.js";
import { ladeVorgang, type VorgangAnsicht } from "../vorgang/dienst.js";
import { baueHausdossier, gibFrei, hausdossierPfad, ladePruefungen, sendeDossier, weiseZurueck, type BauGrund } from "../vorgang/freigabe.js";
import { ladeWeitergabe } from "../vorgang/weitergabe.js";
import {
  baueEingabe,
  kaufeDossier,
  ladeDossier,
  ladeLaeufe,
  listeDossiers,
  MAX_PDF_BYTES,
  nimmHandPdf,
  phPdfPfad,
  screenshotPfad,
  starteLauf,
} from "../vorgang/dossier.js";

type C = Context<Umgebung>;

const UPLOAD_MELDUNG = {
  zustand: "In diesem Stand nimmt das Dossier kein PDF an.",
  kein_pdf: "Die Datei ist kein PDF.",
  zu_gross: "Die Datei ist größer als 30 MB.",
  unlesbar: "Die Datei lässt sich nicht als PDF lesen. Sie ist beschädigt oder mit einem Passwort geschützt.",
} as const;

const BAU_MELDUNG: Record<BauGrund | "laeuft" | "geaendert", string> = {
  zustand: "In diesem Stand gibt es kein Hausdossier zur Freigabe.",
  kein_pdf: "Das PriceHubble-PDF fehlt. Bitte ein PDF hochladen oder den Lauf noch einmal starten.",
  ph_unlesbar: "Das PriceHubble-PDF lässt sich nicht lesen. Bitte ein neues PDF von Hand hochladen.",
  pdf_nicht_bereit: "Auf diesem Rechner fehlt der Browser für die PDF-Erzeugung. Abhilfe: npm run einrichten",
  laeuft: "Die Freigabe läuft schon. Bitte die Seite neu laden.",
  geaendert: "Das Dossier hat sich geändert, seit Sie die Seite geöffnet haben. Bitte die Vorschau noch einmal prüfen und dann freigeben.",
};

const PDF_KOPF = {
  "Content-Type": "application/pdf",
  "Content-Disposition": 'inline; filename="immoboost-hausdossier.pdf"',
  "Cache-Control": "private, no-store",
};

/** Die Seite des Verkäufers zum Hausdossier. Auch die Einwilligung zur Weitergabe zeigt sie, mit Meldung. */
export function zeigeDossierStatus(c: C, t: AppTeile, v: VorgangAnsicht, status: 200 | 422 = 200, meldung?: string) {
  const dossier = ladeDossier(t, v.id);
  if (!dossier) return c.redirect(`/v/${v.id}/dossier-angebot`, 303);
  return c.html(
    <DossierStatus
      v={v}
      dossier={dossier}
      lauf={ladeLaeufe(t, v.id)[0] ?? null}
      nachbau={t.ph.ziel === "nachbau"}
      token={formularToken(t.geheimnis, c.get("sitzung"))}
      weitergabe={ladeWeitergabe(t, v.id)}
      meldung={meldung}
    />,
    status,
  );
}

/** Hängt die Stufe 300 € an die App: Angebot, Kauf, Stand für den Verkäufer und die Ansicht des Prüfers. */
export function haengeDossierAn(app: Hono<Umgebung>, t: AppTeile): void {
  const nachbau = t.ph.ziel === "nachbau";
  const token = (c: C): string => formularToken(t.geheimnis, c.get("sitzung"));
  const nichtGefunden = (c: C) => c.html(<Hinweisseite titel="Nicht gefunden" text="Dieses Hausdossier gibt es nicht." />, 404);
  const abgelaufen = (c: C) =>
    c.html(
      <Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />,
      403,
    );

  // ---- S6: Angebot und Kauf (Zahlung simuliert) ----
  app.get("/v/:id/dossier-angebot", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    if (istMindestens(v.zustand, "dossier_bezahlt")) return c.redirect(`/v/${v.id}/dossier`, 303);
    const e = v.zustand === "anzeige_fertig" ? baueEingabe(t, v.id, "") : null;
    if (!e) {
      return c.html(
        <Hinweisseite
          titel="Noch nicht freigeschaltet"
          text="Das Hausdossier baut auf Ihrer neuen Anzeige auf. Bitte schließen Sie zuerst diesen Schritt ab."
          link={{ href: `/v/${v.id}`, text: "Zum Ergebnis" }}
        />,
        403,
      );
    }
    return c.html(<DossierAngebot v={v} token={token(c)} e={e} strasse="" nachbau={nachbau} />);
  });

  app.post("/v/:id/dossier-kaufen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    const v = ladeVorgang(t.db, id);
    if (!v) return nichtGefunden(c);
    const strasse = typeof body.strasse === "string" ? body.strasse.trim().slice(0, 80) : "";
    const r = kaufeDossier(t, id, strasse);
    if (!r.ok && r.grund === "strasse") {
      const e = baueEingabe(t, id, "");
      if (!e) return nichtGefunden(c);
      return c.html(
        <DossierAngebot
          v={v}
          token={token(c)}
          e={e}
          strasse={strasse}
          nachbau={nachbau}
          meldung="Bitte geben Sie Straße und Hausnummer an, zum Beispiel „Am Hang 12“. Oder lassen Sie das Feld leer."
        />,
        422,
      );
    }
    // Der Lauf arbeitet im Hintergrund. Die nächste Seite zeigt den Stand und lädt sich selbst neu.
    if (r.ok) starteLauf(t, id);
    return c.redirect(istMindestens(ladeVorgang(t.db, id)?.zustand ?? v.zustand, "dossier_bezahlt") ? `/v/${id}/dossier` : `/v/${id}/dossier-angebot`, 303);
  });

  app.get("/v/:id/dossier", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    return zeigeDossierStatus(c, t, v);
  });

  // AK15: Der Verkäufer bekommt das Dossier erst nach der Freigabe durch einen Menschen.
  app.get("/v/:id/hausdossier.pdf", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    const pfad = hausdossierPfad(t, v.id);
    if (!pfad) {
      return c.html(
        <Hinweisseite
          titel="Noch nicht freigegeben"
          text="Ein Hausdossier gibt es erst, wenn ein Mensch aus unserem Team es geprüft und freigegeben hat."
          link={{ href: `/v/${v.id}`, text: "Zum Ergebnis" }}
        />,
        403,
      );
    }
    return c.body(new Uint8Array(readFileSync(pfad)), 200, PDF_KOPF);
  });

  // ---- Prüfer: Freigabe, Protokoll der Läufe, Ausweg von Hand. Die Anmeldung erzwingt routen/konto.tsx. ----
  app.get("/pruefer", (c) => c.html(<PrueferListe zeilen={listeDossiers(t)} nachbau={nachbau} konto={c.get("konto")!} token={token(c)} />));

  const zeigePruefer = (c: C, id: string, status: 200 | 422 | 503, meldung?: string) => {
    const v = ladeVorgang(t.db, id);
    const dossier = v ? ladeDossier(t, v.id) : null;
    if (!v || !dossier) return nichtGefunden(c);
    return c.html(
      <PrueferVorgang
        v={v}
        dossier={dossier}
        laeufe={ladeLaeufe(t, v.id)}
        pruefungen={ladePruefungen(t, v.id)}
        konto={c.get("konto")!}
        token={token(c)}
        nachbau={nachbau}
        belegt={t.phSperre.aktiv !== null}
        meldung={meldung}
      />,
      status,
    );
  };

  app.get("/pruefer/:id", (c) => zeigePruefer(c, c.req.param("id"), 200));

  app.get("/pruefer/:id/lauf/:lauf/:datei", (c) => {
    const pfad = screenshotPfad(t, c.req.param("id"), Number(c.req.param("lauf")), c.req.param("datei"));
    if (!pfad) return c.notFound();
    return c.body(new Uint8Array(readFileSync(pfad)), 200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" });
  });

  app.get("/pruefer/:id/pricehubble.pdf", (c) => {
    const pfad = phPdfPfad(t, c.req.param("id"));
    if (!pfad) return c.notFound();
    return c.body(new Uint8Array(readFileSync(pfad)), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="pricehubble.pdf"',
      "Cache-Control": "private, no-store",
    });
  });

  // AK14 und AK15: Vor der Freigabe baut jeder Aufruf die Vorschau neu, danach kommt das abgelegte Dossier.
  app.get("/pruefer/:id/hausdossier.pdf", async (c) => {
    const id = c.req.param("id");
    const v = ladeVorgang(t.db, id);
    if (!v || !ladeDossier(t, id)) return c.notFound();
    const fertig = hausdossierPfad(t, id);
    if (fertig) return c.body(new Uint8Array(readFileSync(fertig)), 200, PDF_KOPF);
    if (v.zustand !== "dossier_entwurf") return c.notFound();
    const bau = await baueHausdossier(t, id, { art: "offen" });
    if (!bau.ok) {
      return c.html(
        <Hinweisseite titel="Keine Vorschau" text={BAU_MELDUNG[bau.grund]} link={{ href: `/pruefer/${id}`, text: "Zurück zum Dossier" }} />,
        bau.grund === "pdf_nicht_bereit" ? 503 : 422,
      );
    }
    return c.body(new Uint8Array(bau.pdf), 200, PDF_KOPF);
  });

  app.post("/pruefer/:id/freigeben", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = await gibFrei(t, id, c.get("konto")!.name, typeof body.stand === "string" ? body.stand : undefined);
    if (!r.ok) return zeigePruefer(c, id, r.grund === "pdf_nicht_bereit" ? 503 : 422, BAU_MELDUNG[r.grund]);
    return c.redirect(`/pruefer/${id}`, 303);
  });

  app.post("/pruefer/:id/zurueckweisen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = weiseZurueck(t, id, c.get("konto")!.name, typeof body.grund === "string" ? body.grund : "");
    if (!r.ok) {
      return zeigePruefer(c, id, 422, r.grund === "grund" ? "Bitte einen Grund angeben, mindestens ein paar Worte." : "In diesem Stand lässt sich nichts zurückweisen.");
    }
    return c.redirect(`/pruefer/${id}`, 303);
  });

  app.post("/pruefer/:id/senden", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    try {
      const r = await sendeDossier(t, id);
      if (!r.ok) return zeigePruefer(c, id, 422, "In diesem Stand gibt es nichts zu senden.");
    } catch (fehler) {
      t.log("mail_fehler", { vorgang: id, art: "dossier", fehler: String(fehler).split("\n")[0] });
      return zeigePruefer(c, id, 503, "Der Versand hat wieder nicht geklappt. Bitte später noch einmal versuchen.");
    }
    return c.redirect(`/pruefer/${id}`, 303);
  });

  app.post(
    "/pruefer/:id/hand-upload",
    bodyLimit({
      maxSize: MAX_PDF_BYTES + 1024 * 1024,
      onError: (c) => c.html(<Hinweisseite titel="Zu viele Daten" text={UPLOAD_MELDUNG.zu_gross} />, 413),
    }),
    async (c) => {
      const body = await c.req.parseBody();
      if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
      const id = c.req.param("id");
      if (!ladeDossier(t, id)) return nichtGefunden(c);
      const datei = body.pdf;
      if (!(datei instanceof File)) return zeigePruefer(c, id, 422, UPLOAD_MELDUNG.kein_pdf);
      const r = await nimmHandPdf(t, id, Buffer.from(await datei.arrayBuffer()));
      if (!r.ok) return zeigePruefer(c, id, 422, UPLOAD_MELDUNG[r.grund]);
      return c.redirect(`/pruefer/${id}`, 303);
    },
  );

  app.post("/pruefer/:id/neu-starten", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = starteLauf(t, id);
    if (!r.ok) {
      return zeigePruefer(
        c,
        id,
        422,
        r.grund === "belegt"
          ? "Gerade läuft ein anderer Lauf. Es läuft immer nur einer."
          : r.grund === "doppelt"
            ? "Ein früherer Lauf hat im Dash schon auf „Dossier anlegen“ geklickt. Ein neuer Lauf würde ein zweites Dossier anlegen. Bitte das Dossier im Dash von Hand als PDF exportieren und hier hochladen."
            : "In diesem Stand startet kein Lauf.",
      );
    }
    return c.redirect(`/pruefer/${id}`, 303);
  });
}
