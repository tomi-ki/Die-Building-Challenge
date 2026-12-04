import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { erstelleApp } from "../src/app.js";
import type { AppTeile } from "../src/app-typen.js";
import type { AbrufErgebnis, AnzeigenAbrufer } from "../src/anzeige/abruf.js";
import { ladeDemoAnzeige } from "../src/anzeige/demo.js";
import { ladeBilderKonfig, ladeGewichte, ladePhKonfig, ladePreisAnnahmen, type Konfig, type PhKonfig } from "../src/config.js";
import { holeGeheimnis, oeffneDb, saeeDemoDaten, type DemoZugaenge } from "../src/db.js";
import { ANMELDE_COOKIE, type Rolle } from "../src/konto/anmeldung.js";
import type { ScryptKosten } from "../src/konto/passwort.js";
import { pruefeGewichte, type Gewichte } from "../src/domain/score.js";
import { erstelleAttrappe, erstelleSchreibAttrappe } from "../src/ki/attrappe.js";
import type { AnzeigenPruefer, AnzeigenSchreiber, PruefErgebnis } from "../src/ki/pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema, type KiBewertung } from "../src/ki/schema.js";
import { erstellePostfachMailer } from "../src/mail/mailer.js";
import type { PdfErzeuger } from "../src/pdf/erzeuger.js";
import type { PhAuftrag, PhErgebnis, PhSchritt, PhTreiber } from "../src/ph/treiber.js";
import { Mengenbegrenzer } from "../src/sitzung.js";
import { schliesseBildwerkstatt } from "../src/vorgang/bildwerkstatt.js";
import { kaufeDossier, starteLauf } from "../src/vorgang/dossier.js";
import { kaufeAnzeige } from "../src/vorgang/kauf.js";
import { neuesRegister, ruhe } from "../src/vorgang/lauf.js";
import { bestaetige, fordereReportAn } from "../src/vorgang/kontakt.js";
import { listeMails } from "../src/mail/mailer.js";
import { PDFDocument } from "pdf-lib";

export const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEMO = path.join(WURZEL, "demo");

/** Billige Kosten für den Passwort-Hash, damit die Tests schnell bleiben. Im Betrieb gilt STANDARD_KOSTEN. */
export const TEST_KOSTEN: ScryptKosten = { N: 1024, r: 8, p: 1 };

/** Zugänge nur für Tests. Die Werte gibt es in keiner echten Umgebung. */
export const TEST_ZUGAENGE: DemoZugaenge = {
  makler: { login: "makler-test", passwort: "nur-im-test-makler-4711" },
  pruefer: { login: "pruefer-test", passwort: "nur-im-test-pruefer-4711" },
};

export function gleicheGewichte(): Gewichte {
  return pruefeGewichte(JSON.parse(readFileSync(path.join(WURZEL, "konfig", "gewichte.json"), "utf8")));
}

const liesDemo = (datei: string): unknown => JSON.parse(readFileSync(path.join(DEMO, datei), "utf8"));

export const demo = ladeDemoAnzeige(DEMO);
export const demoAntwort = BewertungSchema.parse(liesDemo("attrappe-bewertung.json"));
export const demoNachher = BewertungSchema.parse(liesDemo("attrappe-nachher.json"));
export const demoNeueAnzeige = NeueAnzeigeSchema.parse(liesDemo("attrappe-anzeige.json"));

/** Die festen Demo-Antworten, wie der Server sie ohne KI-Schlüssel benutzt. */
export function demoPruefer(): AnzeigenPruefer {
  return erstelleAttrappe({
    check: path.join(DEMO, "attrappe-bewertung.json"),
    nachher: path.join(DEMO, "attrappe-nachher.json"),
  });
}

export function demoSchreiber(): AnzeigenSchreiber {
  return erstelleSchreibAttrappe(path.join(DEMO, "attrappe-anzeige.json"));
}

/** Abrufer für Tests: zählt Aufrufe und liefert eine feste Antwort. Ohne Antwort schlägt jeder Abruf fehl. */
export function falscherAbrufer(antwort?: AbrufErgebnis): AnzeigenAbrufer & { aufrufe: string[] } {
  const aufrufe: string[] = [];
  return {
    aufrufe,
    async hole(link: string): Promise<AbrufErgebnis> {
      aufrufe.push(link);
      if (!antwort) throw new Error("In diesem Test darf nichts abgerufen werden.");
      return antwort;
    },
  };
}

/** Ein echtes, leeres PDF mit so vielen Seiten wie gewünscht. */
export async function testPdf(seiten = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < seiten; i++) doc.addPage([595, 842]);
  return Buffer.from(await doc.save());
}

