import { readFileSync } from "node:fs";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppTeile, Umgebung } from "../app-typen.js";
import { istMindestens } from "../domain/zustand.js";
import { formularToken, tokenStimmt } from "../sitzung.js";
import { DossierAngebot, DossierStatus, PrueferListe, PrueferVorgang } from "../views/dossier.js";
import { DossierLauf } from "../views/fortschritt.js";
import { dossierStand } from "../vorgang/stand.js";
import { Hinweisseite } from "../views/ergebnis.js";
import { ladeVorgang, type VorgangAnsicht } from "../vorgang/dienst.js";
import { leseNachtrag, type NachtragFeld } from "../ph/felder.js";
import { baueHausdossier, gibFrei, hausdossierPfad, ladePruefungen, sendeDossier, weiseZurueck, type FreigabeGrund } from "../vorgang/freigabe.js";
import { ladeWeitergabe } from "../vorgang/weitergabe.js";
import {
  baueEingabe,
  brauchtMarktwert,
  exportZiel,
  starteNurExport,
  zeigtNachbau,
  brichDossierAb,
  starteNachAbbruch,
  kaufeDossier,
  ladeDossier,
  ladeLaeufe,
  listeDossiers,
  MAX_PDF_BYTES,
  nimmHandPdf,
  phPdfPfad,
  screenshotPfad,
  setzeLetzteSeite,
  setzeMarktwert,
  trageMarktwertVor,
  starteLauf,
  type MarktwertErgebnis,
} from "../vorgang/dossier.js";

type C = Context<Umgebung>;

const UPLOAD_MELDUNG = {
  zustand: "In diesem Stand nimmt das Dossier kein PDF an.",
  kein_pdf: "Die Datei ist kein PDF.",
  zu_gross: "Die Datei ist größer als 30 MB.",
  unlesbar: "Die Datei lässt sich nicht als PDF lesen. Sie ist beschädigt oder mit einem Passwort geschützt.",
  zu_kurz: "Das PDF hat weniger als drei Seiten. Der PriceHubble-Report hat ein Deckblatt, eine letzte Seite mit dem Ansprechpartner und dazwischen mindestens eine Seite.",
} as const;

const MARKTWERT_MELDUNG: Record<Exclude<MarktwertErgebnis, { ok: true }>["grund"], string> = {
  zustand: "In diesem Stand lässt sich kein Marktwert eintragen.",
  nachbau: "Teil 1 ist ein Platzhalter der nachgebauten Seite. Dort gibt es keinen Marktwert abzulesen.",
  zahl: "Bitte alle drei Werte als ganze Euro-Beträge eintragen, zum Beispiel 512.000.",
  bereich: "Die Werte liegen außerhalb des plausiblen Bereichs von 10.000 € bis 50.000.000 €.",
  reihenfolge: "Die Reihenfolge stimmt nicht. Es muss gelten: untere Grenze ≤ Marktwert ≤ obere Grenze.",
};

const NACHTRAG_FELDER: NachtragFeld[] = ["strasse", "objektart", "baujahr", "wohnflaeche", "grundstueck", "plz", "ort"];

