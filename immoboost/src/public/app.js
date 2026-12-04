// Kleines Skript für alle Seiten: Wartehinweis, Fortschritt langer Läufe, Beispiel-Link, Zahl der Bilder, Kopierknöpfe.
document.addEventListener("DOMContentLoaded", () => {
  // Formulare, deren Antwort einen Moment dauert, zeigen den Wartehinweis.
  const wartet = (formular) => {
    formular.addEventListener("submit", () => {
      document.body.classList.add("prueft");
    });
  };
  for (const formular of document.querySelectorAll("form[data-wartet]")) wartet(formular);

  // Fortschritt eines Laufs (Check, neue Anzeige, Hausdossier): Der Server rendert die Anzeige, hier wird
  // sie nur nachgezogen. Zweimal je Sekunde kommt der Stand als HTML-Stück. Getauscht werden Klassen, Texte und
  // der Wert des Balkens, damit nichts flackert. Ohne dieses Skript lädt die Seite sich selbst neu.
  const lauf = document.querySelector("[data-lauf]");
  if (lauf && lauf.dataset.status === "laeuft") {
    const text = (alt, neu, selektor) => {
      const a = alt.querySelector(selektor);
      const n = neu.querySelector(selektor);
      if (a && n && a.textContent !== n.textContent) a.textContent = n.textContent;
    };
    const gleicheAn = (neu) => {
      const balken = lauf.querySelector(".lauf-balken");
      const neuerBalken = neu.querySelector(".lauf-balken");
      if (balken && neuerBalken && balken.value !== neuerBalken.value) {
        balken.value = neuerBalken.value;
        balken.textContent = neuerBalken.textContent;
      }
      text(lauf, neu, ".lauf-rest");
      text(lauf, neu, ".lauf-prozent");
      // Für Vorleseprogramme: nur ansagen, wenn sich der Schritt ändert.
      text(lauf, neu, "[data-live]");
      for (const neuerSchritt of neu.querySelectorAll("[data-schritt]")) {
        const schritt = lauf.querySelector(`[data-schritt="${neuerSchritt.dataset.schritt}"]`);
        if (!schritt) return false;
        if (schritt.className !== neuerSchritt.className) schritt.className = neuerSchritt.className;
        text(schritt, neuerSchritt, ".lauf-name .nur-vorlesen");
        text(schritt, neuerSchritt, ".lauf-zeile");
        const fakten = schritt.querySelector(".lauf-fakten");
        const neueFakten = neuerSchritt.querySelector(".lauf-fakten");
        if (fakten && neueFakten && fakten.innerHTML !== neueFakten.innerHTML) fakten.replaceChildren(...neueFakten.childNodes);
      }
      // Der Knopf zum Abbrechen weicht einem Satz, sobald Abbrechen nicht mehr geht.
      const abbruch = lauf.querySelector("[data-abbruch]");
      const neuerAbbruch = neu.querySelector("[data-abbruch]");
      if (abbruch && neuerAbbruch && abbruch.dataset.art !== neuerAbbruch.dataset.art) {
        abbruch.dataset.art = neuerAbbruch.dataset.art;
        abbruch.replaceChildren(...neuerAbbruch.childNodes);
        for (const formular of abbruch.querySelectorAll("form[data-wartet]")) wartet(formular);
      }
      return true;
    };
    const frage = async () => {
      // Der Nutzer hat gerade auf Abbrechen geklickt: Die Antwort darauf ist die nächste Seite.
      if (document.body.classList.contains("prueft")) return setTimeout(frage, 1000);
      let neu = null;
      try {
        const antwort = await fetch(lauf.dataset.stand, { headers: { Accept: "text/html" }, cache: "no-store" });
        // Den Vorgang gibt es nicht mehr, zum Beispiel weil er in einem anderen Tab abgebrochen wurde.
        if (antwort.status === 404) return location.reload();
        if (!antwort.ok) throw new Error(String(antwort.status));
        neu = new DOMParser().parseFromString(await antwort.text(), "text/html").querySelector("[data-lauf]");
      } catch {
        // Server kurz nicht erreichbar: später noch einmal fragen.
        return setTimeout(frage, 3000);
      }
      if (!neu) return location.reload();
      if (neu.dataset.status !== "laeuft") {
        // Fertig, gescheitert oder abgebrochen: Die ganze Seite kommt vom Server.
        const ziel = neu.dataset.ziel || location.pathname;
        if (ziel === location.pathname + location.search) return location.reload();
        return location.replace(ziel);
      }
      if (!gleicheAn(neu)) return location.reload();
      setTimeout(frage, 500);
    };
    setTimeout(frage, 400);
  }

  const demoKnopf = document.querySelector("[data-demo-link]");
  const linkFeld = document.querySelector("#link");
  if (demoKnopf && linkFeld) {
    demoKnopf.addEventListener("click", () => {
      linkFeld.value = demoKnopf.dataset.demoLink;
      linkFeld.focus();
    });
  }

  const bilder = document.querySelector("#bilder");
  const zahl = document.querySelector("[data-bildzahl]");
  if (bilder && zahl) {
    bilder.addEventListener("change", () => {
      const n = bilder.files.length;
      zahl.textContent = n === 0 ? "" : n > 20 ? `${n} Bilder gewählt. Erlaubt sind höchstens 20.` : `${n} Bilder gewählt.`;
    });
  }

  for (const knopf of document.querySelectorAll("[data-kopiere]")) {
    const beschriftung = knopf.textContent;
    knopf.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(knopf.dataset.kopiere);
        knopf.textContent = "Kopiert";
      } catch {
        knopf.textContent = "Kopieren nicht möglich, bitte Text markieren";
      }
      setTimeout(() => {
        knopf.textContent = beschriftung;
      }, 2500);
    });
  }

  // Lightbox: Jedes kleine Bild mit data-zoom öffnet sich groß. Bilder derselben Gruppe lassen sich
  // durchblättern (Pfeiltasten, Knöpfe, Wischen). Esc oder ein Klick neben das Bild schließt.
  // Ohne dieses Skript ist jedes Bild ein gewöhnlicher Link auf die Bilddatei.
  const zoomLinks = [...document.querySelectorAll("a[data-zoom]")];
  if (zoomLinks.length > 0 && typeof HTMLDialogElement === "function") {
    const kasten = document.createElement("dialog");
    kasten.className = "lichtkasten";
    kasten.setAttribute("aria-label", "Bild in groß");
    const knopf = (klasse, name, zeichen) => {
      const k = document.createElement("button");
      k.type = "button";
      k.className = `lk-knopf ${klasse}`;
      k.setAttribute("aria-label", name);
      k.textContent = zeichen;
      return k;
    };
    const zu = knopf("lk-zu", "Schließen", "×");
    const vor = knopf("lk-vor", "Vorheriges Bild", "‹");
    const weiter = knopf("lk-weiter", "Nächstes Bild", "›");
    const figur = document.createElement("figure");
    figur.className = "lk-bild";
    const gross = document.createElement("img");
    gross.alt = "";
    const unter = document.createElement("figcaption");
    figur.append(gross, unter);
    kasten.append(zu, vor, figur, weiter);
    document.body.append(kasten);

    let gruppe = [];
    let stelle = 0;
    const zeige = (i) => {
      stelle = (i + gruppe.length) % gruppe.length;
      const link = gruppe[stelle];
      gross.src = link.href;
      gross.alt = link.dataset.titel || "";
      unter.textContent = link.dataset.titel || "";
      if (gruppe.length > 1) {
        const zaehler = document.createElement("span");
        zaehler.className = "lk-zaehler";
        zaehler.textContent = `${stelle + 1} von ${gruppe.length}`;
        unter.append(zaehler);
      }
      vor.hidden = weiter.hidden = gruppe.length < 2;
    };
    for (const link of zoomLinks) {
      link.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        gruppe = zoomLinks.filter((x) => x.dataset.zoom === link.dataset.zoom);
        zeige(gruppe.indexOf(link));
        kasten.showModal();
      });
    }
    zu.addEventListener("click", () => kasten.close());
    vor.addEventListener("click", () => zeige(stelle - 1));
    weiter.addEventListener("click", () => zeige(stelle + 1));
    kasten.addEventListener("click", (e) => {
      if (e.target === kasten || e.target === figur) kasten.close();
    });
    kasten.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") zeige(stelle - 1);
      if (e.key === "ArrowRight") zeige(stelle + 1);
    });
    kasten.addEventListener("close", () => {
      gross.removeAttribute("src");
      gruppe[stelle]?.focus();
    });
    let startX = null;
    kasten.addEventListener("touchstart", (e) => (startX = e.changedTouches[0].clientX), { passive: true });
    kasten.addEventListener("touchend", (e) => {
      if (startX === null || gruppe.length < 2) return;
      const weg = e.changedTouches[0].clientX - startX;
      if (Math.abs(weg) > 50) zeige(stelle + (weg < 0 ? 1 : -1));
      startX = null;
    });
  }

  // Vorher und nachher: Der Schieber legt das zweite Bild über das erste und schneidet es an der Linie ab.
  for (const vergleich of document.querySelectorAll("[data-vergleich]")) {
    const regler = vergleich.querySelector(".vg-regler");
    const flaeche = vergleich.querySelector(".vg-flaeche");
    if (!regler || !flaeche) continue;
    vergleich.classList.add("vg-an");
    const setze = () => flaeche.style.setProperty("--teil", `${regler.value}%`);
    regler.addEventListener("input", setze);
    setze();
  }
});

// Nach "Zurück" im Browser den Wartehinweis wieder ausblenden.
window.addEventListener("pageshow", () => document.body.classList.remove("prueft"));
