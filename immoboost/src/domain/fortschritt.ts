// Fortschritt langer Läufe (AK25 bis AK30, ADR 0009): Schritte, Balken, Restzeit. Reine Rechnung ohne
// Datenbank. Der Balken rechnet nur mit fertigen Schritten und fertigen Teilschritten, nie mit der Uhr.

export type SchrittStatus = "offen" | "laeuft" | "fertig" | "fehler";

/** Teilstand eines Schritts: so viele von so vielen sind fertig. gesamt 0 = Gesamtzahl unbekannt. */
export interface Teil {
  fertig: number;
  gesamt: number;
  /** Name dessen, was gerade entsteht (zum Beispiel der Bereich). */
  name: string | null;
}

export interface Schritt {
  key: string;
  status: SchrittStatus;
  teil: Teil | null;
  /** Neutrale Fakten aus der Anzeige, nie ein Urteil. */
  fakten: string[];
  von: string | null;
  bis: string | null;
  /** Grund, wenn der Schritt gescheitert ist. Den Text dazu kennt die Ansicht. */
  fehler: string | null;
}

/**
 * Name und Zeile jedes Schritts in Klartext. gewicht ist der Anteil am Balken innerhalb eines Plans.
 * erwartetMs ist ein Erfahrungswert für die Restzeit, solange es keine Messung gibt.
 */
export const SCHRITT_TEXT: Record<string, { name: string; zeile: string; gewicht: number; erwartetMs: number }> = {
  // Gratis-Check
  link: { name: "Link prüfen", zeile: "Wir prüfen, ob der Link zu genau einer Anzeige führt.", gewicht: 2, erwartetMs: 100 },
  lesen: { name: "Anzeige lesen", zeile: "Wir lesen Titel, Preis und Beschreibung Ihrer Anzeige.", gewicht: 6, erwartetMs: 1500 },
  fotos_laden: { name: "Fotos laden", zeile: "Wir laden die Fotos Ihrer Anzeige, eines nach dem anderen.", gewicht: 12, erwartetMs: 5000 },
  eingabe: { name: "Text und Fotos übernehmen", zeile: "Wir übernehmen, was Sie eingefügt haben.", gewicht: 2, erwartetMs: 100 },
  fotos_aufbereiten: { name: "Fotos aufbereiten", zeile: "Wir verkleinern die Fotos für die Prüfung.", gewicht: 8, erwartetMs: 1500 },
  bewerten: { name: "8 Bereiche bewerten", zeile: "Die KI liest Ihren Text und sieht sich die Fotos an.", gewicht: 62, erwartetMs: 50_000 },
  belege: { name: "Belege prüfen", zeile: "Wir prüfen jede Aussage gegen Ihre Anzeige. Was sich nicht belegen lässt, fliegt raus.", gewicht: 5, erwartetMs: 100 },
  punktzahl: { name: "Punktzahl rechnen", zeile: "Wir rechnen Ihre Punktzahl aus und sortieren die Hebel.", gewicht: 5, erwartetMs: 100 },
  // Neue Anzeige
  schreiben: { name: "Anzeige neu schreiben", zeile: "Die KI schreibt Titel und Beschreibung neu, nur mit dem, was in Ihrer Anzeige steht.", gewicht: 35, erwartetMs: 25_000 },
  gegenpruefen: { name: "Gegen Ihr Original prüfen", zeile: "Wir prüfen jede Zahl und die Länge des Titels gegen Ihre Anzeige.", gewicht: 5, erwartetMs: 100 },
  nachher: { name: "Neue Anzeige in 8 Bereichen bewerten", zeile: "Die KI bewertet den neuen Text wie beim ersten Check.", gewicht: 55, erwartetMs: 40_000 },
  nachher_punktzahl: { name: "Punktzahl nachher rechnen", zeile: "Wir rechnen die Punktzahl des neuen Texts aus.", gewicht: 5, erwartetMs: 100 },
  // Bildwerkstatt vor dem Hausdossier-Lauf (ADR 0010): Handarbeit des Prüfers, ohne Anteil am Balken und ohne Zeitangabe.
  bilder: { name: "Fotos aufbereiten", zeile: "Ein Mensch aus unserem Team sieht Ihre Fotos durch und bereitet sie für die Schätzung auf.", gewicht: 0, erwartetMs: 0 },
  // Hausdossier-Lauf (PriceHubble)
  formular_offen: { name: "Formular für die Schätzung öffnen", zeile: "Wir öffnen das Formular für ein neues Dossier.", gewicht: 15, erwartetMs: 5000 },
  adresse: { name: "Adresse eintragen", zeile: "Wir tragen Titel, Objektart und Adresse ein und prüfen den Vorschlag.", gewicht: 15, erwartetMs: 4000 },
  angaben: { name: "Angaben zum Objekt eintragen", zeile: "Wir tragen Flächen, Baujahr und Ausstattung ein.", gewicht: 15, erwartetMs: 4000 },
  sterne: { name: "Qualität und Zustand setzen", zeile: "Wir setzen Qualität und Zustand, nie auf die höchste Stufe.", gewicht: 10, erwartetMs: 4000 },
  fotos: { name: "Fotos hochladen", zeile: "Wir laden die Fotos Ihrer Anzeige hoch.", gewicht: 10, erwartetMs: 4000 },
  anlegen: { name: "Dossier anlegen", zeile: "Wir legen das Dossier an und prüfen, dass es Ihr eigenes ist.", gewicht: 15, erwartetMs: 4000 },
  export: { name: "Schätzung als PDF holen", zeile: "Wir warten auf die Schätzung und speichern das PDF.", gewicht: 20, erwartetMs: 10_000 },
};