const BAU_MELDUNG: Record<FreigabeGrund, string> = {
  marktwert_fehlt:
    "Zu diesem PriceHubble-PDF fehlt der Marktwert. Bitte Marktwert, untere und obere Grenze aus dem PDF eintragen, die Vorschau prüfen und dann freigeben.",
  letzte_seite_fehlt:
    "Die Entscheidung zur letzten Seite des PriceHubble-Reports fehlt. Bitte das PDF öffnen, die letzte Seite ansehen, entscheiden, die Vorschau prüfen und dann freigeben.",
  marke_sichtbar:
    "Auf einer Seite des PriceHubble-PDF steht der Name PriceHubble im sichtbaren Teil, nicht nur in der Fußzeile. Das Hausdossier nennt den Dienst nicht. Bitte die Vorschau ansehen und ein PDF ohne diese Stelle von Hand hochladen oder den Vorgang zurückweisen.",
  zustand: "In diesem Stand gibt es kein Hausdossier zur Freigabe.",
  kein_pdf: "Das PriceHubble-PDF fehlt. Bitte ein PDF hochladen oder den Lauf noch einmal starten.",
  ph_unlesbar: "Das PriceHubble-PDF lässt sich nicht lesen oder hat weniger als drei Seiten. Bitte ein neues PDF von Hand hochladen.",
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
export function zeigeDossierStatus(c: C, t: AppTeile, v: VorgangAnsicht, status: 200 | 422 = 200, meldung?: string, laufMeldung?: string) {
  const dossier = ladeDossier(t, v.id);
  if (!dossier) return c.redirect(`/v/${v.id}/dossier-angebot`, 303);
  return c.html(
    <DossierStatus
      v={v}
      dossier={dossier}
      stand={dossierStand(t, v.id)}
      nachbau={zeigtNachbau(t, v.id, dossier)}
      token={formularToken(t.geheimnis, c.get("sitzung"))}
      weitergabe={ladeWeitergabe(t, v.id)}
      meldung={meldung}
      laufMeldung={laufMeldung}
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
    return c.html(<DossierAngebot v={v} token={token(c)} e={e} nachbau={nachbau} />);
  });

  app.post("/v/:id/dossier-kaufen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    const v = ladeVorgang(t.db, id);
    if (!v) return nichtGefunden(c);
    // Was der Verkäufer einträgt, wird geprüft. Stimmt etwas nicht, bleibt alles im Formular stehen und nichts ist gekauft.
    const werte: Partial<Record<NachtragFeld, string>> = {};
    for (const feld of NACHTRAG_FELDER) {
      const roh = body[feld];
      if (typeof roh === "string") werte[feld] = roh.trim().slice(0, 80);
    }
    const { nachtrag, fehler } = leseNachtrag(werte);
    const nochmal = (f: Partial<Record<NachtragFeld, string>>, meldung: string) => {
      const e = baueEingabe(t, id, "");
      if (!e) return nichtGefunden(c);
      return c.html(<DossierAngebot v={v} token={token(c)} e={e} werte={werte} fehler={f} nachbau={nachbau} meldung={meldung} />, 422);
    };
    if (Object.keys(fehler).length > 0) return nochmal(fehler, "Bitte prüfen Sie die markierten Angaben. Gekauft ist noch nichts.");
    const r = kaufeDossier(t, id, nachtrag);
    if (!r.ok && r.grund === "strasse") return nochmal({ strasse: "Bitte Straße und Hausnummer angeben, zum Beispiel „Am Hang 12“." }, "Gekauft ist noch nichts.");
    if (!r.ok && r.grund === "adresse") {
      return nochmal(
        {},
        "Bitte tragen Sie Straße und Hausnummer ein. Für Ihre Postleitzahl haben wir keine Näherung hinterlegt, und wir raten keine Adresse. Gekauft ist noch nichts.",
      );
    }
    // Der Lauf startet nicht mehr von selbst (AK32): Erst schließt der Prüfer die Bildwerkstatt ab.
    return c.redirect(istMindestens(ladeVorgang(t.db, id)?.zustand ?? v.zustand, "dossier_bezahlt") ? `/v/${id}/dossier` : `/v/${id}/dossier-angebot`, 303);
  });

  app.get("/v/:id/dossier", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    return zeigeDossierStatus(c, t, v);
  });

  // Der Stand des Laufs als HTML-Stück. Das Skript der Seite fragt ihn zweimal je Sekunde ab (ADR 0009).
  app.get("/v/:id/dossier/stand", (c) => {
    const v = ladeVorgang(t.db, c.req.param("id"));
    const stand = v ? dossierStand(t, v.id) : null;
    if (!v || !stand) return c.notFound();
    return c.html(<DossierLauf id={v.id} stand={stand} token={token(c)} />);
  });

  // AK29: Abbrechen geht nur, solange bei PriceHubble noch nichts angelegt ist. Die Zahlung bleibt.
  app.post("/v/:id/dossier-abbrechen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    const r = await brichDossierAb(t, v.id);
    const danach = ladeVorgang(t.db, v.id) ?? v;
    if (r.ok || r.grund === "zustand") return c.redirect(`/v/${v.id}/dossier`, 303);
    return zeigeDossierStatus(
      c,
      t,
      danach,
      422,
      undefined,
      r.grund === "zu_spaet"
        ? "Abbrechen ging nicht mehr: Das Dossier wurde bei PriceHubble schon angelegt."
        : "Der Lauf hat noch nicht angehalten. Bitte sehen Sie gleich noch einmal nach.",
    );
  });

  // Nach einem eigenen Abbruch startet der Verkäufer die Erstellung selbst neu.
  app.post("/v/:id/dossier-starten", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const v = ladeVorgang(t.db, c.req.param("id"));
    if (!v) return nichtGefunden(c);
    const r = starteNachAbbruch(t, v.id);
    if (!r.ok && r.grund === "belegt") {
      return zeigeDossierStatus(c, t, v, 422, undefined, "Gerade läuft die Erstellung für ein anderes Dossier. Bitte versuchen Sie es in einer Minute noch einmal.");
    }
    return c.redirect(`/v/${v.id}/dossier`, 303);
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
        brauchtMarktwert={brauchtMarktwert(t, v.id, dossier)}
        exportZiel={exportZiel(t, v.id)}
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

  // AK22: Der Prüfer trägt Marktwert und Grenzen aus dem PriceHubble-PDF ein. Grundlage der Preisempfehlung.
  app.post("/pruefer/:id/marktwert", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const feld = (name: string): string => (typeof body[name] === "string" ? (body[name] as string).slice(0, 30) : "");
    const r = setzeMarktwert(t, id, c.get("konto")!.name, { wert: feld("wert"), unten: feld("unten"), oben: feld("oben") });
    if (!r.ok) return zeigePruefer(c, id, 422, MARKTWERT_MELDUNG[r.grund]);
    return c.redirect(`/pruefer/${id}#freigabe`, 303);
  });

  // 0.9.0: Die drei Werte (noch einmal) aus dem PDF lesen. Überschreibt, was eingetragen ist.
  app.post("/pruefer/:id/marktwert-lesen", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = await trageMarktwertVor(t, id, { ueberschreiben: true });
    if (!r.ok) return zeigePruefer(c, id, 422, MARKTWERT_MELDUNG[r.grund]);
    if (!r.gelesen) return zeigePruefer(c, id, 422, "Im PDF stehen Marktwert und Spanne nicht eindeutig. Bitte die drei Werte von Hand eintragen.");
    return c.redirect(`/pruefer/${id}#freigabe`, 303);
  });

  // AK31: Der Prüfer entscheidet, ob die letzte Seite des PriceHubble-Reports entfällt. Ohne Entscheidung keine Freigabe.
  app.post("/pruefer/:id/letzte-seite", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = setzeLetzteSeite(t, id, c.get("konto")!.name, typeof body.wahl === "string" ? body.wahl : "");
    if (!r.ok) {
      const text = { zustand: "In diesem Stand lässt sich das nicht entscheiden.", nachbau: "Teil 1 ist ein Platzhalter der nachgebauten Seite. Dort gibt es nichts zu entscheiden.", wahl: "Bitte eine der beiden Möglichkeiten wählen." };
      return zeigePruefer(c, id, 422, text[r.grund]);
    }
    return c.redirect(`/pruefer/${id}#freigabe`, 303);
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
            ? "Ein früherer Lauf hat im Dash schon auf „Dossier anlegen“ geklickt. Ein neuer Lauf würde ein zweites Dossier anlegen. Bitte unten „Nur das PDF neu holen“ nehmen oder das Dossier im Dash von Hand als PDF exportieren und hier hochladen."
            : "In diesem Stand startet kein Lauf.",
      );
    }
    return c.redirect(`/pruefer/${id}`, 303);
  });

  // Der Export ist gescheitert, das Dossier liegt aber schon im Dash: nur das PDF noch einmal holen, nichts anlegen.
  app.post("/pruefer/:id/nur-export", async (c) => {
    const body = await c.req.parseBody();
    if (!tokenStimmt(t.geheimnis, c.get("sitzung"), body._t)) return abgelaufen(c);
    const id = c.req.param("id");
    if (!ladeDossier(t, id)) return nichtGefunden(c);
    const r = starteNurExport(t, id);
    if (!r.ok) {
      return zeigePruefer(
        c,
        id,
        422,
        r.grund === "belegt"
          ? "Gerade läuft ein anderer Lauf. Es läuft immer nur einer."
          : r.grund === "kein_dossier"
            ? "Zu diesem Vorgang liegt kein Dossier aus einem früheren Lauf vor, aus dem sich das PDF holen ließe."
            : "In diesem Stand startet kein Lauf.",
      );
    }
    return c.redirect(`/pruefer/${id}`, 303);
  });
}
