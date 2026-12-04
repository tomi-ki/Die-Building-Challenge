import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { istGalerieAktion } from "../domain/galerie.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { BildwerkstattSeite } from "../views/bildwerkstatt.js";
import { Hinweisseite } from "../views/ergebnis.js";
import {
  aendereGalerie,
  baueAuftrag,
  deckelStand,
  demoBilderOrdner,
  entscheide,
  hellAlleAuf,
  kiBildPfad,
  ladeDemoBilder,
  ladeGalerie,
  ladeHerausgenommene,
  ladeKiBilder,
  MAX_KI_BILD_BYTES,
  nimmHandBild,
  schliesseBildwerkstatt,
  type BildZiel,
  type HandErgebnis,
} from "../vorgang/bildwerkstatt.js";
import { ladeVorgang } from "../vorgang/dienst.js";
import { ladeDossier, starteLauf } from "../vorgang/dossier.js";

type C = Context<Umgebung>;

const ZU = "Die Bildwerkstatt dieses Vorgangs ist abgeschlossen. Die Auswahl steht fest.";

const HAND_MELDUNG: Record<Exclude<HandErgebnis, { ok: true }>["grund"], string> = {
  zustand: ZU,
  buchung: "Die Buchung fehlt.",
  bezug: "Bitte das Foto der Anzeige wählen, zu dem die aufgewertete Fassung gehört.",
  motiv: "Bitte ein Motiv wählen, für das es ein Beispielbild gibt.",
  bild: "Die Datei ist kein lesbares Bild. Erlaubt sind JPG, PNG und WebP bis 25 MB.",
  credits: "Bitte die verbrauchten Credits als Zahl von 0 bis 50 angeben.",
  tagesdeckel: "Der Tagesdeckel ist erreicht. Heute nimmt die Bildwerkstatt kein weiteres KI-Bild an.",
  dossier_voll: "Dieses Dossier hat die Höchstzahl an KI-Bildern erreicht.",
};

/**
 * Hängt die Prüfer-Seite der Bildwerkstatt an (AK35). Alles liegt unter /pruefer und damit hinter der
 * Prüfer-Anmeldung (routen/konto.tsx). Die Befehle der Claude-Session laufen nicht hier, sondern über
 * scripts/bild.ts direkt auf der Datenbank.
 */
