// Text, den ein Portal an die Anzeige hängt und der nicht vom Verkäufer stammt: Haftungshinweis des Portals,
// dessen Objektnummer, Links auf dessen Dateien. Fund aus dem dritten echten Durchlauf (04.12.2026): Der
// Haftungstext eines Portals stand samt Portalname in der Beschreibung des Hausdossiers.
//
// Für den Check bleibt der Text, wie er ist. Bereinigt wird nur, was ins Hausdossier und ins Formular der
// Marktwertschätzung geht.

/** Eine Zeile mit einem dieser Muster stammt vom Portal, nicht vom Verkäufer. */
const PORTAL_ZEILE: RegExp[] = [
  // Haftungshinweis: „… ist weder Anbieter noch Vermittler der Immobilie …“
  /weder\s+Anbieter\s+noch\s+Vermittler/i,
  /\bohne-makler\b/i,
  // Objektnummer des Portals
  /^[-•*\s]*Anbieter-(?:Objekt-)?ID\s*:/i,
  /^[-•*\s]*(?:Objekt|Anzeigen|Online)-?(?:ID|Nr\.?|Nummer)\s*:/i,
  // Links führen aus dem Dossier heraus, meist auf Dateien des Portals.
  /https?:\/\/\S+/i,
  /\bwww\.[a-z0-9-]+\.[a-z]{2,}/i,
];

const istPortalZeile = (zeile: string): boolean => PORTAL_ZEILE.some((m) => m.test(zeile));
/** true, wenn der Text mindestens eine Zeile des Portals enthält. */
export const hatPortaltext = (text: string): boolean => text.split(/\r\n?|\n/).some((z) => istPortalZeile(z.trim()));
/**
 * Ein Zitat aus der Anzeige für die Anzeige im Dossier und im Report. Ist die Stelle eine Zeile des Portals,
 * steht statt des Wortlauts nur, woher sie stammt: Der Beleg bleibt, Portalname und Link nicht.
 */
export const zitatOhnePortal = (inhalt: string): string => (hatPortaltext(inhalt) ? "eine Zeile, die das Portal angehängt hat" : `„${inhalt}“`);
const istAufzaehlung = (zeile: string): boolean => /^[-•*]\s/.test(zeile);
/** „Grundrisse:“ kündigt etwas an. Fällt alles Angekündigte weg, fällt auch die Ankündigung. */
const kuendigtAn = (zeile: string): boolean => /^[^:]{1,40}:$/.test(zeile);

/**
 * Nimmt die Zeilen des Portals aus dem Text einer Anzeige. Der Rest bleibt wortgleich, auch die Leerzeilen.
 * Eine Zeile wie „Grundrisse:“ fällt mit weg, wenn danach nur Zeilen des Portals standen.
 */
export function ohnePortaltext(text: string): string {
  const zeilen = text.replace(/\r\n?/g, "\n").split("\n");
  const weg = zeilen.map((z) => istPortalZeile(z.trim()));
  for (let n = 0; n < zeilen.length; n++) {
    const z = zeilen[n]!.trim();
    if (weg[n] || !kuendigtAn(z)) continue;
    // Was folgt auf die Ankündigung? Nur gestrichene Zeilen bis zur nächsten Zeile, die keine Aufzählung ist: Dann ist sie leer.
    let gestrichen = 0;
    let bleibt = false;
    for (let m = n + 1; m < zeilen.length; m++) {
      const f = zeilen[m]!.trim();
      if (f === "") continue;
      if (weg[m]) {
        gestrichen++;
        continue;
      }
      bleibt = gestrichen === 0 || istAufzaehlung(f);
      break;
    }
    if (gestrichen > 0 && !bleibt) weg[n] = true;
  }
  return zeilen
    .filter((_, n) => !weg[n])
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