/** Welche Schritte ein Lauf hat, in dieser Reihenfolge. */
export const PLAN = {
  checkLink: ["link", "lesen", "fotos_laden", "fotos_aufbereiten", "bewerten", "belege", "punktzahl"],
  checkText: ["eingabe", "fotos_aufbereiten", "bewerten", "belege", "punktzahl"],
  checkTextOhneFotos: ["eingabe", "bewerten", "belege", "punktzahl"],
  anzeige: ["schreiben", "gegenpruefen", "nachher", "nachher_punktzahl"],
  dossier: ["formular_offen", "adresse", "angaben", "sterne", "fotos", "anlegen", "export"],
  dossierOhneFotos: ["formular_offen", "adresse", "angaben", "sterne", "anlegen", "export"],
} as const satisfies Record<string, readonly string[]>;

/** Schritte, in denen die KI arbeitet. Sie bekommen im Schaulauf der Demo den größten Teil der Pause. */
export const KI_SCHRITTE: readonly string[] = ["bewerten", "schreiben", "nachher"];

export function neueSchritte(plan: readonly string[]): Schritt[] {
  return plan.map((key) => ({ key, status: "offen", teil: null, fakten: [], von: null, bis: null, fehler: null }));
}

const gewicht = (key: string): number => SCHRITT_TEXT[key]?.gewicht ?? 1;

/**
 * Stand des Balkens in ganzen Prozent. Fertige Schritte zählen ganz, der laufende zählt mit seinem
 * Teilstand (3 von 8 Bereichen). 100 gibt es erst, wenn jeder Schritt fertig ist.
 */
export function prozent(schritte: Schritt[]): number {
  const summe = schritte.reduce((s, x) => s + gewicht(x.key), 0);
  if (summe === 0) return 0;
  if (schritte.every((x) => x.status === "fertig")) return 100;
  let erreicht = 0;
  for (const x of schritte) {
    if (x.status === "fertig") erreicht += gewicht(x.key);
    else if (x.teil && x.teil.gesamt > 0) erreicht += gewicht(x.key) * Math.min(1, Math.max(0, x.teil.fertig / x.teil.gesamt));
  }
  return Math.min(99, Math.max(0, Math.floor((100 * erreicht) / summe)));
}

// "Dauert etwas länger als üblich" heißt es erst, wenn ein Schritt deutlich über der Erwartung liegt:
// ein Fünftel mehr und dazu eine Sekunde. Sonst flackert der Satz bei jeder kleinen Schwankung.
const UEBERZOGEN_FAKTOR = 1.2;
const UEBERZOGEN_MS = 1000;

export interface Rest {
  ms: number;
  /** Der laufende Schritt dauert schon länger, als die Messungen erwarten lassen. */
  ueberzogen: boolean;
}

