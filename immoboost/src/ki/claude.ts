import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { berechneKosten, type Verbrauch } from "./kosten.js";
import { aufgabenText, SCHREIB_SYSTEMPROMPT, schreibAufgabe, SYSTEMPROMPT } from "./prompt.js";
import type {
  AnzeigenPruefer,
  AnzeigenSchreiber,
  KiFehler,
  KiLauf,
  KiOptionen,
  PruefEingabe,
  PruefErgebnis,
  SchreibEingabe,
  SchreibErgebnis,
} from "./pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema } from "./schema.js";
import { leseAnzeigeTeil, leseBewertungTeil } from "./teilstand.js";

// Haiku 5.5 kennt keinen serverseitigen Rückfall bei Ablehnung, die anderen Modelle schon.
function mitRueckfall(modell: string): boolean {
  return !modell.startsWith("claude-haiku");
}

interface Aufruf<T> {
  client: Anthropic;
  modell: string;
  system: string;
  inhalt: Anthropic.Beta.BetaContentBlockParam[];
  schema: z.ZodType<T>;
  maxTokens: number;
  /** Bricht den Aufruf ab: Die Verbindung zur KI wird geschlossen (AK29). */
  signal?: AbortSignal;
  /** Bekommt den bisher geschriebenen Text, während die Antwort entsteht (AK26). */
  beiText?: (bisher: string) => void;
}

// Ein abgebrochener Aufruf meldet seine Ausgabe-Tokens nicht mehr. Geschätzt wird aus der Länge des
// Teiltexts. 3 Zeichen je Token liegt für deutschen Text in JSON eher zu hoch als zu niedrig.
const ZEICHEN_JE_TOKEN = 3;

/**
 * Ein gestreamter Aufruf mit strukturierter Ausgabe. Liefert geprüfte Daten oder einen Grund,
 * dazu immer den Verbrauch, sobald die API geantwortet hat. Geprüft wird nur die fertige Antwort.
 */
async function rufeStrukturiert<T>(a: Aufruf<T>): Promise<{ ok: true; daten: T; lauf: KiLauf } | KiFehler> {
  const start = Date.now();
  let bisher = "";
  const stream = a.client.beta.messages.stream(
    {
      model: a.modell,
      max_tokens: a.maxTokens,
      system: a.system,
      output_config: { effort: "medium", format: zodOutputFormat(a.schema) },
      messages: [{ role: "user", content: a.inhalt }],
      ...(mitRueckfall(a.modell) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    },
    { signal: a.signal },
  );
  stream.on("text", (_stueck, text) => {
    bisher = text;
    try {
      a.beiText?.(text);
    } catch {
      // Die Anzeige des Fortschritts darf den Aufruf nie stören.
    }
  });

  /** Was vom Stream bisher angekommen ist. undefined, wenn noch nichts da war. */
  const bisherigeAntwort = (): Anthropic.Beta.BetaMessage | undefined => {
    try {
      return stream.currentMessage;
    } catch {
      return undefined;
    }
  };

  /** Verbrauch eines abgebrochenen Aufrufs: Eingabe gemessen (erste Meldung des Streams), Ausgabe geschätzt. */
  const abgebrochen = (): KiFehler => {
    const teil = bisherigeAntwort();
    const verbrauch: Verbrauch = {
      eingabeTokens: teil?.usage.input_tokens ?? 0,
      ausgabeTokens: Math.max(teil?.usage.output_tokens ?? 0, Math.ceil(bisher.length / ZEICHEN_JE_TOKEN)),
      cacheLeseTokens: teil?.usage.cache_read_input_tokens ?? 0,
      cacheSchreibTokens: teil?.usage.cache_creation_input_tokens ?? 0,
    };
    const modell = teil?.model ?? a.modell;
    return {
      ok: false,
      grund: "abgebrochen",
      detail: "Der Aufruf wurde abgebrochen.",
      lauf: { modell, verbrauch, kostenUsd: berechneKosten(modell, verbrauch), dauerMs: Date.now() - start, stopReason: "abgebrochen" },
    };
  };

  let antwort: Anthropic.Beta.BetaMessage;
  try {
    antwort = await stream.finalMessage();
  } catch (fehler) {
    if (a.signal?.aborted || fehler instanceof Anthropic.APIUserAbortError) return abgebrochen();
    if (fehler instanceof Anthropic.AuthenticationError) {
      return { ok: false, grund: "nicht_eingerichtet", detail: "Der API-Schlüssel wurde abgelehnt." };
    }
    if (fehler instanceof Anthropic.RateLimitError) {
      return { ok: false, grund: "fehler", detail: "Die KI ist gerade ausgelastet (Rate-Limit)." };
    }
    if (fehler instanceof Anthropic.APIConnectionError) {
      return { ok: false, grund: "fehler", detail: "Keine Verbindung zur KI." };
    }
    if (fehler instanceof Anthropic.APIError) {
      return { ok: false, grund: "fehler", detail: `KI-Fehler ${fehler.status ?? "?"}` };
    }
    // Beim Streamen liest das SDK die strukturierte Ausgabe selbst und wirft, wenn sie kein gültiges JSON ist
    // (abgeschnitten, abgelehnt, kaputt). Die Antwort ist trotzdem angekommen und bezahlt: Sie wird hier
    // wie jede andere bewertet, mit ihrem Verbrauch.
    const angekommen = fehler instanceof Anthropic.AnthropicError ? bisherigeAntwort() : undefined;
    if (!angekommen) throw fehler;
    antwort = angekommen;
  }

  const verbrauch: Verbrauch = {
    eingabeTokens: antwort.usage.input_tokens,
    ausgabeTokens: antwort.usage.output_tokens,
    cacheLeseTokens: antwort.usage.cache_read_input_tokens ?? 0,
    cacheSchreibTokens: antwort.usage.cache_creation_input_tokens ?? 0,
  };
  // Bei einem Rückfall hat ein anderes Modell geantwortet: Kosten nach dem Modell der Antwort.
  const lauf: KiLauf = {
    modell: antwort.model,
    verbrauch,
    kostenUsd: berechneKosten(antwort.model, verbrauch),
    dauerMs: Date.now() - start,
    stopReason: antwort.stop_reason,
  };

  if (antwort.stop_reason === "refusal") {
    return { ok: false, grund: "abgelehnt", detail: "Die KI hat die Aufgabe abgelehnt.", lauf };
  }
  if (antwort.stop_reason === "max_tokens") {
    return { ok: false, grund: "ungueltig", detail: "Die Antwort wurde abgeschnitten.", lauf };
  }
  const text = antwort.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") {
    return { ok: false, grund: "ungueltig", detail: "Die Antwort enthält keinen Text.", lauf };
  }
  let roh: unknown;
  try {
    roh = JSON.parse(text.text);
  } catch {
    return { ok: false, grund: "ungueltig", detail: "Die Antwort ist kein gültiges JSON.", lauf };
  }
  const geprueft = a.schema.safeParse(roh);
  if (!geprueft.success) {
    return { ok: false, grund: "ungueltig", detail: "Die Antwort passt nicht zum Schema.", lauf };
  }
  return { ok: true, daten: geprueft.data, lauf };
}

