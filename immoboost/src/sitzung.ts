import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function neueSitzungsId(): string {
  return randomBytes(16).toString("hex");
}

export function istSitzungsId(s: string | undefined): s is string {
  return typeof s === "string" && /^[0-9a-f]{32}$/.test(s);
}

/** Formular-Token: an die Sitzung gebunden, damit fremde Seiten kein Formular für den Nutzer absenden können. */
export function formularToken(geheimnis: string, sitzung: string): string {
  return createHmac("sha256", geheimnis).update(sitzung).digest("hex");
}

export function tokenStimmt(geheimnis: string, sitzung: string, token: unknown): boolean {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return false;
  const soll = Buffer.from(formularToken(geheimnis, sitzung), "hex");
  return timingSafeEqual(soll, Buffer.from(token, "hex"));
}

/** Zählt Ereignisse je Absender in einem gleitenden Zeitfenster. */
export class Mengenbegrenzer {
  private readonly zeiten = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly fensterMs: number,
  ) {}

  /** Ist das Fenster für diesen Absender voll? Zählt selbst nichts. */
  voll(absender: string, jetztMs: number = Date.now()): boolean {
    const grenze = jetztMs - this.fensterMs;
    return (this.zeiten.get(absender) ?? []).filter((t) => t > grenze).length >= this.max;
  }

  erlaube(absender: string, jetztMs: number = Date.now()): boolean {
    const grenze = jetztMs - this.fensterMs;
    const liste = (this.zeiten.get(absender) ?? []).filter((t) => t > grenze);
    if (liste.length >= this.max) {
      this.zeiten.set(absender, liste);
      return false;
    }
    liste.push(jetztMs);
    this.zeiten.set(absender, liste);
    return true;
  }
}
