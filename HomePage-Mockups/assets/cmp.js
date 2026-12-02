/* Vergleichsregler für alle Entwürfe: .cmp mit img.before, img.after, optional [data-score].
   Ziehen mit Maus oder Finger (Pointer Capture), Pfeiltasten, einmalige Erklär-Bewegung beim ersten Sehen. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelectorAll(".cmp").forEach(function (el) {
    var score = el.querySelector("[data-score]");
    var pos = 50, dragging = false, introDone = false;
    function set(p) {
      pos = Math.max(0, Math.min(100, p));
      el.style.setProperty("--pos", pos + "%");
      var s = Math.round(86 - (86 - 28) * pos / 100);
      if (score) score.textContent = s;
      el.style.setProperty("--sc", s >= 60 ? "#0E7A55" : s >= 40 ? "#B7791F" : "#B4432E");
      el.setAttribute("aria-valuenow", Math.round(pos));
      el.setAttribute("aria-valuetext", Math.round(100 - pos) + " Prozent nachher, Score " + s);
    }
    function x(e) { var r = el.getBoundingClientRect(); return (e.clientX - r.left) / r.width * 100; }
    el.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || dragging) return;
      dragging = true; introDone = true; el.classList.add("is-drag");
      el.setPointerCapture(e.pointerId); set(x(e));
    });
    el.addEventListener("pointermove", function (e) { if (dragging) set(x(e)); });
    function end() { dragging = false; el.classList.remove("is-drag"); }
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 20 : 5;
      if (e.key === "ArrowLeft") set(pos - step); else if (e.key === "ArrowRight") set(pos + step);
      else if (e.key === "Home") set(0); else if (e.key === "End") set(100); else return;
      e.preventDefault(); introDone = true;
    });
    set(50);
    if (reduce || !("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting || introDone) return;
      io.disconnect();
      var from = 85, to = 50, t0 = null;
      function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
      function tick(ts) {
        if (introDone) return;
        if (t0 === null) t0 = ts;
        var t = Math.min(1, (ts - t0) / 1100);
        set(from + (to - from) * ease(t));
        if (t < 1) requestAnimationFrame(tick); else introDone = true;
      }
      set(from); setTimeout(function () { requestAnimationFrame(tick); }, 350);
    }, { threshold: .5 });
    io.observe(el);
  });
})();