/** Bewertung über die Claude-API. Der Schlüssel kommt aus der Umgebung (ANTHROPIC_API_KEY). */
export function erstelleClaudePruefer(modell: string, client: Anthropic = new Anthropic()): AnzeigenPruefer {
  return {
    name: "claude",
    async pruefe(eingabe: PruefEingabe, o: KiOptionen = {}): Promise<PruefErgebnis> {
      const inhalt: Anthropic.Beta.BetaContentBlockParam[] = [];
      for (const b of eingabe.bilder) {
        inhalt.push({ type: "text", text: `Bild ${b.nummer}:` });
        inhalt.push({
          type: "image",
          source: { type: "base64", media_type: "image/jpeg", data: b.jpeg.toString("base64") },
        });
      }
      inhalt.push({
        type: "text",
        text: aufgabenText(eingabe.text, eingabe.bilder.length, eingabe.marktband, eingabe.zweck),
      });
      const melde = o.melde;
      const r = await rufeStrukturiert({
        client,
        modell,
        system: SYSTEMPROMPT,
        inhalt,
        schema: BewertungSchema,
        maxTokens: 16000,
        signal: o.signal,
        beiText: melde ? (text) => melde({ art: "bewertung", ...leseBewertungTeil(text) }) : undefined,
      });
      return r.ok ? { ok: true, bewertung: r.daten, lauf: r.lauf } : r;
    },
  };
}

/** Neue Anzeige über die Claude-API. Nur Text, die Bilder kennt der Aufruf aus der Bildliste. */
export function erstelleClaudeSchreiber(modell: string, client: Anthropic = new Anthropic()): AnzeigenSchreiber {
  return {
    name: "claude",
    async schreibe(eingabe: SchreibEingabe, o: KiOptionen = {}): Promise<SchreibErgebnis> {
      const melde = o.melde;
      const r = await rufeStrukturiert({
        client,
        modell,
        system: SCHREIB_SYSTEMPROMPT,
        inhalt: [{ type: "text", text: schreibAufgabe(eingabe) }],
        schema: NeueAnzeigeSchema,
        maxTokens: 8000,
        signal: o.signal,
        beiText: melde ? (text) => melde({ art: "anzeige", ...leseAnzeigeTeil(text) }) : undefined,
      });
      return r.ok ? { ok: true, anzeige: r.daten, lauf: r.lauf } : r;
    },
  };
}
