import type { Verbrauch } from "./kosten.js";
import type { Eckdaten, KiBewertung, KiBildInfo, KiNeueAnzeige } from "./schema.js";
import type { KiTeilstand } from "./teilstand.js";

export interface MarktbandTreffer {
  ort: string;
  objektart: string;
  eur_m2_p25: number;
  eur_m2_median: number;
  eur_m2_p75: number;
  anzahl: number;
  stand: string;
  quelle: string;
}

export interface PruefBild {
  nummer: number;
  jpeg: Buffer;
}

/** gratis_check: die Anzeige des Verkäufers. nachher_check: die neu geschriebene Anzeige, ohne Bilder. */
export type PruefZweck = "gratis_check" | "nachher_check";

export interface PruefEingabe {
  text: string;
  bilder: PruefBild[];
  marktband: MarktbandTreffer | null;
  istDemo: boolean;
  zweck: PruefZweck;
}

export interface KiLauf {
  modell: string;
  verbrauch: Verbrauch;
  kostenUsd: number | null;
  dauerMs: number;
  stopReason: string | null;
}

export type PruefGrund = "nicht_eingerichtet" | "abgelehnt" | "ungueltig" | "fehler" | "abgebrochen";

export type KiFehler = { ok: false; grund: PruefGrund; detail: string; lauf?: KiLauf };

export type PruefErgebnis = { ok: true; bewertung: KiBewertung; lauf: KiLauf } | KiFehler;

/**
 * Was ein laufender Aufruf von außen bekommt (ADR 0009). Mit dem Signal bricht der Aufruf wirklich ab,
 * die Verbindung zur KI wird geschlossen. melde bekommt den Teilstand, während die Antwort entsteht.
 */
export interface KiOptionen {
  signal?: AbortSignal;
  melde?: (stand: KiTeilstand) => void;
}

/** Eine Stelle, die eine Anzeige bewertet. Umsetzungen: Claude-API und die feste Demo-Antwort. */
export interface AnzeigenPruefer {
  readonly name: "claude" | "attrappe";
  pruefe(eingabe: PruefEingabe, o?: KiOptionen): Promise<PruefErgebnis>;
}

export interface SchreibEingabe {
  /** Der Originaltext. Nur was hier steht, darf in die neue Anzeige. */
  text: string;
  eckdaten: Eckdaten;
  bereiche: { bereich: string; punkte: number; hebel: string }[];
  bilder: KiBildInfo[];
  bildAnzahl: number;
  istDemo: boolean;
}

export type SchreibErgebnis = { ok: true; anzeige: KiNeueAnzeige; lauf: KiLauf } | KiFehler;

/** Eine Stelle, die eine Anzeige neu schreibt. Umsetzungen: Claude-API und der feste Demo-Text. */
export interface AnzeigenSchreiber {
  readonly name: "claude" | "attrappe";
  schreibe(eingabe: SchreibEingabe, o?: KiOptionen): Promise<SchreibErgebnis>;
}
