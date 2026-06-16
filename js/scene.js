/* ============================================================
   Pusheen scrollytelling scene (ES module)

   Pins #stage and drives everything off one scroll-progress value:
   - 3D placeholder Pusheen (rotation / bob / pulse) rendered via
     Three.js. GLTFLoader points at assets/pusheen.glb so a real,
     licensed model can be dropped in later with zero code changes —
     today that file doesn't exist on purpose (Pusheen is trademarked),
     so the loader's error path keeps the procedural placeholder mesh.
   - The body background color, tweened between per-phase tokens.
   - Every .panel's crossfade in/out around the active phase.

   If WebGL/Three/GSAP/ScrollTrigger aren't available, or the user
   prefers reduced motion, this module bails out before touching the
   DOM and the page stays a normal, statically-visible stacked layout
   (see the baseline rules in css/styles.css).
   ============================================================ */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

(function start() {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) return;
  if (typeof window.gsap === "undefined" || typeof window.ScrollTrigger === "undefined") return;

  var stage = document.getElementById("stage");
  var canvas = document.getElementById("webgl-canvas");
  var preloader = document.getElementById("preloader");
  var panels = Array.prototype.slice.call(document.querySelectorAll(".panel"));
  if (!stage || !canvas || !panels.length) return;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  } catch (err) {
    return; // no WebGL — stay on the accessible baseline layout
  }

  // Engage the pinned experience: panels go absolute/opacity:0 (CSS),
  // the preloader shows, and we start building the scene underneath it.
  document.documentElement.classList.add("fx-active");

  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  gsap.registerPlugin(ScrollTrigger);

  var NUM_PHASES = panels.length;
  var PHASE_COLORS = ["#f4f1fa", "#ffe6f0", "#eafff3", "#fff6e3", "#efe8ff", "#e7f3ff", "#2b2347"]
    .slice(0, NUM_PHASES)
    .map(hexToRgb);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0.4, 6);

  scene.add(new THREE.AmbientLight(0xffffff, 0.95));
  var keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
  keyLight.position.set(3, 4, 5);
  scene.add(keyLight);

  var pusheen = buildPlaceholderPusheen();
  var baseScale = 1;
  scene.add(pusheen);

  var dirty = true;
  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  window.addEventListener("resize", resize);
  resize();

  // Render loop: requestAnimationFrame drives it, but the GPU only
  // does work on frames where a GSAP-driven value actually changed.
  (function tick() {
    if (dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
    requestAnimationFrame(tick);
  })();

  // ---- placeholder model loading (stands in for a real .glb) ----
  var readyFired = false;
  var minReadyAt = Date.now() + 450; // keep the preloader on screen briefly, like a real load
  var loader = new GLTFLoader();
  loader.load(
    "assets/pusheen.glb",
    function (gltf) {
      scene.remove(pusheen);
      pusheen = gltf.scene;
      baseScale = 1.4;
      pusheen.scale.setScalar(baseScale);
      scene.add(pusheen);
      onModelSettled();
    },
    undefined,
    function () { onModelSettled(); } // expected today: no shipped asset, keep the placeholder
  );

  function onModelSettled() {
    if (readyFired) return;
    readyFired = true;
    setTimeout(reveal, Math.max(0, minReadyAt - Date.now()));
  }

  function reveal() {
    preloader.classList.add("is-done");
    bindTimeline();
    ScrollTrigger.refresh();
  }

  function bindTimeline() {
    ScrollTrigger.create({
      trigger: stage,
      start: "top top",
      end: "+=" + (NUM_PHASES - 1) * 100 + "%",
      pin: true,
      scrub: true,
      onUpdate: onScrollUpdate
    });
  }

  function onScrollUpdate(self) {
    dirty = true;
    var phaseFloat = self.progress * (NUM_PHASES - 1);

    // 3D Pusheen: one lazy turn across the whole story, a gentle bob,
    // and a subtle breathing scale — all bound straight to scroll progress.
    pusheen.rotation.y = self.progress * Math.PI * 2;
    pusheen.position.y = Math.sin(phaseFloat * Math.PI) * 0.18 - 0.15;
    pusheen.scale.setScalar(baseScale * (1 + Math.sin(phaseFloat * Math.PI * 2) * 0.04));

    // Each panel fades in/out around its own phase index.
    panels.forEach(function (panel, i) {
      var d = phaseFloat - i;
      var opacity = Math.max(0, 1 - Math.abs(d) / 0.65);
      gsap.set(panel, {
        autoAlpha: opacity,
        y: d * 36,
        pointerEvents: opacity > 0.6 ? "auto" : "none"
      });
    });

    // Background color glides between the two nearest phase tokens.
    var lo = Math.floor(phaseFloat);
    var hi = Math.min(lo + 1, NUM_PHASES - 1);
    var c = lerpRgb(PHASE_COLORS[lo], PHASE_COLORS[hi], phaseFloat - lo);
    document.body.style.backgroundColor = "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";

    window.dispatchEvent(new CustomEvent("pusheen:phase", { detail: { phaseFloat: phaseFloat } }));
  }

  // Nav / footer links jump straight to a phase within the pinned range.
  document.querySelectorAll("[data-phase-link]").forEach(function (link) {
    link.addEventListener("click", function (e) {
      var trigger = ScrollTrigger.getAll().filter(function (t) { return t.trigger === stage; })[0];
      if (!trigger) return; // not pinned yet — fall back to the normal anchor jump
      e.preventDefault();
      var phase = parseFloat(link.getAttribute("data-phase-link"));
      var target = trigger.start + (trigger.end - trigger.start) * (phase / (NUM_PHASES - 1));
      window.scrollTo({ top: target, behavior: "smooth" });
    });
  });

  function buildPlaceholderPusheen() {
    var group = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0xc7ced6, roughness: 0.65 });
    var blushMat = new THREE.MeshStandardMaterial({ color: 0xffc2cf, roughness: 0.8 });
    var eyeMat = new THREE.MeshStandardMaterial({ color: 0x332f3a, roughness: 0.4 });

    var body = new THREE.Mesh(new THREE.SphereGeometry(1.3, 32, 32), bodyMat);
    body.scale.set(1, 0.78, 0.92);
    group.add(body);

    [[-0.55, 1.0, 0], [0.55, 1.0, 0]].forEach(function (p) {
      var ear = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 16), bodyMat);
      ear.position.set(p[0], p[1], p[2]);
      ear.rotation.z = p[0] < 0 ? 0.35 : -0.35;
      group.add(ear);
    });

    [[-0.42, 0.18, 1.05], [0.42, 0.18, 1.05]].forEach(function (p) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), eyeMat);
      eye.position.set(p[0], p[1], p[2]);
      group.add(eye);
    });

    [[-0.62, -0.05, 0.95], [0.62, -0.05, 0.95]].forEach(function (p) {
      var blush = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), blushMat);
      blush.scale.set(1, 0.6, 0.4);
      blush.position.set(p[0], p[1], p[2]);
      group.add(blush);
    });

    var tail = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.12, 12, 24, Math.PI * 1.3), bodyMat);
    tail.position.set(1.1, -0.2, -0.4);
    tail.rotation.set(0.4, 0.6, 0.3);
    group.add(tail);

    return group;
  }

  function hexToRgb(hex) {
    var n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function lerpRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }
})();
