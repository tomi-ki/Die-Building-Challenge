import type { Context, Hono } from "hono";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { Hinweisseite } from "../views/ergebnis.js";
import { MaklerDashboard, WeitergabeWiderruf } from "../views/makler.js";
import { istMindestens } from "../domain/zustand.js";
import { ladeVorgang, leseZustand } from "../vorgang/dienst.js";
import { ladeDossier } from "../vorgang/dossier.js";
import { zeigeDossierStatus } from "./dossier.js";
import { zeigeReport } from "./treppe.js";
import { aendereLead, ladeWeitergabe, listeLeads, weitergabeSignaturStimmt, widerrufeWeitergabe, willigeEin, type EinwilligungErgebnis } from "../vorgang/weitergabe.js";

type C = Context<Umgebung>;

export const WEITERGABE_MELDUNG: Record<Exclude<EinwilligungErgebnis, { ok: true }>["grund"], string> = {
  haken: "Bitte setzen Sie das Häkchen, wenn Ihr Kontakt weitergegeben werden soll. Ohne Häkchen speichern wir nichts.",
  telefon: "Die Telefonnummer sieht nicht richtig aus. Bitte nur Ziffern, Leerzeichen und + ( ) / - verwenden oder das Feld leer lassen.",
  kein_kontakt: "Es gibt keine bestätigte E-Mail-Adresse, die wir weitergeben könnten.",
  kein_makler: "Zu diesem Vorgang gibt es keinen Makler.",
  schon: "Sie haben schon eingewilligt.",
};

/** S7: Einwilligung und Widerruf auf der Seite des Verkäufers, Dashboard für den angemeldeten Makler. */
export function haengeMaklerAn(app: Hono<Umgebung>, t: AppTeile): void {
  const token = (c: C): string => formularToken(t.geheimnis, c.get("sitzung"));
  const nichtGefunden = (c: C) => c.html(<Hinweisseite titel="Nicht gefunden" text="Diese Seite gibt es nicht." />, 404);
  const abgelaufen = (c: C) =>
    c.html(<Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />, 403);
  const zurueck = (wert: unknown): "report" | "dossier" => (wert === "dossier" ? "dossier" : "report");

  // ---- AK16: Einwilligung des Verkäufers, eigenes Formular ----
  app.post("/v/:id/weitergabe", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    const v = ladeVorgang(t.db, id);
    // Die Frage gibt es erst ab dem Report: Vorher gibt es keinen bestätigten Kontakt, der weitergehen könnte.
    if (!v?.bewertung || !istMindestens(v.zustand, "report_fertig") || !ladeWeitergabe(t, id)) return nichtGefunden(c);
    const wohin = zurueck(body.zurueck) === "dossier" && ladeDossier(t, id) ? "dossier" : "report";
    const r = await willigeEin(t, id, {
      haken: body.haken === "ja",
      name: typeof body.name === "string" ? body.name : "",
      telefon: typeof body.telefon === "string" ? body.telefon : "",
    });
    if (!r.ok && r.grund !== "schon") {
      const meldung = WEITERGABE_MELDUNG[r.grund];
      return wohin === "dossier" ? zeigeDossierStatus(c, t, v, 422, meldung) : zeigeReport(c, t, v, 422, meldung);
    }
    return c.redirect(`/v/${id}/${wohin}#makler`, 303);
  });

  // ---- AK18: Widerruf auf der Seite des Verkäufers ----
  app.post("/v/:id/weitergabe-widerrufen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!leseZustand(t.db, id)) return nichtGefunden(c);
    widerrufeWeitergabe(t, id);
    return c.redirect(`/v/${id}/${zurueck(body.zurueck)}#makler`, 303);
  });

  // ---- AK18: Widerruf über den Link aus der Mail ----
  app.get("/weitergabe-widerrufen/:id/:signatur", (c) => {
    const { id, signatur } = c.req.param();
    if (!leseZustand(t.db, id) || !weitergabeSignaturStimmt(t.geheimnis, id, signatur)) return nichtGefunden(c);
    return c.html(<WeitergabeWiderruf id={id} signatur={signatur} token={token(c)} erledigt={false} />);
  });

  app.post("/weitergabe-widerrufen/:id/:signatur", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const { id, signatur } = c.req.param();
    if (!leseZustand(t.db, id) || !weitergabeSignaturStimmt(t.geheimnis, id, signatur)) return nichtGefunden(c);
    widerrufeWeitergabe(t, id);
    return c.html(<WeitergabeWiderruf id={id} signatur={signatur} token={token(c)} erledigt />);
  });

  // ---- AK17: Dashboard. Die Anmeldung als Makler erzwingt routen/konto.tsx. ----
  const zeigeDashboard = (c: C, status: 200 | 422, fehler?: { kennung: string; meldung: string }) => {
    const konto = c.get("konto")!;
    return c.html(
      <MaklerDashboard
        konto={konto}
        token={token(c)}
        // Die Kennung kommt aus der Sitzung, nie aus der Anfrage: Ein Makler sieht nur eigene Kontakte.
        leads={listeLeads(t, konto.kennung)}
        werbeLink={`${t.konfig.basisUrl}/?m=${konto.kennung}`}
        fehler={fehler}
      />,
      status,
    );
  };

  app.get("/makler", (c) => zeigeDashboard(c, 200));

  // :kennung ist die Kennung des Leads, nicht die Vorgangs-ID des Verkäufers.
  app.post("/makler/lead/:kennung", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const kennung = c.req.param("kennung");
    const r = aendereLead(t, c.get("konto")!.kennung, kennung, {
      status: typeof body.status === "string" ? body.status : "",
      notiz: typeof body.notiz === "string" ? body.notiz : "",
    });
    if (!r.ok && r.grund === "unbekannt") return nichtGefunden(c);
    if (!r.ok) return zeigeDashboard(c, 422, { kennung, meldung: "Diesen Status gibt es nicht." });
    return c.redirect("/makler", 303);
  });
}
