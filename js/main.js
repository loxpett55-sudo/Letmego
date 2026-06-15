/* ============================================================
   Pusheen promo — GSAP motion logic
   - Hero mouse-move parallax (clouds / cat / balloons at different speeds)
   - ScrollTrigger spring reveals for personas & cards
   - Scrubbed gradient color shift on the "Meet" section
   Performance: only transform / opacity are animated.
   ============================================================ */
(function () {
  "use strict";

  var hasGSAP = typeof window.gsap !== "undefined";
  if (!hasGSAP) {
    // GSAP failed to load (e.g. offline CDN). Reveal everything so the
    // page is fully usable without animation.
    document.documentElement.classList.add("no-gsap");
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var isTouch = window.matchMedia("(hover: none), (pointer: coarse)").matches;

  /* ---------------------------------------------------------
     1. Hero mouse-move parallax
        Different magnitudes => layered depth.
     --------------------------------------------------------- */
  function initParallax() {
    if (reduceMotion || isTouch) return;

    var hero = document.querySelector(".hero");
    if (!hero) return;

    // Tunable depth per layer (px of travel at the screen edge).
    var layers = [
      { el: document.querySelector('[data-parallax="clouds"]'), x: 18, y: 12 },
      { el: document.querySelector('[data-parallax="copy"]'), x: 10, y: 8 },
      { el: document.querySelector('[data-parallax="cat"]'), x: 32, y: 22 },
      { el: document.querySelector('[data-parallax="balloons"]'), x: 50, y: 34 }
    ].filter(function (l) { return l.el; });

    // quickTo gives smooth, RAF-throttled interpolation per property.
    var movers = layers.map(function (l) {
      return {
        cfg: l,
        x: gsap.quickTo(l.el, "x", { duration: 0.6, ease: "power3.out" }),
        y: gsap.quickTo(l.el, "y", { duration: 0.6, ease: "power3.out" })
      };
    });

    hero.addEventListener("mousemove", function (e) {
      var r = hero.getBoundingClientRect();
      // normalized -1..1 from center
      var nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      var ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      movers.forEach(function (m) {
        m.x(nx * m.cfg.x);
        m.y(ny * m.cfg.y);
      });
    });

    hero.addEventListener("mouseleave", function () {
      movers.forEach(function (m) { m.x(0); m.y(0); });
    });
  }

  /* ---------------------------------------------------------
     2. Spring/overshoot reveals on scroll
        Slide in from a direction, then settle (back.out).
     --------------------------------------------------------- */
  function initReveals() {
    var items = gsap.utils.toArray("[data-reveal]");

    items.forEach(function (el) {
      var dir = el.getAttribute("data-reveal-from") || "up";
      var from = { autoAlpha: 0 };
      if (dir === "left") from.x = -80;
      else if (dir === "right") from.x = 80;
      else from.y = 80;

      if (reduceMotion) {
        gsap.set(el, { autoAlpha: 1, x: 0, y: 0 });
        return;
      }

      gsap.from(el, {
        ...from,
        duration: 1,
        ease: "back.out(1.7)", // overshoot then settle = springy
        scrollTrigger: {
          trigger: el,
          start: "top 85%",
          toggleActions: "play none none none"
        }
      });
    });
  }

  /* ---------------------------------------------------------
     3. Scrubbed gradient color shift on the "Meet" section
        Tween a proxy and write CSS vars (keeps paint cheap-ish
        and avoids animating layout).
     --------------------------------------------------------- */
  function initGradientScrub() {
    if (reduceMotion) return;
    var meet = document.querySelector(".meet");
    if (!meet) return;

    // start colors (match :root) -> end colors
    var proxy = { a: [255, 230, 240], b: [231, 243, 255] };
    var endA = [225, 245, 230]; // soft mint
    var endB = [255, 244, 214]; // warm cream

    function paint() {
      meet.style.setProperty("--bg-a", "rgb(" + proxy.a.map(Math.round).join(",") + ")");
      meet.style.setProperty("--bg-b", "rgb(" + proxy.b.map(Math.round).join(",") + ")");
    }

    gsap.to(proxy, {
      a: endA,
      b: endB,
      ease: "none",
      onUpdate: paint,
      scrollTrigger: {
        trigger: meet,
        start: "top bottom",
        end: "bottom top",
        scrub: 0.6
      }
    });
  }

  function init() {
    initParallax();
    initReveals();
    initGradientScrub();
    // Recalculate trigger positions once fonts/images settle.
    window.addEventListener("load", function () { ScrollTrigger.refresh(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
