// Nachgebaute Anzeigenseite für Tests. Aufbau wie bei Kleinanzeigen (IDs und Klassen),
// Inhalt erfunden. Es steht kein Text und kein Bild einer echten Anzeige im Repo.

/**
 * Ein Bild der Galerie. Eine Adresse allein steht für das übliche Element: `img` plus Bild-Eintrag (JSON-LD).
 * `nurImg` steht für ein Element ohne Bild-Eintrag: Die Adresse steht dann nur am `img`,
 * als `src` oder, bei spät geladenen Bildern, als `data-imgsrc` neben einem Platzhalter.
 */
export type GalerieBild = string | { nurImg: string; spaet?: boolean };

const eintrag = (adresse: string): string =>
  `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ImageObject", contentUrl: adresse })}</script>`;

const PLATZHALTER = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

/** Bilder fremder Anzeigen, die auf jeder nachgebauten Seite stehen. Der Leser darf keines davon zurückgeben. */
export const FREMDE_BILDER = {
  anbieter: [1, 2].map((n) => `https://img.kleinanzeigen.de/api/v1/prod-ads/images/f0/fremd-anbieter-${n}?rule=$_2.JPG`),
  aehnlich: [1, 2, 3].map((n) => `https://img.kleinanzeigen.de/api/v1/prod-ads/images/f1/fremd-aehnlich-${n}?rule=$_2.JPG`),
};

function fremdeAnzeigen(titel: string[], bilder: string[]): string {
  return bilder
    .map(
      (u, i) => `<article class="aditem" data-adid="9${i}">
    <div class="aditem-image"><a href="/s-anzeige/erfunden/9${i}-1-2"><div class="imagebox srpimagebox"><img src="${u}" alt="${titel[i % titel.length]}" />
      ${eintrag(u)}</div></a></div>
    <div class="aditem-main"><h2 class="text-module-begin">${titel[i % titel.length]}</h2><p>Erfundener Text einer fremden Anzeige.</p></div>
  </article>`,
    )
    .join("\n");
}

export function nachgebauteSeite(galerie: GalerieBild[] = []): string {
  const elemente = galerie
    .map((b, i) => {
      const bild =
        typeof b === "string"
          ? `<img src="${b}" alt="Bild ${i + 1}" />\n      ${eintrag(b)}`
          : b.spaet
            ? `<img src="${PLATZHALTER}" data-imgsrc="${b.nurImg}" alt="Bild ${i + 1}" />`
            : `<img src="${b.nurImg}" alt="Bild ${i + 1}" />`;
      return `<div class="galleryimage-element${i === 0 ? " current" : ""}" data-ix="${i}">
      ${bild}
    </div>`;
    })
    .join("\n    ");
  return `<!doctype html><html><head><title>Testhaus in Musterstadt</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"x","url":"https://example.org"}</script>
<script type="application/ld+json">{kaputt</script>
</head><body>
<article id="viewad-product" class="l-container-row">
  <div class="galleryimage-large l-container-row j-gallery-image">
    ${elemente}
  </div>
<div id="viewad-main-info">
  <h1 id="viewad-title" class="boxedarticle--title"><span class="is-hidden">Reserviert • </span>
     Helles Reihenhaus   mit Garten</h1>
  <h2 class="boxedarticle--price" id="viewad-price">
      349.000 € VB</h2>
  <span id="viewad-locality">
      99084 Thüringen - Erfurt</span>
  <div id="viewad-extra-info"><div><i class="icon"></i><span>03.11.2026</span></div><div id="viewad-cntr"><span id="viewad-cntr-num">123</span></div></div>
</div>
<ul class="addetailslist">
  <li class="addetailslist--detail">
     Wohnfläche<span class="addetailslist--detail--value" >
       118 m²</span></li>
  <li class="addetailslist--detail">Zimmer<span class="addetailslist--detail--value">5</span></li>
  <li class="addetailslist--detail">Baujahr<span class="addetailslist--detail--value">1996</span></li>
</ul>
<ul class="checktaglist"><li class="checktag">Garage/Stellplatz</li><li class="checktag">Einbauküche</li></ul>
<p id="viewad-description-text" class="text-force-linebreak" itemprop="description">
   Wir verkaufen unser Reihenhaus von privat.<br /><br />Das Haus hat einen kleinen Garten &amp; eine Garage.<br/>Besichtigung am Wochenende.
</p>
</article>
<section id="vap-pstrads" class="l-container-row">
  <h2>Andere Anzeigen des Anbieters</h2>
  ${fremdeAnzeigen(["Rollschuhe Größe 40", "Küchenherd für Holz"], FREMDE_BILDER.anbieter)}
</section>
<section id="vap-smlrads" class="l-container-row">
  <h2>Das könnte dich auch interessieren</h2>
  ${fremdeAnzeigen(["Bungalow am Stadtrand", "Doppelhaushälfte mit Carport", "Altbau zum Herrichten"], FREMDE_BILDER.aehnlich)}
</section>
</body></html>`;
}