export function haengeBildwerkstattAn(app: Hono<Umgebung>, t: AppTeile): void {
  const token = (c: C): string => formularToken(t.geheimnis, c.get("sitzung"));
  const nichtGefunden = (c: C) => c.html(<Hinweisseite titel="Nicht gefunden" text="Diese Bildwerkstatt gibt es nicht." />, 404);
  const abgelaufen = (c: C) => c.html(<Hinweisseite titel="Formular abgelaufen" text="Bitte laden Sie die Seite neu und versuchen Sie es noch einmal." />, 403);

  const zeige = (c: C, id: string, status: 200 | 422, meldung?: string) => {
    const v = ladeVorgang(t.db, id);
    const dossier = v ? ladeDossier(t, v.id) : null;
    const auftrag = v ? baueAuftrag(t, v.id) : null;
    if (!v || !dossier || !auftrag) return nichtGefunden(c);
    const kiBilder = ladeKiBilder(t, v.id);
    return c.html(
      <BildwerkstattSeite
        v={v}
        dossier={dossier}
        auftrag={auftrag}
        kiBilder={kiBilder}
        galerie={ladeGalerie(t, v.id)}
        herausgenommen={ladeHerausgenommene(t, v.id)}
        deckel={deckelStand(t, v.id)}
        modelle={t.konfig.bilder.modelle}
        demoSatz={v.quelle === "demo" && !kiBilder.some((k) => k.herkunft === "demo") && existsSync(path.join(demoBilderOrdner(t.konfig.demoOrdner), "bilder.json"))}
        konto={c.get("konto")!}
        token={token(c)}
        meldung={meldung}
      />,
      status,
    );
  };

  app.get("/pruefer/:id/bilder", (c) => zeige(c, c.req.param("id"), 200));

  app.get("/pruefer/:id/bilder/ki/:kid", (c) => {
    const pfad = kiBildPfad(t, c.req.param("id"), Number(c.req.param("kid")));
    if (!pfad) return c.notFound();
    return c.body(new Uint8Array(readFileSync(pfad)), 200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" });
  });

  app.post("/pruefer/:id/bilder/:kid/entscheiden", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const e = body.entscheidung;
    if (e !== "angenommen" && e !== "verworfen") return zeige(c, id, 422, "Bitte annehmen oder verwerfen.");
    const r = entscheide(t, id, Number(c.req.param("kid")), c.get("konto")!.name, e);
    if (!r.ok) return zeige(c, id, 422, r.grund === "zustand" ? ZU : "Dieses Bild gibt es nicht.");
    return c.redirect(`/pruefer/${id}/bilder`, 303);
  });

  app.post("/pruefer/:id/bilder/galerie", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const aktion = typeof body.aktion === "string" ? body.aktion : "";
    const nummer = Number(typeof body.nummer === "string" ? body.nummer : "");
    if (!istGalerieAktion(aktion) || !Number.isInteger(nummer)) return zeige(c, id, 422, "Diese Änderung an der Galerie gibt es nicht.");
    const r = aendereGalerie(t, id, nummer, aktion);
    if (!r.ok) return zeige(c, id, 422, ZU);
    return c.redirect(`/pruefer/${id}/bilder`, 303);
  });

  // 0.9.0: Ist-Fassungen ohne KI. Jedes Foto der Anzeige wird auf diesem Rechner heller und klarer gerechnet.
  app.post("/pruefer/:id/bilder/aufhellen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = await hellAlleAuf(t, id);
    if (!r.ok) return zeige(c, id, 422, ZU);
    return c.redirect(`/pruefer/${id}/bilder`, 303);
  });

  app.post("/pruefer/:id/bilder/demo", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = await ladeDemoBilder(t, id);
    if (!r.ok) {
      const text = { zustand: ZU, keine_demo: "Für diesen Vorgang gibt es keine Beispiel-Bilder.", schon_da: "Die Beispiel-Bilder sind schon geladen.", dossier_voll: HAND_MELDUNG.dossier_voll };
      return zeige(c, id, 422, text[r.grund]);
    }
    return c.redirect(`/pruefer/${id}/bilder`, 303);
  });

  app.post(
    "/pruefer/:id/bilder/hand-upload",
    bodyLimit({
      maxSize: MAX_KI_BILD_BYTES + 1024 * 1024,
      onError: (c) => c.html(<Hinweisseite titel="Zu viele Daten" text="Das Bild ist größer als 25 MB." />, 413),
    }),
    async (c) => {
      const body = await c.req.parseBody();
      if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
      const id = c.req.param("id");
      if (!ladeDossier(t, id)) return nichtGefunden(c);
      const text = (name: string): string => (typeof body[name] === "string" ? (body[name] as string).trim().slice(0, 80) : "");
      const datei = body.bild;
      if (!(datei instanceof File)) return zeige(c, id, 422, HAND_MELDUNG.bild);
      const bezug = text("bezug") === "" ? Number.NaN : Number(text("bezug"));
      const ziel: BildZiel = text("art") === "vorlage" ? { art: "vorlage", motiv: text("motiv") } : { art: text("art") === "einrichtung" ? "einrichtung" : "aufgewertet", bezug };
      const r = await nimmHandBild(t, id, { daten: Buffer.from(await datei.arrayBuffer()), modell: text("modell"), credits: Number(text("credits").replace(",", ".") || "0"), ...ziel });
      if (!r.ok) return zeige(c, id, 422, HAND_MELDUNG[r.grund]);
      return c.redirect(`/pruefer/${id}/bilder`, 303);
    },
  );

  // AK32: Der Abschluss gibt den PriceHubble-Lauf frei und startet ihn. Ist die Sperre belegt, startet er danach von selbst.
  app.post("/pruefer/:id/bilder/abschliessen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const modus = body.modus;
    if (modus !== "freigegeben" && modus !== "ohne_ki") return zeige(c, id, 422, "Bitte einen der beiden Wege wählen.");
    const r = await schliesseBildwerkstatt(t, id, c.get("konto")!.name, modus);
    if (!r.ok) {
      return zeige(c, id, 422, r.grund === "offen" ? "Über mindestens ein Bild ist noch nicht entschieden. Bitte erst jedes Bild annehmen oder verwerfen." : ZU);
    }
    starteLauf(t, id);
    return c.redirect(`/pruefer/${id}`, 303);
  });
}
