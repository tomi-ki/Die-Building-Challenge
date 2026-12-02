// Kleines Skript für alle Seiten: Wartehinweis, Beispiel-Link, Zahl der Bilder, Kopierknöpfe.
document.addEventListener("DOMContentLoaded", () => {
  // Formulare, deren Antwort länger dauert, zeigen den Wartehinweis.
  for (const formular of document.querySelectorAll("form[data-wartet]")) {
    formular.addEventListener("submit", () => {
      document.body.classList.add("prueft");
    });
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
});

// Nach "Zurück" im Browser den Wartehinweis wieder ausblenden.
window.addEventListener("pageshow", () => document.body.classList.remove("prueft"));
