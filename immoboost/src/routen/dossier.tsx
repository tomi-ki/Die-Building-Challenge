import { readFileSync } from "node:fs";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { istMindestens } from "../domain/zustand.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { DossierAngebot, DossierStatus, PrueferListe, PrueferVorgang } from "../views/dossier.js";
import { Hinweisseite } from "../views/ergebnis.js";
import { ladeVorgang } from "../vorgang/dienst.js";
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
} as const;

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
    const dossier = ladeDossier(t, v.id);
    if (!dossier) return c.redirect(`/v/${v.id}/dossier-angebot`, 303);
    return c.html(<DossierStatus v={v} dossier={dossier} lauf={ladeLaeufe(t, v.id)[0] ?? null} nachbau={nachbau} />);
  });

  // ---- Prüfer: Protokoll der Läufe, Ausweg von Hand ----
  app.get("/pruefer", (c) => c.html(<PrueferListe zeilen={listeDossiers(t)} nachbau={nachbau} />));

  const zeigePruefer = (c: C, id: string, status: 200 | 422, meldung?: string) => {
    const v = ladeVorgang(t.db, id);
    const dossier = v ? ladeDossier(t, v.id) : null;
    if (!v || !dossier) return nichtGefunden(c);
    return c.html(
      <PrueferVorgang
        v={v}
        dossier={dossier}
        laeufe={ladeLaeufe(t, v.id)}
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
      const r = nimmHandPdf(t, id, Buffer.from(await datei.arrayBuffer()));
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
