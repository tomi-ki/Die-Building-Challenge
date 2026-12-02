/* ImmoBoost Demo-Ablauf - gemeinsam für alle 10 Mockups.
   Simulation: Es wird nichts geprüft, nichts gespeichert, nichts gesendet.
   Jede Seite liefert nur ein Formular mit data-ib-form und Farben als CSS-Variablen (--ib-*). */
(function () {
  "use strict";

  var SAMPLE_LINK = "https://www.kleinanzeigen.de/s-anzeige/haus-zu-verkaufen/0000000000-208-0000";
  var SAMPLE_MAIL = "name@post.example";
  var LINK_OK = /^(https?:\/\/)?(www\.)?kleinanzeigen\.de\/s-anzeige\/\S+/i;
  var MAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, reduce ? 0 : ms); }); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---------- Stil des Beispiel-Postfachs (Farben kommen von der Seite) ---------- */
  var css = [
    ".ib-dlg{--_ink:var(--ib-ink,#0E2A47);--_mut:var(--ib-muted,#51627A);--_bg:var(--ib-mail-bg,#fff);--_soft:var(--ib-soft,#F4F6F9);--_line:var(--ib-line,#D8DFE9);--_acc:var(--ib-accent,#1B6FB5);--_cta:var(--ib-cta,#E8B33A);--_ctaink:var(--ib-cta-ink,#0E2A47);--_good:var(--ib-good,#2F8F5B);--_bad:var(--ib-bad,#C2412D);--_r:var(--ib-radius,14px);",
    "width:min(980px,calc(100% - 24px));max-height:calc(100% - 24px);padding:0;border:0;border-radius:var(--_r);background:var(--_bg);color:var(--_ink);font-family:var(--ib-font,system-ui,sans-serif);box-shadow:0 30px 80px -20px rgba(0,0,0,.5);overflow:hidden}",
    ".ib-dlg::backdrop{background:rgba(10,20,35,.55)}",
    /* Bewegung (emil, motion-design: Corporate): Fenster geht weich auf, Mails gleiten herein, Knöpfe geben nach */
    ".ib-dlg[open]{animation:ib-pop 320ms cubic-bezier(.23,1,.32,1)}",
    ".ib-dlg[open]::backdrop{animation:ib-fade 320ms ease}",
    ".ib-pane > *{animation:ib-rise 260ms cubic-bezier(.23,1,.32,1) both}",
    ".ib-btn,.ib-x,.ib-item{transition:transform 160ms cubic-bezier(.23,1,.32,1),background-color 160ms ease,box-shadow 160ms ease}",
    ".ib-btn:active,.ib-x:active{transform:scale(.97)}",
    "@media (hover:hover) and (pointer:fine){.ib-btn:hover{box-shadow:0 6px 16px -8px rgba(0,0,0,.45)}.ib-item:hover{background:var(--_bg)}}",
    ".ib-ring{animation:ib-ring 700ms cubic-bezier(.23,1,.32,1) both}",
    "@property --p{syntax:'<number>';inherits:false;initial-value:0}",
    "@keyframes ib-pop{from{opacity:0;transform:translateY(10px) scale(.97)}}",
    "@keyframes ib-fade{from{opacity:0}}",
    "@keyframes ib-rise{from{opacity:0;transform:translateY(6px)}}",
    "@keyframes ib-ring{from{--p:0}}",
    ".ib-dlg *{box-sizing:border-box}",
    ".ib-top{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--_line);background:var(--_soft);flex-wrap:wrap}",
    ".ib-top b{font-size:.95rem}",
    ".ib-top .ib-addr{color:var(--_mut);font-size:.85rem;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".ib-badge{font-size:.75rem;font-weight:700;letter-spacing:.02em;padding:3px 10px;border-radius:999px;background:var(--_cta);color:var(--_ctaink)}",
    ".ib-x{border:0;background:transparent;font-size:1.5rem;line-height:1;cursor:pointer;color:var(--_ink);padding:2px 8px;border-radius:8px}",
    ".ib-x:hover{background:var(--_line)}",
    ".ib-body{display:grid;grid-template-columns:260px minmax(0,1fr);height:min(640px,calc(100vh - 110px))}",
    ".ib-list{border-right:1px solid var(--_line);overflow:auto;background:var(--_soft)}",
    ".ib-item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--_line);background:transparent;padding:12px 14px;cursor:pointer;font:inherit;color:inherit;animation:ib-in .35s both}",
    ".ib-item[aria-current=true]{background:var(--_bg);box-shadow:inset 3px 0 0 var(--_acc)}",
    ".ib-item small{display:block;color:var(--_mut);font-size:.75rem}",
    ".ib-item span{display:block;font-weight:600;font-size:.88rem;line-height:1.3;margin-top:2px}",
    ".ib-item.new span::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--_acc);margin-right:6px;vertical-align:1px}",
    ".ib-empty{padding:16px;color:var(--_mut);font-size:.85rem}",
    ".ib-pane{overflow:auto;padding:22px 26px 28px}",
    ".ib-pane h3{font-family:var(--ib-display,inherit);font-size:1.35rem;line-height:1.2;margin:0 0 4px}",
    ".ib-meta{color:var(--_mut);font-size:.82rem;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--_line)}",
    ".ib-pane p{margin:0 0 12px;line-height:1.55}",
    ".ib-btn{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:10px;padding:11px 18px;font:700 .95rem var(--ib-font,inherit);cursor:pointer;background:var(--_acc);color:#fff}",
    ".ib-btn.cta{background:var(--_cta);color:var(--_ctaink)}",
    ".ib-btn.ghost{background:transparent;color:var(--_ink);border:1.5px solid var(--_line)}",
    ".ib-btn:focus-visible,.ib-item:focus-visible,.ib-x:focus-visible{outline:3px solid var(--_acc);outline-offset:2px}",
    ".ib-link{word-break:break-all;color:var(--_mut);font-size:.85rem}",
    ".ib-note{font-size:.8rem;color:var(--_mut);margin-top:14px}",
    ".ib-steps{list-style:none;padding:0;margin:18px 0 0;display:grid;gap:10px}",
    ".ib-steps li{display:flex;gap:10px;align-items:center;color:var(--_mut);transition:color .3s}",
    ".ib-steps li i{width:22px;height:22px;border-radius:50%;border:2px solid var(--_line);flex:none;display:grid;place-items:center;font-style:normal;font-size:.75rem;font-weight:800;color:#fff}",
    ".ib-steps li.done{color:var(--_ink)}",
    ".ib-steps li.done i{background:var(--_good);border-color:var(--_good)}",
    ".ib-steps li.run i{border-color:var(--_acc);border-top-color:transparent;animation:ib-spin .8s linear infinite}",
    ".ib-score{display:flex;gap:18px;align-items:center;padding:16px;border:1px solid var(--_line);border-radius:12px;background:var(--_soft);margin-bottom:18px}",
    ".ib-ring{--p:0;width:86px;height:86px;border-radius:50%;flex:none;display:grid;place-items:center;background:conic-gradient(var(--_ringc,var(--_bad)) calc(var(--p)*1%),var(--_line) 0)}",
    ".ib-ring b{display:grid;place-items:center;width:68px;height:68px;border-radius:50%;background:var(--_bg);font-size:1.5rem;font-variant-numeric:tabular-nums}",
    ".ib-score p{margin:0}",
    ".ib-h4{font-weight:700;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;color:var(--_mut);margin:20px 0 8px}",
    ".ib-tips{margin:0;padding:0;list-style:none;display:grid;gap:10px;counter-reset:t}",
    ".ib-tips li{display:grid;grid-template-columns:28px 1fr;gap:10px;line-height:1.45;counter-increment:t}",
    ".ib-tips li::before{content:counter(t);width:26px;height:26px;border-radius:50%;background:var(--_acc);color:#fff;display:grid;place-items:center;font-weight:700;font-size:.85rem}",
    ".ib-title{padding:14px 16px;border-left:4px solid var(--_good);background:var(--_soft);border-radius:0 10px 10px 0;font-weight:700;font-size:1.05rem;line-height:1.35}",
    ".ib-lock{position:relative;border:1px solid var(--_line);border-radius:12px;overflow:hidden}",
    ".ib-lock .ib-blur{padding:16px;filter:blur(5px);user-select:none;pointer-events:none;line-height:1.55}",
    ".ib-lock .ib-over{position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:8px;text-align:center;padding:16px;background:linear-gradient(to bottom,rgba(255,255,255,.35),rgba(255,255,255,.85))}",
    ".ib-lock .ib-over small{color:var(--_mut);font-size:.8rem}",
    ".ib-full{border:1px solid var(--_line);border-radius:12px;padding:16px 18px}",
    /* Verdeckt: Tipps und neue Anzeige bleiben in der Demo unscharf, damit das Beispiel nichts verrät */
    ".ib-veil{position:relative}",
    ".ib-vc{filter:blur(5px);user-select:none;-webkit-user-select:none;pointer-events:none}",
    ".ib-vl{position:absolute;inset:0;display:grid;place-items:center;padding:12px;text-align:center}",
    ".ib-vl span{padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.95);color:var(--_ink);font-weight:600;font-size:.86rem;box-shadow:0 8px 22px -10px rgba(0,0,0,.35)}",
    ".ib-btn[disabled]{opacity:.5;cursor:not-allowed}",
    ".ib-full h5{font-size:1.1rem;margin:0 0 10px;line-height:1.3}",
    ".ib-full ul{margin:6px 0 0;padding-left:18px;line-height:1.6}",
    ".ib-miss{background:#FFF6DB;padding:0 4px;border-radius:4px}",
    ".ib-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:16px}",
    ".ib-toast{margin-top:12px;padding:10px 14px;border-radius:10px;background:var(--_soft);border:1px dashed var(--_mut);font-size:.88rem}",
    ".ib-err{margin-top:10px;padding:10px 14px;border-radius:10px;background:#FDECEA;color:#8A1F11;font-size:.9rem;line-height:1.4}",
    ".ib-err[hidden]{display:none}",
    "@keyframes ib-in{from{opacity:0;transform:translateY(-6px)}}",
    "@keyframes ib-spin{to{transform:rotate(360deg)}}",
    "@media (max-width:720px){.ib-body{grid-template-columns:1fr;grid-template-rows:auto 1fr;height:calc(100vh - 90px)}.ib-list{display:flex;overflow-x:auto;border-right:0;border-bottom:1px solid var(--_line)}.ib-item{min-width:190px;border-bottom:0;border-right:1px solid var(--_line)}.ib-pane{padding:18px}}",
    "@media (prefers-reduced-motion:reduce){.ib-dlg *{animation:none!important;transition:none!important}}"
  ].join("");
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  /* ---------- Beispiel-Postfach ---------- */
  var dlg = document.createElement("dialog");
  dlg.className = "ib-dlg";
  dlg.setAttribute("aria-label", "Beispiel-Postfach der ImmoBoost-Demo");
  dlg.innerHTML =
    '<div class="ib-top"><b>Beispiel-Postfach</b><span class="ib-addr"></span>' +
    '<span class="ib-badge">Demo: nichts wird geprüft oder gesendet</span>' +
    '<button class="ib-x" type="button" aria-label="Demo schließen">×</button></div>' +
    '<div class="ib-body"><nav class="ib-list" aria-label="E-Mails"></nav><article class="ib-pane" aria-live="polite"></article></div>';
  document.body.appendChild(dlg);
  var list = dlg.querySelector(".ib-list");
  var pane = dlg.querySelector(".ib-pane");
  dlg.querySelector(".ib-x").addEventListener("click", function () { dlg.close(); });

  var state = { link: "", mail: "", mails: [], run: 0 };

  function addMail(id, subject, render) {
    state.mails.forEach(function (m) { m.el.classList.remove("new"); });
    var el = document.createElement("button");
    el.type = "button";
    el.className = "ib-item new";
    el.innerHTML = "<small>ImmoBoost · gerade eben</small><span>" + esc(subject) + "</span>";
    var m = { id: id, subject: subject, render: render, el: el };
    el.addEventListener("click", function () { open(m); });
    var empty = list.querySelector(".ib-empty");
    if (empty) empty.remove();
    list.insertBefore(el, list.firstChild);
    state.mails.push(m);
    open(m);
  }

  function open(m) {
    state.mails.forEach(function (x) { x.el.setAttribute("aria-current", x === m ? "true" : "false"); });
    pane.innerHTML =
      "<h3>" + esc(m.subject) + "</h3>" +
      '<div class="ib-meta">Von: ImmoBoost &lt;ergebnis@immoboost.example&gt; · An: ' + esc(state.mail) + "</div>";
    m.render(pane);
    pane.scrollTop = 0;
  }

  /* Mail 1: Double-Opt-in */
  function mailConfirm(p) {
    var div = document.createElement("div");
    div.innerHTML =
      "<p>Guten Tag,</p>" +
      "<p>Sie haben bei ImmoBoost einen kostenlosen Check für diese Anzeige angefordert:</p>" +
      '<p class="ib-link">' + esc(state.link) + "</p>" +
      "<p>Bitte bestätigen Sie Ihre E-Mail-Adresse. Erst danach prüfen wir Ihre Anzeige und schicken Ihnen das Ergebnis.</p>" +
      '<button class="ib-btn" type="button" data-act="confirm">E-Mail-Adresse bestätigen</button>' +
      '<p class="ib-note">Sie haben nichts angefordert? Dann ignorieren Sie diese Mail. Ohne Bestätigung speichern wir nichts.</p>';
    p.appendChild(div);
    div.querySelector("[data-act=confirm]").addEventListener("click", confirmed);
  }

  async function confirmed() {
    var run = state.run;
    pane.innerHTML =
      "<h3>Ihre Anzeige wird geprüft</h3>" +
      '<div class="ib-meta">Danke, Ihre E-Mail-Adresse ist bestätigt.</div>' +
      '<ol class="ib-steps">' +
      "<li><i></i>Anzeige lesen</li>" +
      "<li><i></i>Titel und Beschreibung bewerten</li>" +
      "<li><i></i>Fehlende Eckdaten finden</li>" +
      "<li><i></i>Ergebnis von einem Menschen freigeben</li></ol>" +
      '<p class="ib-note">In der Demo dauert das Sekunden. Im echten Betrieb: [Lieferzeit wird festgelegt].</p>';
    var steps = pane.querySelectorAll(".ib-steps li");
    for (var i = 0; i < steps.length; i++) {
      if (run !== state.run) return;
      steps[i].className = "run";
      await wait(650);
      steps[i].className = "done";
      steps[i].querySelector("i").textContent = "✓";
    }
    await wait(350);
    if (run !== state.run) return;
    addMail("free", "Ihr kostenloses Ergebnis: Score 28 von 100", mailFree);
  }

  /* Mail 2: Gratis-Ergebnis */
  function mailFree(p) {
    var div = document.createElement("div");
    div.innerHTML =
      '<div class="ib-score"><div class="ib-ring" style="--p:28"><b>28</b></div>' +
      "<div><p><strong>Ihr Anzeigen-Score: 28 von 100</strong></p>" +
      '<p style="color:var(--_mut)">Ihre Anzeige hat Potenzial. Käufer erfahren bisher zu wenig über Ihr Haus.</p></div></div>' +
      '<div class="ib-veil"><div class="ib-vc" aria-hidden="true">' +
      '<div class="ib-h4">3 Verbesserungen</div>' +
      '<ol class="ib-tips">' +
      "<li><span><strong>Titel:</strong> Nennen Sie Haustyp, Wohnfläche und das stärkste Merkmal, zum Beispiel den Wintergarten.</span></li>" +
      "<li><span><strong>Eckdaten:</strong> Baujahr, Grundstücksgröße und Angaben zum Energieausweis fehlen.</span></li>" +
      "<li><span><strong>Beschreibung:</strong> Ein Satz reicht nicht. Beschreiben Sie Räume, Wintergarten und Lage in kurzen Absätzen.</span></li></ol>" +
      '<div class="ib-h4">Ihr neuer Titel</div>' +
      '<div class="ib-title">Gepflegtes Klinkerhaus mit Wintergarten in ruhiger Lage, 128 m²</div></div>' +
      '<div class="ib-vl"><span>In der Demo verdeckt: Ihre Tipps kommen für Ihre eigene Anzeige</span></div></div>' +
      '<div class="ib-h4">Ihre neue Beschreibung</div>' +
      '<div class="ib-lock"><div class="ib-blur" aria-hidden="true">Dieses gepflegte Einfamilienhaus bietet Platz für die ganze Familie. Auf 128 m² Wohnfläche verteilen sich vier helle Zimmer, eine Küche mit Fenster und ein Bad mit Wanne und Dusche. Wintergarten und eingewachsener Garten laden das ganze Jahr nach draußen. Die Straße ist ruhig, Schule, Supermarkt und Bahnhof erreichen Sie in wenigen Minuten.</div>' +
      '<div class="ib-over"><strong>Die vollständige Anzeige ist bereit.</strong>' +
      '<button class="ib-btn cta" type="button" data-act="buy">Für 15 € freischalten</button>' +
      "<small>einmalig · inkl. MwSt. · kein Abo</small></div></div>" +
      '<p class="ib-note">Beispielwerte. Im echten Betrieb entstehen Score und Hinweise aus Ihrer Anzeige.</p>';
    p.appendChild(div);
    div.querySelector("[data-act=buy]").addEventListener("click", function (e) { bought(e.currentTarget); });
  }

  async function bought(btn) {
    var run = state.run;
    btn.disabled = true;
    var t = document.createElement("div");
    t.className = "ib-toast";
    t.textContent = "Beispiel-Zahlung: In der Demo wird nichts berechnet. Zahlungsarten: [werden festgelegt].";
    btn.closest(".ib-lock").after(t);
    await wait(1400);
    if (run !== state.run) return;
    addMail("full", "Ihre vollständige Anzeige ist da", mailFull);
  }

  /* Mail 3: Vollständige Anzeige */
  var FULL_TEXT =
    "Gepflegtes Klinkerhaus mit Wintergarten in ruhiger Lage, 128 m²\n\n" +
    "Dieses gepflegte Einfamilienhaus bietet Platz für die ganze Familie. Auf 128 m² Wohnfläche verteilen sich vier helle Zimmer, eine Küche mit Fenster und ein Bad mit Wanne und Dusche.\n\n" +
    "Wintergarten und eingewachsener Garten laden das ganze Jahr nach draußen. Die Straße ist ruhig, Schule, Supermarkt und Bahnhof erreichen Sie in wenigen Minuten.\n\n" +
    "Eckdaten:\n- Wohnfläche: 128 m²\n- Zimmer: 4\n- Grundstück: [bitte ergänzen]\n- Baujahr: [bitte ergänzen]\n- Energieausweis: [bitte ergänzen]\n\n" +
    "Besichtigungen sind nach Absprache möglich, gern auch am Wochenende.";

  function mailFull(p) {
    var div = document.createElement("div");
    div.innerHTML =
      "<p>Vielen Dank für Ihr Vertrauen. Hier ist Ihre vollständige Anzeige, geprüft von einem Menschen:</p>" +
      '<div class="ib-veil"><div class="ib-vc" aria-hidden="true">' +
      '<div class="ib-full"><h5>Gepflegtes Klinkerhaus mit Wintergarten in ruhiger Lage, 128 m²</h5>' +
      "<p>Dieses gepflegte Einfamilienhaus bietet Platz für die ganze Familie. Auf 128 m² Wohnfläche verteilen sich vier helle Zimmer, eine Küche mit Fenster und ein Bad mit Wanne und Dusche.</p>" +
      "<p>Wintergarten und eingewachsener Garten laden das ganze Jahr nach draußen. Die Straße ist ruhig, Schule, Supermarkt und Bahnhof erreichen Sie in wenigen Minuten.</p>" +
      "<strong>Eckdaten</strong><ul>" +
      "<li>Wohnfläche: 128 m²</li><li>Zimmer: 4</li>" +
      '<li>Grundstück: <span class="ib-miss">[bitte ergänzen]</span></li>' +
      '<li>Baujahr: <span class="ib-miss">[bitte ergänzen]</span></li>' +
      '<li>Energieausweis: <span class="ib-miss">[bitte ergänzen]</span></li></ul>' +
      '<p style="margin-top:12px">Besichtigungen sind nach Absprache möglich, gern auch am Wochenende.</p></div></div>' +
      '<div class="ib-vl"><span>In der Demo verdeckt: Hier steht Ihre neue Anzeige</span></div></div>' +
      '<div class="ib-score" style="margin-top:16px"><div class="ib-ring" style="--p:86;--_ringc:var(--_good)"><b>86</b></div>' +
      "<div><p><strong>Neuer Score: 86 von 100</strong></p>" +
      '<p style="color:var(--_mut)">Mit den ergänzten Eckdaten steigt er weiter.</p></div></div>' +
      '<p class="ib-note">Gelb markierte Angaben standen nicht in Ihrer Anzeige. Bitte ergänzen Sie sie. Wir erfinden keine Fakten.</p>' +
      '<div class="ib-row"><button class="ib-btn" type="button" data-act="copy" disabled title="Im echten Betrieb kopieren Sie hier Ihren Text">Text kopieren</button>' +
      '<button class="ib-btn ghost" type="button" data-act="restart">Demo neu starten</button></div>' +
      '<p class="ib-note"><strong>So geht es weiter:</strong> In Kleinanzeigen Ihre Anzeige öffnen, „Bearbeiten“ wählen, den Text einfügen, speichern.</p>';
    p.appendChild(div);
    div.querySelector("[data-act=restart]").addEventListener("click", function () { dlg.close(); });
  }

  function start(link, mail) {
    state.run++;
    state.link = link;
    state.mail = mail;
    state.mails = [];
    list.innerHTML = '<div class="ib-empty">Noch keine E-Mails.</div>';
    dlg.querySelector(".ib-addr").textContent = "Posteingang von " + mail;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    pane.innerHTML = '<p class="ib-note">Wir senden Ihnen eine Bestätigungsmail …</p>';
    wait(700).then(function () {
      addMail("confirm", "Bitte bestätigen Sie Ihre E-Mail-Adresse", mailConfirm);
    });
  }

  /* ---------- Formulare auf der Seite ---------- */
  function errBox(form) {
    var e = form.querySelector("[data-ib-error]");
    if (!e) {
      e = document.createElement("div");
      e.setAttribute("data-ib-error", "");
      form.appendChild(e);
    }
    e.classList.add("ib-err");
    e.setAttribute("role", "alert");
    return e;
  }

  document.querySelectorAll("form[data-ib-form]").forEach(function (form) {
    var link = form.querySelector("[name=link]");
    var mail = form.querySelector("[name=email]");
    var ok = form.querySelector("[name=consent]");

    /* Kit-Modus (Entwurf mit taste-skill): system.js prüft die Felder und zeigt die Fehler unter jedem Feld.
       demo.js startet das Postfach nur, wenn alles gültig ist. */
    if (form.hasAttribute("data-ib-kit")) {
      form.addEventListener("submit", function (ev) {
        if (!form.checkValidity()) return;
        ev.preventDefault();
        start(link.value.trim(), mail.value.trim());
      });
      var s = form.querySelector("[data-ib-sample]");
      if (s) s.addEventListener("click", function () {
        link.value = SAMPLE_LINK;
        mail.value = SAMPLE_MAIL;
        if (ok) ok.checked = true;
        [link, mail, ok].forEach(function (el) { if (el) { el.removeAttribute("aria-invalid"); el.dispatchEvent(new Event("input")); } });
        form.querySelectorAll(".field__error").forEach(function (e) { e.hidden = true; });
      });
      return;
    }

    var err = errBox(form);
    err.hidden = true;
    form.noValidate = true;

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var problems = [];
      var l = link.value.trim();
      var m = mail.value.trim();
      if (!LINK_OK.test(l)) problems.push("Bitte fügen Sie den Link einer Anzeige von kleinanzeigen.de ein. Er beginnt meist mit https://www.kleinanzeigen.de/s-anzeige/");
      if (!MAIL_OK.test(m)) problems.push("Bitte geben Sie eine gültige E-Mail-Adresse ein.");
      if (ok && !ok.checked) problems.push("Bitte setzen Sie das Häkchen zur Einwilligung. Ohne sie dürfen wir Ihnen nichts schicken.");
      if (problems.length) {
        err.innerHTML = problems.map(esc).join("<br>");
        err.hidden = false;
        (problems[0].indexOf("Link") > -1 ? link : problems[0].indexOf("E-Mail") > -1 ? mail : ok).focus();
        return;
      }
      err.hidden = true;
      start(l, m);
    });

    var sample = form.querySelector("[data-ib-sample]");
    if (sample) sample.addEventListener("click", function () {
      link.value = SAMPLE_LINK;
      mail.value = SAMPLE_MAIL;
      if (ok) ok.checked = true;
      err.hidden = true;
    });
  });

  /* Knöpfe, die zum ersten Formular springen */
  document.querySelectorAll("[data-ib-goto]").forEach(function (b) {
    b.addEventListener("click", function (e) {
      var f = document.querySelector("form[data-ib-form]");
      if (!f) return;
      e.preventDefault();
      f.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      setTimeout(function () { f.querySelector("[name=link]").focus({ preventScroll: true }); }, reduce ? 0 : 450);
    });
  });
})();