/**
 * Restzeit: Summe der erwarteten Dauer der offenen Schritte. Beim laufenden Schritt zählt, was schon
 * vergangen ist. Die Erwartung kommt aus gemessenen Läufen (Median), nicht aus dem Tempo dieses Laufs:
 * Die KI denkt erst nach und schreibt dann schnell, eine Hochrechnung aus den ersten Bereichen springt.
 * Gemessen am 03.12.2026: 17 Sekunden bis zum ersten Bereich, danach rund 2,5 Sekunden je Bereich.
 */
export function restzeit(schritte: Schritt[], erwartetMs: Record<string, number>, jetztMs: number): Rest {
  let ms = 0;
  let ueberzogen = false;
  for (const x of schritte) {
    const soll = erwartetMs[x.key] ?? SCHRITT_TEXT[x.key]?.erwartetMs ?? 0;
    if (x.status === "offen") ms += soll;
    if (x.status !== "laeuft") continue;
    const vergangen = Math.max(0, jetztMs - (x.von ? Date.parse(x.von) : jetztMs));
    if (vergangen > soll * UEBERZOGEN_FAKTOR + UEBERZOGEN_MS) {
      ueberzogen = true;
    } else {
      // Knapp über der Erwartung zählt noch nicht als "länger als üblich": Dann steht der Schritt kurz vor dem Ende.
      ms += Math.max(0, soll - vergangen);
    }
  }
  return { ms: Math.max(0, Math.round(ms)), ueberzogen };
}

/** Die Restzeit in Worten. Nie eine negative Zahl, nie eine Scheingenauigkeit. */
export function restText(r: Rest): string {
  if (r.ueberzogen) return "dauert etwas länger als üblich";
  if (r.ms < 2000) return "gleich fertig";
  // Die letzten Sekunden zählen einzeln herunter, darüber in Schritten von 5.
  if (r.ms < 9500) return `noch etwa ${Math.round(r.ms / 1000)} Sekunden`;
  const sekunden = Math.round(r.ms / 5000) * 5;
  if (sekunden < 55) return `noch etwa ${sekunden} Sekunden`;
  const minuten = Math.round(r.ms / 60_000);
  return minuten <= 1 ? "noch etwa eine Minute" : `noch etwa ${minuten} Minuten`;
}

/** Die Zeile zum Teilstand des laufenden Schritts oder null, wenn es keinen gibt. */
export function teilZeile(key: string, teil: Teil | null): string | null {
  if (!teil) return null;
  const { fertig, gesamt, name } = teil;
  if (key === "bewerten" || key === "nachher") {
    // Solange die KI noch liest und nachdenkt, entsteht kein Bereich. Dann gilt die Zeile des Schritts.
    if (fertig === 0 && !name) return null;
    if (gesamt > 0 && fertig >= gesamt) return `Alle ${gesamt} Bereiche sind bewertet. Die KI schreibt noch Fragen und Bildliste.`;
    return `Bereich ${fertig + 1} von ${gesamt}${name ? `: ${name}` : ""}`;
  }
  if (key === "fotos_laden" || key === "fotos_aufbereiten") {
    return fertig >= gesamt ? `${gesamt} von ${gesamt} Fotos` : `Foto ${fertig + 1} von ${gesamt}`;
  }
  if (key === "schreiben") return `Absatz ${fertig + 1} entsteht`;
  return gesamt > 0 ? `${fertig} von ${gesamt}` : null;
}

/**
 * Schaulauf der Demo: Mit festen Antworten ist jeder Schritt sofort fertig. Damit man die Anzeige sieht,
 * hält der Lauf nach jedem echten Schritt kurz an. Die KI-Schritte bekommen zusammen 60 % der Zeit,
 * weil sie auch im echten Lauf am längsten dauern. Bei 0 wartet nichts.
 */
export function pausenPlan(plan: readonly string[], gesamtMs: number): Record<string, number> {
  const ki = plan.filter((k) => KI_SCHRITTE.includes(k));
  const rest = plan.filter((k) => !KI_SCHRITTE.includes(k));
  const kiAnteil = ki.length === 0 ? 0 : rest.length === 0 ? 1 : 0.6;
  const p: Record<string, number> = {};
  for (const k of ki) p[k] = Math.floor((gesamtMs * kiAnteil) / ki.length);
  for (const k of rest) p[k] = Math.floor((gesamtMs * (1 - kiAnteil)) / rest.length);
  return p;
}
