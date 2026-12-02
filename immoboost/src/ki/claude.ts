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
  PruefEingabe,
  PruefErgebnis,
  SchreibEingabe,
  SchreibErgebnis,
} from "./pruefer.js";
import { BewertungSchema, NeueAnzeigeSchema } from "./schema.js";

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
}

/**
 * Ein Aufruf mit strukturierter Ausgabe. Liefert geprüfte Daten oder einen Grund,
 * dazu immer den Verbrauch, sobald die API geantwortet hat.
 */
async function rufeStrukturiert<T>(a: Aufruf<T>): Promise<{ ok: true; daten: T; lauf: KiLauf } | KiFehler> {
  const start = Date.now();
  let antwort: Anthropic.Beta.BetaMessage;
  try {
    antwort = await a.client.beta.messages.create({
      model: a.modell,
      max_tokens: a.maxTokens,
      system: a.system,
      output_config: { effort: "medium", format: zodOutputFormat(a.schema) },
      messages: [{ role: "user", content: a.inhalt }],
      ...(mitRueckfall(a.modell) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
  } catch (fehler) {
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
    throw fehler;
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
    async pruefe(eingabe: PruefEingabe): Promise<PruefErgebnis> {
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
      const r = await rufeStrukturiert({
        client,
        modell,
        system: SYSTEMPROMPT,
        inhalt,
        schema: BewertungSchema,
        maxTokens: 16000,
      });
      return r.ok ? { ok: true, bewertung: r.daten, lauf: r.lauf } : r;
    },
  };
}

/** Neue Anzeige über die Claude-API. Nur Text, die Bilder kennt der Aufruf aus der Bildliste. */
export function erstelleClaudeSchreiber(modell: string, client: Anthropic = new Anthropic()): AnzeigenSchreiber {
  return {
    name: "claude",
    async schreibe(eingabe: SchreibEingabe): Promise<SchreibErgebnis> {
      const r = await rufeStrukturiert({
        client,
        modell,
        system: SCHREIB_SYSTEMPROMPT,
        inhalt: [{ type: "text", text: schreibAufgabe(eingabe) }],
        schema: NeueAnzeigeSchema,
        maxTokens: 8000,
      });
      return r.ok ? { ok: true, anzeige: r.daten, lauf: r.lauf } : r;
    },
  };
}
