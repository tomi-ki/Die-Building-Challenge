// Nachgebaute Anzeigenseite für Tests. Aufbau wie bei Kleinanzeigen (IDs und Klassen),
// Inhalt erfunden. Es steht kein Text einer echten Anzeige im Repo.
export function nachgebauteSeite(bildUrls: string[] = []): string {
  const ld = bildUrls
    .map(
      (u) =>
        `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ImageObject", contentUrl: u })}</script>`,
    )
    .join("\n");
  return `<!doctype html><html><head><title>Testhaus in Musterstadt</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"x","url":"https://example.org"}</script>
<script type="application/ld+json">{kaputt</script>
${ld}
</head><body>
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
</body></html>`;
}
