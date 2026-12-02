import * as cheerio from "cheerio";

/** Was ImmoBoost aus der Seite einer Kleinanzeige liest. */
export interface GeleseneAnzeige {
  titel: string;
  preis: string | null;
  ort: string | null;
  eingestelltAm: string | null;
  merkmale: { name: string; wert: string }[];
  ausstattung: string[];
  beschreibung: string;
  bildUrls: string[];
}

const ANZEIGEN_HOSTS = new Set(["www.kleinanzeigen.de", "kleinanzeigen.de"]);
const BILD_HOST = "img.kleinanzeigen.de";
const BILD_PFAD = "/api/v1/prod-ads/images/";

/**
 * Lässt nur Links auf einzelne Anzeigen zu: https, Host kleinanzeigen.de, Pfad /s-anzeige/...
 * Alles andere (Suchseiten, fremde Hosts, Tricks mit Benutzername im Link) gibt null.
 */
export function pruefeAnzeigenLink(link: string): URL | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!ANZEIGEN_HOSTS.has(u.hostname.toLowerCase())) return null;
  if (!/^\/s-anzeige\/[^/]+\/\d+-\d+-\d+\/?$/.test(u.pathname)) return null;
  return new URL(`https://www.kleinanzeigen.de${u.pathname}`);
}

export function istBildLink(link: string): boolean {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && u.hostname === BILD_HOST && u.pathname.startsWith(BILD_PFAD) && !u.username;
  } catch {
    return false;
  }
}

function glatt(s: string): string {
  return s.replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

/** Liest Titel, Preis, Ort, Merkmale, Beschreibung und Bild-Adressen. null, wenn die Seite keine Anzeige ist. */
export function leseAnzeigenSeite(html: string): GeleseneAnzeige | null {
  const $ = cheerio.load(html);

  const $titel = $("#viewad-title").first().clone();
  $titel.find(".is-hidden, script, style").remove();
  const titel = glatt($titel.text()).replace(/\n/g, " ");

  const $text = $("#viewad-description-text").first().clone();
  $text.find("br").replaceWith("\n");
  const beschreibung = glatt($text.text());

  if (!titel || !beschreibung) return null;

  const preis = glatt($("#viewad-price").first().text()).replace(/\n/g, " ") || null;
  const ort = glatt($("#viewad-locality").first().text()).replace(/\n/g, " ") || null;
  const eingestelltAm = glatt($("#viewad-extra-info span").first().text()) || null;

  const merkmale: { name: string; wert: string }[] = [];
  $("li.addetailslist--detail").each((_, el) => {
    const $li = $(el).clone();
    const wert = glatt($li.find(".addetailslist--detail--value").first().text()).replace(/\n/g, " ");
    $li.find(".addetailslist--detail--value").remove();
    const name = glatt($li.text()).replace(/\n/g, " ");
    if (name && wert) merkmale.push({ name, wert });
  });

  const ausstattung = $("li.checktag")
    .map((_, el) => glatt($(el).text()))
    .get()
    .filter((s) => s.length > 0);

  // Bild-Adressen stehen sauber in den JSON-LD-Blöcken (ImageObject.contentUrl).
  const bildUrls: string[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const daten = JSON.parse($(el).text()) as { "@type"?: string; contentUrl?: unknown };
      if (daten["@type"] === "ImageObject" && typeof daten.contentUrl === "string" && istBildLink(daten.contentUrl)) {
        if (!bildUrls.includes(daten.contentUrl)) bildUrls.push(daten.contentUrl);
      }
    } catch {
      // kaputter Block: überspringen
    }
  });

  return { titel, preis, ort, eingestelltAm, merkmale, ausstattung, beschreibung, bildUrls };
}

/** Baut aus der gelesenen Seite den Anzeigentext, so wie ihn ein Verkäufer einfügen würde. */
export function alsAnzeigentext(a: GeleseneAnzeige): string {
  const zeilen: string[] = [a.titel, ""];
  if (a.preis) zeilen.push(`Preis: ${a.preis}`);
  if (a.ort) zeilen.push(a.ort);
  if (a.eingestelltAm) zeilen.push(`Online seit ${a.eingestelltAm}`);
  if (a.merkmale.length > 0) {
    zeilen.push("");
    for (const m of a.merkmale) zeilen.push(`${m.name}: ${m.wert}`);
  }
  if (a.ausstattung.length > 0) zeilen.push(`Ausstattung: ${a.ausstattung.join(", ")}`);
  zeilen.push("", a.beschreibung);
  return zeilen.join("\n");
}