/** PDF-Erzeuger für Tests: merkt sich das HTML und liefert ein echtes PDF mit zwei leeren Seiten. */
export function falschesPdf(): PdfErzeuger & { seiten: string[]; dossier(): string; deckblatt(): string; wert(): string; befund(): string; leitfaden(): string } {
  const seiten: string[] = [];
  const letztes = (marke: string): string => seiten.findLast((s) => s.includes(marke)) ?? "";
  return {
    seiten,
    /** Das Hausdossier besteht aus vier Druckdokumenten (ADR 0010, ADR 0011). Für Tests, die das ganze Dossier lesen: alle hintereinander. */
    dossier: () => [letztes('class="titelseite'), letztes("Teil 1 · Marktwert"), letztes("Teil 2 · Unsere Einschätzung"), letztes("Teil 3 · Foto-Leitfaden")].join("\n"),
    deckblatt: () => letztes('class="titelseite'),
    /** Teil 1, eigene Seite: Marktwert, Spanne, Preisempfehlung. */
    wert: () => letztes("Teil 1 · Marktwert"),
    befund: () => letztes("Teil 2 · Unsere Einschätzung"),
    leitfaden: () => letztes("Teil 3 · Foto-Leitfaden"),
    async ausHtml(html: string): Promise<Buffer> {
      seiten.push(html);
      return testPdf(2);
    },
    async schliesse(): Promise<void> {},
  };
}

/**
 * PriceHubble-Treiber für Tests: öffnet keinen Browser. Ohne Vorgabe gelingt der Lauf und
 * hinterlässt ein echtes PDF mit drei leeren Seiten. Mit Vorgabe liefert er genau dieses Ergebnis.
 */
export function falscherTreiber(
  ergebnis?: PhErgebnis,
  ziel: "nachbau" | "echt" = "nachbau",
): PhTreiber & { auftraege: PhAuftrag[]; setze(e: PhErgebnis | undefined): void; halteAn(): () => void } {
  const auftraege: PhAuftrag[] = [];
  let warte: Promise<void> | null = null;
  return {
    ziel,
    auftraege,
    /** Legt fest, wie der nächste Lauf ausgeht. */
    setze(e: PhErgebnis | undefined): void {
      ergebnis = e;
    },
    /** Der nächste Lauf bleibt stehen, bis die zurückgegebene Funktion gerufen wird. */
    halteAn(): () => void {
      let weiter = (): void => {};
      warte = new Promise<void>((fertig) => (weiter = fertig));
      return weiter;
    },
    async fuehreAus(a: PhAuftrag, melde: (s: PhSchritt) => void, signal?: AbortSignal): Promise<PhErgebnis> {
      auftraege.push(a);
      melde({ name: "formular_offen", ok: true, text: "Das Formular ist offen.", screenshot: null, zeit: new Date().toISOString() });
      if (warte) {
        // Wie der echte Treiber: Solange nichts angelegt ist, beendet ein Abbruch den Lauf.
        const abbruch = new Promise<"abbruch">((fertig) => signal?.addEventListener("abort", () => fertig("abbruch"), { once: true }));
        const ende = await Promise.race([warte.then(() => "weiter" as const), abbruch]);
        warte = null;
        if (ende === "abbruch" || signal?.aborted) {
          melde({ name: "abbruch", ok: false, text: "Der Lauf wurde abgebrochen.", screenshot: null, zeit: new Date().toISOString() });
          return { ok: false, grund: "abgebrochen", detail: "Der Lauf wurde abgebrochen, bevor ein Dossier angelegt war.", dossierUrl: null };
        }
      }
      const r = ergebnis ?? { ok: true, dossierUrl: "http://127.0.0.1:8810/ph-nachbau/dossier/test", hinweise: [] };
      // Wie der echte Treiber: Vor dem Klick auf "Dossier anlegen" steht ein eigener Schritt im Protokoll.
      if (r.ok || ["anlegen", "abgelehnt", "fremdes_dossier", "export"].includes(r.grund)) {
        melde({ name: "anlegen_klick", ok: true, text: "Klick auf „Dossier anlegen“.", screenshot: null, zeit: new Date().toISOString() });
      }
      if (r.ok) {
        mkdirSync(path.dirname(a.pdfZiel), { recursive: true });
        writeFileSync(a.pdfZiel, await testPdf(3));
      }
      melde({ name: r.ok ? "export" : "abbruch", ok: r.ok, text: r.ok ? "Das PDF ist gespeichert." : r.detail, screenshot: null, zeit: new Date().toISOString() });
      return r;
    },
  };
}

