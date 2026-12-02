/* ImmoBoost - gemeinsame Bewegung für die Mockups (nach emil design-eng und motion-design, Typ "Corporate").
   - [data-reveal]: blendet einmal ein, wenn es in den Bildschirm kommt (opacity + 12px, 420 ms ease-out).
   - [data-stagger]: Kinder mit [data-reveal] bekommen nacheinander 60 ms Versatz (gesamt unter 500 ms).
   - [data-meter]: Balken füllt sich auf den Wert in --to, wenn er sichtbar wird.
   Ohne Skript und bei "Bewegung reduzieren" ist alles sofort fertig sichtbar. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) {
    root.classList.add("mo-static");
    return;
  }
  root.classList.add("mo-live");

  document.querySelectorAll("[data-stagger]").forEach(function (group) {
    var items = group.querySelectorAll("[data-reveal]");
    var steps = [0, 60, 110, 150, 185, 215, 240, 260];
    items.forEach(function (el, i) { el.style.setProperty("--d", (steps[i] != null ? steps[i] : 260) + "ms"); });
  });

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-in");
      io.unobserve(e.target);
    });
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0 });

  document.querySelectorAll("[data-reveal], [data-meter]").forEach(function (el) { io.observe(el); });

  /* Sicherheitsnetz: alles, was oberhalb der Bildschirmunterkante liegt, ist sichtbar, auch nach schnellem
     Scrollen oder einem Sprung über einen Menülink. Nichts bleibt versteckt. */
  var queued = false;
  function sweep() {
    queued = false;
    var limit = innerHeight * 0.96;
    document.querySelectorAll("[data-reveal]:not(.is-in), [data-meter]:not(.is-in)").forEach(function (el) {
      if (el.getBoundingClientRect().top < limit) { el.classList.add("is-in"); io.unobserve(el); }
    });
  }
  /* Zeitgeber statt requestAnimationFrame: läuft auch in Tabs im Hintergrund zuverlässig */
  var last = 0;
  function queue() {
    if (queued) return;
    queued = true;
    var wait = Math.max(0, 60 - (Date.now() - last));
    setTimeout(function () { last = Date.now(); sweep(); }, wait);
  }
  addEventListener("scroll", queue, { passive: true });
  addEventListener("scrollend", sweep);
  addEventListener("resize", queue);
  addEventListener("hashchange", queue);
  setTimeout(sweep, 1200);
})();
