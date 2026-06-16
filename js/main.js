/* ============================================================
   Pusheen promo — GSAP motion logic
   - Scroll progress bar
   - Hero mouse-move parallax (clouds / cat / balloons at different speeds)
   - Cat eyes follow the cursor
   - ScrollTrigger spring reveals for sections, cards & quotes
   - Scrubbed gradient color shift on the "Meet" section
   - Count-up stats on scroll
   - Floating hearts on "Buy Now"
   - Newsletter form: inline validation + success feedback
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
     1. Hero mouse-move parallax + eye tracking
        Different magnitudes => layered depth.
     --------------------------------------------------------- */
  function initParallax() {
    if (reduceMotion || isTouch) return;

    var hero = document.querySelector(".hero");
    if (!hero) return;

    var layers = [
      { el: document.querySelector('[data-parallax="clouds"]'), x: 18, y: 12 },
      { el: document.querySelector('[data-parallax="copy"]'), x: 10, y: 8 },
      { el: document.querySelector('[data-parallax="cat"]'), x: 32, y: 22 },
      { el: document.querySelector('[data-parallax="balloons"]'), x: 50, y: 34 }
    ].filter(function (l) { return l.el; });

    var movers = layers.map(function (l) {
      return {
        cfg: l,
        x: gsap.quickTo(l.el, "x", { duration: 0.6, ease: "power3.out" }),
        y: gsap.quickTo(l.el, "y", { duration: 0.6, ease: "power3.out" })
      };
    });

    // Eyes: move both pupils toward the cursor (small travel).
    var pupils = gsap.utils.toArray(".eye-pupil");
    var pupilX = pupils.map(function (p) { return gsap.quickTo(p, "x", { duration: 0.4, ease: "power3.out" }); });
    var pupilY = pupils.map(function (p) { return gsap.quickTo(p, "y", { duration: 0.4, ease: "power3.out" }); });

    hero.addEventListener("mousemove", function (e) {
      var r = hero.getBoundingClientRect();
      var nx = ((e.clientX - r.left) / r.width - 0.5) * 2;   // -1..1
      var ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      movers.forEach(function (m) { m.x(nx * m.cfg.x); m.y(ny * m.cfg.y); });
      pupilX.forEach(function (fn) { fn(nx * 2.6); });
      pupilY.forEach(function (fn) { fn(ny * 2.2); });
    });

    hero.addEventListener("mouseleave", function () {
      movers.forEach(function (m) { m.x(0); m.y(0); });
      pupilX.forEach(function (fn) { fn(0); });
      pupilY.forEach(function (fn) { fn(0); });
    });
  }

  /* ---------------------------------------------------------
     2. Spring/overshoot reveals on scroll
        Each element starts offset from its own direction, then
        ScrollTrigger.batch groups siblings entering together into
        one staggered, springy reveal (fewer triggers than 1/elem).
     --------------------------------------------------------- */
  function initReveals() {
    var items = gsap.utils.toArray("[data-reveal]");
    if (!items.length) return;

    if (reduceMotion) { gsap.set(items, { autoAlpha: 1, x: 0, y: 0 }); return; }

    // Hidden resting state, offset by the element's reveal direction.
    items.forEach(function (el) {
      var dir = el.getAttribute("data-reveal-from") || "up";
      var vars = { autoAlpha: 0 };
      if (dir === "left") vars.x = -80;
      else if (dir === "right") vars.x = 80;
      else vars.y = 80;
      gsap.set(el, vars);
    });

    ScrollTrigger.batch(items, {
      start: "top 86%",
      onEnter: function (batch) {
        gsap.to(batch, {
          autoAlpha: 1, x: 0, y: 0,
          duration: 0.9,
          ease: "back.out(1.7)",        // overshoot then settle = springy
          stagger: 0.08,                 // siblings cascade in
          overwrite: true
        });
      }
    });
  }

  /* ---------------------------------------------------------
     3. Scrubbed gradient color shift on the "Meet" section
     --------------------------------------------------------- */
  function initGradientScrub() {
    if (reduceMotion) return;
    var meet = document.querySelector(".meet");
    if (!meet) return;

    var proxy = { a: [255, 230, 240], b: [234, 227, 255] };
    var endA = [222, 244, 230], endB = [255, 240, 214];

    function paint() {
      meet.style.setProperty("--bg-a", "rgb(" + proxy.a.map(Math.round).join(",") + ")");
      meet.style.setProperty("--bg-b", "rgb(" + proxy.b.map(Math.round).join(",") + ")");
    }
    gsap.to(proxy, {
      a: endA, b: endB, ease: "none", onUpdate: paint,
      scrollTrigger: { trigger: meet, start: "top bottom", end: "bottom top", scrub: 0.6 }
    });
  }

  /* ---------------------------------------------------------
     4. Count-up stats when the facts section enters
     --------------------------------------------------------- */
  function initCounters() {
    var nums = Array.prototype.slice.call(document.querySelectorAll(".fact__num"));
    nums.forEach(function (el) {
      var target = parseFloat(el.getAttribute("data-count")) || 0;
      var suffix = el.getAttribute("data-suffix") || "";

      // No animation available (reduced motion or GSAP blocked): show final value.
      if (reduceMotion || !hasGSAP) { el.textContent = format(target) + suffix; return; }

      var obj = { v: 0 };
      gsap.to(obj, {
        v: target, duration: 1.6, ease: "power2.out",
        onUpdate: function () { el.textContent = format(obj.v) + suffix; },
        scrollTrigger: { trigger: el, start: "top 88%", once: true }
      });
    });

    function format(n) {
      var r = Math.round(n);
      return r >= 1000 ? r.toLocaleString("en-US") : String(r);
    }
  }

  /* ---------------------------------------------------------
     5. "Buy Now": always confirm (works under reduced motion /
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
     6. Newsletter form: inline validation + success feedback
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
    initReveals();
    initGradientScrub();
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