/** Prüfer, der immer dieselbe Antwort gibt und sich wie die echte KI ausweist. */
export const festerPruefer = (antwort: KiBewertung, nachher: KiBewertung = antwort): AnzeigenPruefer => ({
  name: "claude",
  async pruefe(eingabe): Promise<PruefErgebnis> {
    return {
      ok: true,
      bewertung: eingabe.zweck === "nachher_check" ? nachher : antwort,
      lauf: {
        modell: "claude-opus-5-5",
        verbrauch: { eingabeTokens: 25_000, ausgabeTokens: 4_000, cacheLeseTokens: 0, cacheSchreibTokens: 0 },
        kostenUsd: 0.18,
        dauerMs: 12,
        stopReason: "end_turn",
      },
    };
  },
});

export interface BauOptionen {
  ordner: string;
  pruefer?: AnzeigenPruefer;
  schreiber?: AnzeigenSchreiber;
  checksProStunde?: number;
  abrufer?: AnzeigenAbrufer;
  abrufeProStunde?: number;
  exposePreisEur?: number;
  pdf?: PdfErzeuger;
  ph?: Partial<PhKonfig>;
  treiber?: PhTreiber;
  /** Zugänge für Makler und Prüfer. Standard: die Test-Zugänge. */
  zugaenge?: DemoZugaenge;
  anmeldeBegrenzer?: Mengenbegrenzer;
  /** Schaulauf der Demo in ms. In Tests 0, damit nichts wartet. */
  demoPauseMs?: number;
  /**
   * false = Die App antwortet wie im Betrieb sofort, der Lauf arbeitet im Hintergrund weiter. So prüfen Tests
   * den Stand unterwegs. Standard: Nach jedem Aufruf wartet der Test, bis kein Lauf mehr arbeitet.
   */
  laeufeAbwarten?: boolean;
}

/** Baut die App mit einer Datenbank im Arbeitsspeicher und Attrappen für alles, was nach außen ginge. */
export function baueApp(o: BauOptionen) {
  const checksProStunde = o.checksProStunde ?? 50;
  const abrufeProStunde = o.abrufeProStunde ?? 10;
  const konfig: Konfig = {
    host: "127.0.0.1",
    port: 0,
    basisUrl: "http://127.0.0.1:8810",
    datenOrdner: o.ordner,
    demoOrdner: DEMO,
    demoPauseMs: o.demoPauseMs ?? 0,
    modell: "test",
    apiSchluesselDa: false,
    ki: "attrappe",
    checksProStunde,
    abrufeProStunde,
    exposePreisEur: o.exposePreisEur ?? 0,
    gewichte: ladeGewichte(),
    kapitalbindungProzentPa: 4,
    preisempfehlung: ladePreisAnnahmen(),
    bilder: ladeBilderKonfig({}),
    ph: { ...ladePhKonfig({}, 8810), profilOrdner: path.join(o.ordner, "pw-profil"), ...o.ph },
  };
  const db = oeffneDb(":memory:");
  saeeDemoDaten(db, o.zugaenge ?? TEST_ZUGAENGE, TEST_KOSTEN);
  const ereignisse: { ereignis: string; daten?: Record<string, unknown> }[] = [];
  const pdf = o.pdf ?? falschesPdf();
  const teile: AppTeile = {
    db,
    konfig,
    pruefer: o.pruefer ?? demoPruefer(),
    schreiber: o.schreiber ?? demoSchreiber(),
    mailer: erstellePostfachMailer(db),
    pdf,
    ph: o.treiber ?? falscherTreiber(),
    phSperre: { aktiv: null },
    laeufe: neuesRegister(),
    log: (ereignis, daten) => {
      ereignisse.push({ ereignis, daten });
    },
    geheimnis: holeGeheimnis(db),
    begrenzer: new Mengenbegrenzer(checksProStunde, 3_600_000),
    abrufer: o.abrufer ?? falscherAbrufer(),
    abrufBegrenzer: new Mengenbegrenzer(abrufeProStunde, 3_600_000),
    anmeldeBegrenzer: o.anmeldeBegrenzer ?? new Mengenbegrenzer(1000, 3_600_000),
  };
  const app = erstelleApp(teile);
  if (o.laeufeAbwarten !== false) {
    // Check und neue Anzeige laufen im Hintergrund (ADR 0009). Die meisten Tests wollen das Ergebnis sehen:
    // Nach jedem Aufruf wartet der Test deshalb, bis kein Lauf mehr arbeitet. Der Hausdossier-Lauf zählt nicht dazu.
    const anfrage = app.request.bind(app);
    const istDossier = (schluessel: string): boolean => schluessel.startsWith("dossier:");
    app.request = (async (...argumente: Parameters<typeof anfrage>) => {
      const antwort = await anfrage(...argumente);
      while ([...teile.laeufe.aktiv.keys()].some((k) => !istDossier(k))) {
        await Promise.allSettled([...teile.laeufe.aktiv.entries()].filter(([k]) => !istDossier(k)).map(([, x]) => x.fertig));
      }
      return antwort;
    }) as typeof app.request;
  }
  return { app, db, ereignisse, konfig, teile, ruhe: () => ruhe(teile.laeufe) };
}

