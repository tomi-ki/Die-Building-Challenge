// Verhalten der nachgebauten Formularseite. Bildet nach, was am echten Formular gemessen wurde (03.12.2026).
document.addEventListener("DOMContentLoaded", () => {
  // Adresse: Die Vorschlagsliste erscheint nur nach echten Tastendrücken, nicht nach einem gesetzten Wert.
  // Die Vorschläge haben die Form "Straße, Nummer, Postleitzahl, Ort, Deutschland".
  const adresse = document.querySelector("#address");
  const vorschlaege = document.querySelector("[data-vorschlaege]");
  const gewaehlt = document.querySelector("[name=adresse_gewaehlt]");
  const adressFehler = document.querySelector("[data-adresse-fehler]");
  if (adresse && vorschlaege && gewaehlt && adressFehler) {
    let warten = null;
    adresse.addEventListener("keyup", () => {
      gewaehlt.value = "";
      clearTimeout(warten);
      warten = setTimeout(() => {
        const getippt = adresse.value.trim();
        vorschlaege.replaceChildren();
        if (getippt.length < 5) {
          vorschlaege.hidden = true;
          return;
        }
        // In Tests kann die Liste eine feste Adresse nennen, die nicht zur Eingabe passt.
        const text = adresse.dataset.vorschlagFest || getippt;
        const teile = text.split(",").map((t) => t.trim());
        const strasse = /^(.*[^0-9 ]) *([0-9]{1,4} ?[a-zA-Z]?)$/.exec(teile[0] || "");
        const ort = /^([0-9]{5}) +(.+)$/.exec(teile[1] || "");
        const genau = Boolean(strasse && ort);
        const punkt = document.createElement("div");
        punkt.setAttribute("role", "option");
        punkt.className = "ph-address-suggestions__item nb-option";
        punkt.textContent = genau ? [strasse[1], strasse[2], ort[1], ort[2], "Deutschland"].join(", ") : text + ", Deutschland";
        // mousedown statt click: Sonst verliert das Feld vorher den Fokus.
        punkt.addEventListener("mousedown", (e) => e.preventDefault());
        punkt.addEventListener("click", () => {
          if (genau) adresse.value = strasse[1] + " " + strasse[2] + ", " + ort[1] + " " + ort[2] + ", Deutschland";
          gewaehlt.value = genau ? "1" : "";
          adressFehler.hidden = genau;
          vorschlaege.hidden = true;
        });
        vorschlaege.append(punkt);
        vorschlaege.hidden = false;
      }, 200);
    });
  }

  // Objektart: Das Haus hat ein Pflichtfeld Grundstücksfläche und keinen Garten, die Wohnung umgekehrt.
  const details = document.querySelector("[data-details]");
  for (const knopf of document.querySelectorAll("input[name=propertyType]")) {
    knopf.addEventListener("change", () => {
      const typ = knopf.value;
      if (details) details.textContent = typ === "Wohnung" ? "Details zur Wohnung" : "Haus-Spezifikation";
      for (const feld of document.querySelectorAll("[data-nur]")) {
        const zeigen = feld.dataset.nur === "Haus" ? typ !== "Wohnung" : typ === "Wohnung";
        feld.hidden = !zeigen;
        feld.querySelector("input").disabled = !zeigen;
      }
    });
  }

  // Auswahllisten: ein Feld mit role="combobox", das eine Liste mit role="option" öffnet.
  for (const kombi of document.querySelectorAll("[data-kombi]")) {
    const liste = document.querySelector('[data-kombi-liste="' + kombi.id + '"]');
    const feld = document.querySelector('input[type=hidden][name="' + kombi.id + '"]');
    const schalte = (offen) => {
      liste.hidden = !offen;
      kombi.setAttribute("aria-expanded", offen ? "true" : "false");
    };
    kombi.addEventListener("click", () => schalte(liste.hidden));
    // Wie am echten Formular öffnet auch die Eingabetaste die Liste.
    kombi.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && liste.hidden) schalte(true);
    });
    for (const option of liste.querySelectorAll("[role=option]")) {
      option.addEventListener("click", () => {
        feld.value = option.textContent.trim();
        kombi.textContent = feld.value;
        schalte(false);
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") schalte(false);
    });
  }

  // Sterne: Nach der Wahl erscheint darunter eine Zeile mit der Stufe. Sie verschiebt alles, was folgt.
  for (const reihe of document.querySelectorAll("[data-sterne]")) {
    reihe.addEventListener("change", (e) => {
      let zeile = reihe.parentElement.querySelector(".nb-stufe");
      if (!zeile) {
        zeile = document.createElement("p");
        zeile.className = "nb-stufe";
        reihe.after(zeile);
      }
      zeile.textContent = e.target.dataset.stufe;
    });
  }

  // Beschreibung: ein Texteditor ohne Formularfeld. Beim Absenden wandert sein Text in ein verstecktes Feld.
  const editor = document.querySelector("[data-editor]");
  const formular = document.querySelector("form.dib-form");
  if (editor && formular) {
    formular.addEventListener("submit", () => {
      formular.querySelector("[name=description]").value = editor.innerText;
    });
  }

  // Fotos: Jede Übergabe hängt an die vorigen an. Die Vorschaubilder kommen nacheinander, nicht sofort.
  // Mehrere Dateien in einer Übergabe "laden gleichzeitig hoch" und kommen in umgekehrter Reihenfolge an:
  // die vermutete Ursache des falschen Titelbilds am echten Dash (ADR 0010). Die Reihenfolge der Ankunft
  // ist die Reihenfolge der Galerie, das oberste Bild ist das Titelbild.
  const fotos = document.querySelector("[data-fotos]");
  const vorschau = document.querySelector("[data-vorschau]");
  if (fotos && vorschau) {
    let angekommen = new DataTransfer();
    let unterwegs = 0;
    fotos.addEventListener("change", () => {
      const neu = Array.from(fotos.files);
      if (neu.length === 0) return;
      // Für Tests: ein Formular, das bei jeder Übergabe ersetzt, statt anzuhängen.
      if (fotos.dataset.ersetzen === "ja") {
        angekommen = new DataTransfer();
        vorschau.replaceChildren();
      }
      const ziel = angekommen;
      const ankunft = neu.length > 1 ? neu.slice().reverse() : neu;
      unterwegs += ankunft.length;
      ankunft.forEach((datei, i) => {
        setTimeout(() => {
          unterwegs -= 1;
          if (ziel !== angekommen) return;
          ziel.items.add(datei);
          // Wie das echte Dash ein Foto zeigt, ist nicht gemessen. Tests stellen deshalb mehrere Arten nach.
          const art = fotos.dataset.darstellung || "bild";
          if (art === "kachel") {
            // Kachel ohne img und ohne Dateinamen: das Bild als Hintergrund, dazu ein Knopf zum Entfernen.
            const kachel = document.createElement("div");
            kachel.className = "nb-kachel";
            const flaeche = document.createElement("div");
            flaeche.className = "nb-kachel-bild";
            // Über das Stil-Objekt gesetzt, nicht als Attribut: Das erlaubt auch eine strenge Sicherheitsrichtlinie.
            flaeche.style.backgroundImage = 'url("' + fotos.dataset.bild + '")';
            const weg = document.createElement("button");
            weg.type = "button";
            weg.className = "nb-kachel-weg";
            weg.setAttribute("aria-label", "Entfernen");
            weg.textContent = "×";
            kachel.append(flaeche, weg);
            vorschau.append(kachel);
          } else if (art === "zeile") {
            const zeile = document.createElement("p");
            zeile.className = "nb-datei";
            zeile.textContent = datei.name;
            vorschau.append(zeile);
          } else if (art === "bild") {
            const bild = document.createElement("img");
            bild.src = fotos.dataset.bild;
            bild.alt = "Foto " + ziel.files.length;
            bild.title = datei.name;
            bild.width = 96;
            bild.height = 72;
            vorschau.append(bild);
          }
          // art === "keine": Das Formular zeigt nichts. Das Foto ist trotzdem angekommen.
        }, 150 * (i + 1));
      });
    });
    // Abgeschickt wird, was angekommen ist, in der Reihenfolge der Ankunft.
    if (formular) {
      formular.addEventListener("submit", () => {
        fotos.files = angekommen.files;
      });
    }
  }

  // Seite des Dossiers: Teilen öffnet Fenster 1, Weiter Fenster 2, das zweite Weiter wechselt zur Vorschau.
  // So am echten Dash gemessen (03.12.2026).
  const teilen = document.querySelector("[data-teilen]");
  if (teilen) {
    const fenster = (nr) => document.querySelector('[data-fenster="' + nr + '"]');
    teilen.addEventListener("click", () => {
      fenster(1).hidden = false;
    });
    for (const knopf of document.querySelectorAll("[data-abbrechen]")) {
      knopf.addEventListener("click", () => {
        fenster(1).hidden = true;
        fenster(2).hidden = true;
      });
    }
    for (const knopf of document.querySelectorAll("[data-weiter]")) {
      knopf.addEventListener("click", () => {
        if (knopf.dataset.weiter === "2") {
          fenster(1).hidden = true;
          fenster(2).hidden = false;
        } else {
          window.location.href = knopf.dataset.ziel;
        }
      });
    }
  }

  // Vorschau: Herunterladen ist gesperrt, solange "gerechnet" wird.
  const vorschauSeite = document.querySelector("[data-vorschau-seite]");
  if (vorschauSeite) {
    const laden = vorschauSeite.querySelector("[data-herunterladen]");
    setTimeout(() => {
      laden.disabled = false;
    }, Number(vorschauSeite.dataset.sperreMs));
    laden.addEventListener("click", () => {
      window.location.href = laden.dataset.ziel;
    });
  }
});
