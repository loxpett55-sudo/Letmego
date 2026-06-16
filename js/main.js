/* ============================================================
   Pusheen promo — GSAP motion logic
   - Scroll progress bar
   - Hero mouse-move parallax (clouds / balloons at different speeds)
   - Count-up stats once the facts panel comes into view
   - Floating hearts on "Buy Now"
   - Newsletter form: inline validation + success feedback
   The pinned 3D scrollytelling experience itself (panel crossfade,
   background color, the Three.js Pusheen) lives in js/scene.js and
   only switches on once it confirms GSAP + WebGL + motion are all
   available — this file works identically with or without it.
   Performance: only transform / opacity are animated.
   ============================================================ */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var isTouch = window.matchMedia("(hover: none), (pointer: coarse)").matches;

  var hasGSAP = typeof window.gsap !== "undefined";
  if (!hasGSAP) {
    // GSAP failed to load (e.g. offline CDN). Reveal everything so the
    // page is fully usable without animation.
    document.documentElement.classList.add("no-gsap");
    // Non-GSAP features still work:
    initCounters();   // shows final stat values (no count-up)
    initForm();
    initHearts();
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  /* ---------------------------------------------------------
     0. Scroll progress bar
     --------------------------------------------------------- */
  function initProgress() {
    if (reduceMotion) return;
    gsap.to(".progress__bar", {
      scaleX: 1, ease: "none",
      scrollTrigger: { start: 0, end: "max", scrub: 0.3 }
    });
  }

  /* ---------------------------------------------------------
     1. Hero mouse-move parallax (clouds / balloons)
     --------------------------------------------------------- */
  function initParallax() {
    if (reduceMotion || isTouch) return;

    var hero = document.querySelector(".panel--hero");
    if (!hero) return;

    var layers = [
      { el: document.querySelector('[data-parallax="clouds"]'), x: 18, y: 12 },
      { el: document.querySelector('[data-parallax="balloons"]'), x: 30, y: 20 }
    ].filter(function (l) { return l.el; });

    var movers = layers.map(function (l) {
      return {
        cfg: l,
        x: gsap.quickTo(l.el, "x", { duration: 0.6, ease: "power3.out" }),
        y: gsap.quickTo(l.el, "y", { duration: 0.6, ease: "power3.out" })
      };
    });

    hero.addEventListener("mousemove", function (e) {
      var r = hero.getBoundingClientRect();
      var nx = ((e.clientX - r.left) / r.width - 0.5) * 2;   // -1..1
      var ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      movers.forEach(function (m) { m.x(nx * m.cfg.x); m.y(ny * m.cfg.y); });
    });

    hero.addEventListener("mouseleave", function () {
      movers.forEach(function (m) { m.x(0); m.y(0); });
    });
  }

  /* ---------------------------------------------------------
     2. Count-up stats once the facts panel is on screen
        Works the same whether the pinned 3D stage is active
        (panels share the viewport, so this fires once at start)
        or the baseline stacked layout is in play (fires on
        natural scroll-into-view).
     --------------------------------------------------------- */
  function initCounters() {
    var nums = Array.prototype.slice.call(document.querySelectorAll(".fact__num"));
    if (!nums.length) return;

    if (reduceMotion || !hasGSAP || typeof IntersectionObserver === "undefined") {
      nums.forEach(function (el) {
        el.textContent = format(parseFloat(el.getAttribute("data-count")) || 0) + (el.getAttribute("data-suffix") || "");
      });
      return;
    }

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        observer.unobserve(el);
        var target = parseFloat(el.getAttribute("data-count")) || 0;
        var suffix = el.getAttribute("data-suffix") || "";
        var obj = { v: 0 };
        gsap.to(obj, {
          v: target, duration: 1.6, ease: "power2.out",
          onUpdate: function () { el.textContent = format(obj.v) + suffix; }
        });
      });
    }, { threshold: 0.4 });

    nums.forEach(function (el) { observer.observe(el); });

    function format(n) {
      var r = Math.round(n);
      return r >= 1000 ? r.toLocaleString("en-US") : String(r);
    }
  }

  /* ---------------------------------------------------------
     3. "Buy Now": always confirm (works under reduced motion /
        no GSAP); add floating hearts only when motion is allowed.
     --------------------------------------------------------- */
  function initHearts() {
    var buttons = document.querySelectorAll(".btn--buy");
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        confirmBuy(btn);                 // visible feedback for everyone
        if (reduceMotion) return;
        var r = btn.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        for (var i = 0; i < 6; i++) spawnHeart(cx, cy);
      });
    });
  }

  // Brief, motion-free confirmation: label + color flip, then restore.
  function confirmBuy(btn) {
    if (btn.dataset.busy) return;
    btn.dataset.busy = "1";
    var label = btn.textContent;
    btn.textContent = "Added ♥";
    btn.classList.add("is-added");
    setTimeout(function () {
      btn.textContent = label;
      btn.classList.remove("is-added");
      delete btn.dataset.busy;
    }, 1200);
  }

  function spawnHeart(cx, cy) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "26"); svg.setAttribute("height", "26");
    svg.setAttribute("class", "heart-fx");
    var use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#heart");
    svg.appendChild(use);
    svg.style.left = (cx - 13) + "px";
    svg.style.top = (cy - 13) + "px";
    document.body.appendChild(svg);

    var dx = (Math.random() - 0.5) * 120;
    var dy = -90 - Math.random() * 80;
    var rot = (Math.random() - 0.5) * 80;

    if (hasGSAP) {
      gsap.fromTo(svg,
        { opacity: 1, scale: 0.4, x: 0, y: 0, rotation: 0 },
        { opacity: 0, scale: 1.1, x: dx, y: dy, rotation: rot, duration: 1.1 + Math.random() * 0.4,
          ease: "power2.out", onComplete: function () { svg.remove(); } });
    } else {
      // CSS transition fallback
      svg.style.transition = "transform 1.2s ease-out, opacity 1.2s ease-out";
      requestAnimationFrame(function () {
        svg.style.transform = "translate(" + dx + "px," + dy + "px) rotate(" + rot + "deg) scale(1.1)";
        svg.style.opacity = "0";
      });
      setTimeout(function () { svg.remove(); }, 1300);
    }
  }

  /* ---------------------------------------------------------
     4. Newsletter form: inline validation + success feedback
        (validate on submit; message via aria-live region)
     --------------------------------------------------------- */
  function initForm() {
    var form = document.querySelector(".join__form");
    if (!form) return;
    var input = form.querySelector("#email");
    var msg = form.querySelector("#emailHelp");
    var re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var val = input.value.trim();
      if (!re.test(val)) {
        input.setAttribute("aria-invalid", "true");
        msg.setAttribute("data-state", "error");
        msg.textContent = "Hmm, that email looks a little floofy. Try again?";
        input.focus();
        return;
      }
      input.removeAttribute("aria-invalid");
      msg.setAttribute("data-state", "ok");
      msg.textContent = "You're in! Welcome to the cuddle club 🐾";
      form.reset();
    });

    // Clear the error as soon as the user fixes it.
    input.addEventListener("input", function () {
      if (input.getAttribute("aria-invalid") === "true" && re.test(input.value.trim())) {
        input.removeAttribute("aria-invalid");
        msg.removeAttribute("data-state");
        msg.textContent = "";
      }
    });
  }

  function init() {
    initProgress();
    initParallax();
    initCounters();
    initHearts();
    initForm();
    window.addEventListener("load", function () { ScrollTrigger.refresh(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