export type TestApp = ReturnType<typeof baueApp>["app"];

/** Holt eine Seite und liefert Cookie und Formular-Token, wie ein Browser sie hätte. */
export async function besuche(app: TestApp, pfad = "/", cookie?: string) {
  const res = await app.request(pfad, cookie ? { headers: { cookie } } : undefined);
  const html = await res.text();
  const neue = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .join("; ");
  const cookies = [cookie, neue].filter(Boolean).join("; ");
  const token = /name="_t" value="([0-9a-f]{64})"/.exec(html)?.[1] ?? "";
  return { res, html, cookies, token };
}

/** Meldet sich mit einem Test-Zugang an und liefert die Cookies der Sitzung. */
export async function meldeAn(app: TestApp, rolle: Rolle, zugaenge: DemoZugaenge = TEST_ZUGAENGE): Promise<string> {
  const z = zugaenge[rolle];
  if (!z) throw new Error(`Kein Test-Zugang für ${rolle}`);
  const { cookies, token } = await besuche(app, "/anmelden");
  const res = await app.request("/anmelden", {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, login: z.login, passwort: z.passwort }),
  });
  if (res.status !== 303) throw new Error(`Anmeldung gescheitert: ${res.status}`);
  const neu = res.headers.getSetCookie().map((c) => c.split(";")[0]!);
  if (!neu.some((c) => c.startsWith(`${ANMELDE_COOKIE}=`))) throw new Error("Kein Sitzungs-Cookie gesetzt");
  return neu.join("; ");
}

export function formular(
  felder: Record<string, string>,
  bilder: { name: string; daten: Buffer; typ: string }[] = [],
): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(felder)) f.set(k, v);
  for (const b of bilder) f.append("bilder", new File([new Uint8Array(b.daten)], b.name, { type: b.typ }));
  return f;
}

type Aufbau = ReturnType<typeof baueApp>;

/**
 * S1 bis S3 im Schnelldurchlauf: Beispiel-Anzeige prüfen, E-Mail bestätigen. Mit Makler kommt der
 * Besucher über dessen Link. Der Vorgang steht danach auf "report_fertig".
 */
export async function bisReport(a: Aufbau, o: { makler?: string; email?: string } = {}): Promise<{ id: string; cookies: string }> {
  const { cookies, token } = await besuche(a.app, o.makler ? `/?m=${o.makler}` : "/");
  const res = await a.app.request("/pruefen", {
    method: "POST",
    headers: { cookie: cookies },
    body: formular({ _t: token, link: demo.link, text: "" }),
  });
  const id = res.headers.get("location")!.slice(3);
  // Der Check läuft im Hintergrund. Hier zählt das Ergebnis.
  await a.ruhe();
  const r = await fordereReportAn(a.teile, id, o.email ?? "herr.k@beispiel.example");
  if (!r.ok) throw new Error(`Report nicht angefordert: ${r.grund}`);
  const mail = listeMails(a.db).find((m) => m.art === "bestaetigung" && m.vorgangId === id)!;
  const klick = await bestaetige(a.teile, /\/bestaetigen\/([A-Za-z0-9_-]+)/.exec(mail.text)![1]!);
  if (!klick.ok) throw new Error(`Nicht bestätigt: ${klick.grund}`);
  return { id, cookies };
}

/** Der Prüfer schließt die Bildwerkstatt ohne KI-Bilder ab (AK32). Danach darf der Lauf starten. */
export async function ohneKiBilder(a: Pick<Aufbau, "teile">, id: string): Promise<void> {
  const r = await schliesseBildwerkstatt(a.teile, id, "Prüfer im Test", "ohne_ki");
  if (!r.ok) throw new Error(`Bildwerkstatt nicht abgeschlossen: ${r.grund}`);
}

/** S1 bis S6: Der Vorgang steht danach auf "dossier_entwurf", das PriceHubble-PDF der Attrappe liegt vor. */
export async function bisDossierEntwurf(a: Aufbau, o: { makler?: string; email?: string } = {}): Promise<{ id: string; cookies: string }> {
  const s = await bisReport(a, o);
  if (!(await kaufeAnzeige(a.teile, s.id)).ok) throw new Error("Anzeige nicht gekauft");
  if (!kaufeDossier(a.teile, s.id, "").ok) throw new Error("Dossier nicht gekauft");
  await ohneKiBilder(a, s.id);
  const lauf = starteLauf(a.teile, s.id);
  if (!lauf.ok) throw new Error(`Lauf nicht gestartet: ${lauf.grund}`);
  await lauf.fertig;
  return s;
}
