/* ==========================================================================
   MindDecode — Pure GPU-Composited Fingerprint Rings & GSAP ScrollTrigger
   Zero JS animation loop · Zero SVG textPath reflow · Locked 60–120fps
   ========================================================================== */

(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const WORDS = [
    "curious",
    "logical",
    "musical",
    "spatial",
    "linguistic",
    "naturalist",
    "bodily",
    "artistic",
    "social",
    "enterprising",
    "investigative",
  ];

  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const isSmallScreen = window.matchMedia("(max-width: 640px)").matches;
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ------------------------------------------------------------------------
     1. Build Concentric Circular Fingerprint Rings (Pure CSS GPU Rotate)
        - Each ring is rendered ONCE on load.
        - Rotation runs purely on the GPU compositor via CSS @keyframes.
        - Zero requestAnimationFrame loop, zero CPU blur filters.
     ------------------------------------------------------------------------ */
  function initFingerprint() {
    const stage = document.getElementById("fingerprint-stage");
    if (!stage) return;

    const ridgeCount = isSmallScreen ? 11 : 15;
    const baseRadius = isSmallScreen ? 56 : 56;
    const step = isSmallScreen ? 40 : 34;
    const accentIndices = isSmallScreen
      ? new Set([2, 6, 9])
      : new Set([2, 5, 9, 13]);

    // Constant brisk linear drift speed (px/sec) across all ring sizes
    const pxPerSec = isSmallScreen ? 20 : 26;
    const rings = [];

    const frag = document.createDocumentFragment();

    for (let i = 0; i < ridgeCount; i++) {
      const r = baseRadius + i * step;
      const circumference = 2 * Math.PI * r;
      const diameter = (r + 24) * 2;
      const sizePct = (diameter / 1000) * 100;
      const duration = circumference / pxPerSec;

      const wrapper = document.createElement("div");
      wrapper.className = "fp-ring";
      if (i % 2 === 1) wrapper.classList.add("is-ccw");
      if (accentIndices.has(i)) wrapper.classList.add("is-accent");
      wrapper.style.width = `${sizePct.toFixed(3)}%`;
      wrapper.style.height = `${((diameter / (isSmallScreen ? 610 : 540)) * 100).toFixed(3)}%`;
      wrapper.style.setProperty("--fp-dur", `${duration.toFixed(2)}s`);
      // Start each ring at a varied angle so words don't align vertically
      wrapper.style.animationDelay = `${(-(i * 3.7)).toFixed(2)}s`;

      const svg = document.createElementNS(SVG_NS, "svg");
      const half = diameter / 2;
      svg.setAttribute("viewBox", `0 0 ${diameter} ${diameter}`);
      svg.setAttribute("aria-hidden", "true");

      const defs = document.createElementNS(SVG_NS, "defs");
      const pathId = `fp-circle-${i}`;
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("id", pathId);
      // Full closed circle path starting at top
      path.setAttribute(
        "d",
        `M ${half} ${half - r} A ${r} ${r} 0 1 1 ${(half - 0.01).toFixed(2)} ${half - r} Z`
      );
      defs.appendChild(path);
      svg.appendChild(defs);

      const guide = document.createElementNS(SVG_NS, "circle");
      guide.setAttribute("cx", String(half));
      guide.setAttribute("cy", String(half));
      guide.setAttribute("r", String(r));
      guide.setAttribute("class", "fp-ring-guide");
      svg.appendChild(guide);

      // Repeat words to fill the entire circumference evenly with clean seam
      const avgCharW = 8.4;
      const targetChars = Math.max(20, Math.floor(circumference / avgCharW));
      const picked = [];
      let totalLen = 0;
      let wi = i % WORDS.length;
      while (totalLen < targetChars) {
        const chunk = `${WORDS[wi % WORDS.length]} · `;
        if (picked.length > 0 && totalLen + chunk.length > targetChars + 6) {
          break;
        }
        picked.push(WORDS[wi % WORDS.length]);
        totalLen += chunk.length;
        wi++;
      }
      const stream = `${picked.join(" · ")} ·`;

      const text = document.createElementNS(SVG_NS, "text");
      text.setAttribute("class", "fp-ring-text");
      const textPath = document.createElementNS(SVG_NS, "textPath");
      textPath.setAttribute("href", `#${pathId}`);
      textPath.setAttributeNS(
        "http://www.w3.org/1999/xlink",
        "xlink:href",
        `#${pathId}`
      );
      textPath.setAttribute("textLength", circumference.toFixed(1));
      textPath.setAttribute("lengthAdjust", "spacing");
      textPath.textContent = stream;
      text.appendChild(textPath);
      svg.appendChild(text);

      wrapper.appendChild(svg);
      frag.appendChild(wrapper);

      rings.push({ el: wrapper, r });
    }

    stage.appendChild(frag);

    // Lightweight O(1) hover highlight based on radial distance from center
    if (canHover && !prefersReducedMotion && rings.length) {
      let activeIdx = -1;

      function setActive(idx) {
        if (idx === activeIdx) return;
        if (activeIdx >= 0) {
          rings[activeIdx].el.classList.remove("is-glow");
          if (activeIdx > 0) rings[activeIdx - 1].el.classList.remove("is-glow");
        }
        activeIdx = idx;
        if (activeIdx >= 0) {
          rings[activeIdx].el.classList.add("is-glow");
          if (activeIdx > 0) rings[activeIdx - 1].el.classList.add("is-glow");
        }
      }

      stage.addEventListener(
        "pointermove",
        (e) => {
          const rect = stage.getBoundingClientRect();
          const cxPx = rect.left + rect.width * 0.5;
          const cyPx = rect.top + rect.height * 1.037;
          const distUnit =
            (Math.hypot(e.clientX - cxPx, e.clientY - cyPx) / rect.width) * 1000;
          const idx = Math.round((distUnit - baseRadius) / step);
          if (idx >= 0 && idx < rings.length) {
            setActive(idx);
          } else {
            setActive(-1);
          }
        },
        { passive: true }
      );

      stage.addEventListener(
        "pointerleave",
        () => {
          setActive(-1);
        },
        { passive: true }
      );
    }
  }

  /* ------------------------------------------------------------------------
     1b. Single-Line Brain ↔ Fingerprint Morph (HiDPI, Zero-GC, 60fps)
     ------------------------------------------------------------------------ */
  function initBrainPrintMorph() {
    const canvas = document.getElementById("brain-print-canvas");
    const frame = document.getElementById("arch-morph");
    if (!canvas || !frame) return;

    const g = canvas.getContext("2d");
    if (!g) return;

    const labelEl = document.getElementById("morph-label");
    const dotEl = document.getElementById("morph-dot");
    const barFill = document.getElementById("morph-bar-fill");

    const W = 600;
    const H = 750;
    const N = isSmallScreen ? 950 : 1600;
    g.scale(2, 2);

    // Brain as one continuous line: scalloped outline, folds winding inward, then stem
    const K = [
      [300, 465], [230, 468], [185, 432], [130, 425], [88, 382], [78, 318],
      [98, 254], [142, 206], [204, 172], [280, 154], [358, 160], [432, 184],
      [492, 232], [524, 294], [522, 356], [494, 398], [448, 412], [492, 422],
      [486, 458], [446, 486], [392, 490], [350, 466], [382, 450], [440, 450],
      [470, 434], [420, 428], [360, 426], [300, 436], [232, 420], [176, 386],
      [238, 384], [306, 362], [364, 324], [418, 318], [452, 354], [484, 330],
      [462, 286], [416, 290], [390, 254], [438, 238], [402, 204], [350, 206],
      [334, 244], [368, 282], [334, 312], [292, 286], [304, 238], [284, 194],
      [234, 200], [214, 240], [260, 268], [252, 314], [206, 332], [180, 292],
      [198, 250], [152, 246], [124, 292], [160, 324], [110, 346], [128, 392],
      [180, 406], [262, 404], [322, 404], [340, 452], [348, 520], [364, 586],
      [332, 594], [314, 530], [290, 478],
    ];

    function spline(P) {
      const o = [];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i - 1] || P[i];
        const b = P[i];
        const d = P[i + 1];
        const e = P[i + 2] || d;
        for (let s = 0; s < 20; s++) {
          const t = s / 20;
          const t2 = t * t;
          const t3 = t2 * t;
          o.push([
            0.5 * (2 * b[0] + (d[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * d[0] - e[0]) * t2 + (3 * b[0] - a[0] - 3 * d[0] + e[0]) * t3),
            0.5 * (2 * b[1] + (d[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * d[1] - e[1]) * t2 + (3 * b[1] - a[1] - 3 * d[1] + e[1]) * t3),
          ]);
        }
      }
      return o;
    }

    function even(p) {
      const L = new Float32Array(p.length);
      for (let i = 1; i < p.length; i++) {
        L[i] = L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      }
      const total = L[p.length - 1];
      const outX = new Float32Array(N);
      const outY = new Float32Array(N);
      let j = 1;
      for (let i = 0; i < N; i++) {
        const s = (i / (N - 1)) * total;
        while (L[j] < s && j < p.length - 1) j++;
        const f = (s - L[j - 1]) / (L[j] - L[j - 1] || 1);
        outX[i] = p[j - 1][0] + (p[j][0] - p[j - 1][0]) * f;
        outY[i] = p[j - 1][1] + (p[j][1] - p[j - 1][1]) * f;
      }
      return { x: outX, y: outY };
    }

    const raw = spline(K);
    const END = 380;
    const bumpy = raw.map((p, i) => {
      if (i >= END) return p;
      const a = raw[Math.max(0, i - 1)];
      const b = raw[Math.min(raw.length - 1, i + 1)];
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1;
      const d = 13 * Math.sqrt(Math.abs(Math.sin((Math.PI * i) / 24))) - 5;
      return [p[0] + (ty / l) * d, p[1] - (tx / l) * d];
    });

    const body = new Path2D();
    for (let i = 0; i < END; i++) {
      if (i === 0) body.moveTo(bumpy[i][0], bumpy[i][1]);
      else body.lineTo(bumpy[i][0], bumpy[i][1]);
    }
    body.lineTo(440, 424);
    body.lineTo(370, 440);
    body.lineTo(300, 450);

    const little = new Path2D();
    little.ellipse(420, 448, 76, 40, -0.12, 0, Math.PI * 2);

    const brain = even(bumpy);

    const S = [];
    for (let k = 0; k < 13; k++) {
      const r = 196 - k * 15.2;
      const a = [];
      const yb = 440 + 140 * Math.sqrt(Math.max(0, 1 - (r / 215) ** 2)) + (k % 3) * 9;
      for (let i = 0; i <= 200; i++) {
        const u = i / 200;
        let x;
        let y;
        if (u < 0.2) {
          x = -r;
          y = yb + ((365 - yb) * u) / 0.2;
        } else if (u > 0.8) {
          x = r;
          y = 365 + ((yb - 365) * (u - 0.8)) / 0.2;
        } else {
          const q = Math.PI * (1 + (u - 0.2) / 0.6);
          x = r * Math.cos(q);
          y = 365 + r * 1.18 * Math.sin(q);
        }
        a.push([300 + x + 24 * Math.sin((y - 170) / 105) * (1 - r / 300), y]);
      }
      if (k % 2) a.reverse();
      for (let i = 0; i < a.length; i++) S.push(a[i]);
    }
    const print = even(S);

    // Pre-allocated typed buffers for zero GC per frame
    const px = new Float32Array(N);
    const py = new Float32Array(N);

    // Cached stroke gradient matching website theme (#FF5A1F -> #FFB38A -> #FFFFFF)
    const strokeGrad = g.createLinearGradient(120, 150, 480, 580);
    strokeGrad.addColorStop(0, "#ff5a1f");
    strokeGrad.addColorStop(0.5, "#ffb38a");
    strokeGrad.addColorStop(1, "#ffffff");

    const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
    const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

    let rafId = null;
    let inView = true;
    let phaseBoost = 0;
    let lastState = "";

    // Tap / click jumps smoothly between Brain and Fingerprint
    if (!prefersReducedMotion) {
      frame.addEventListener("click", () => {
        phaseBoost += 5500;
      });
    }

    function updateHUD(m, progress) {
      if (barFill) barFill.style.transform = `scaleX(${progress.toFixed(3)})`;
      const state = m < 0.1 ? "brain" : m > 0.9 ? "print" : "morph";
      if (state === lastState) return;
      lastState = state;
      if (labelEl) {
        labelEl.textContent =
          state === "brain" ? "Brain" : state === "print" ? "Fingerprint" : "One Line";
      }
      if (dotEl) {
        dotEl.classList.toggle("is-orange", state === "morph");
        dotEl.classList.toggle("is-lime", state === "print");
      }
    }

    function draw(ms) {
      const now = ms + phaseBoost;
      const t = prefersReducedMotion ? 8 : (now / 1000) % 12;
      const drawP = prefersReducedMotion ? 1 : clamp(ms / 2400);
      const m =
        t < 4
          ? 0
          : t < 6.5
          ? (t - 4) / 2.5
          : t < 9.5
          ? 1
          : 1 - (t - 9.5) / 2.5;

      updateHUD(m, t / 12);

      g.clearRect(0, 0, W, H);

      // Soft orange brain & cerebellum fill that fades out as it becomes a fingerprint
      const fillAlpha = drawP * clamp(1 - m * 2.5);
      if (fillAlpha > 0.005) {
        g.save();
        g.globalAlpha = fillAlpha;
        g.fillStyle = "rgba(255, 90, 31, 0.22)";
        g.fill(body);
        g.fillStyle = "rgba(255, 150, 90, 0.28)";
        g.fill(little);
        g.clip(little);
        g.strokeStyle = "rgba(255, 200, 165, 0.75)";
        g.lineWidth = 2.5;
        for (let y = 405; y < 500; y += 13) {
          g.beginPath();
          g.moveTo(335, y + 14);
          g.quadraticCurveTo(420, y - 14, 505, y + 4);
          g.stroke();
        }
        g.restore();
      }

      const wavePhase = now / 300;
      const n = Math.max(2, (drawP * N) | 0);
      for (let i = 0; i < n; i++) {
        const s = i / N;
        const u = ease(clamp(m * 1.6 - s * 0.6));
        const w = Math.sin(Math.PI * u) * 38 * Math.sin(s * 22 + wavePhase);
        px[i] = brain.x[i] + (print.x[i] - brain.x[i]) * u + w;
        py[i] = brain.y[i] + (print.y[i] - brain.y[i]) * u + w * 0.4;
      }

      // Main continuous line
      g.lineCap = "round";
      g.lineJoin = "round";
      g.strokeStyle = strokeGrad;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(px[0], py[0]);
      for (let i = 1; i < n; i++) {
        g.lineTo(px[i], py[i]);
      }
      g.stroke();

      // Single bright lime signal (#B9F35A) travelling along the line
      const head = (((now / 2600) % 1) * n) | 0;
      const tailLen = isSmallScreen ? 46 : 70;
      const tail = Math.max(0, head - tailLen);
      if (head > tail + 1) {
        g.save();
        g.shadowColor = "#b9f35a";
        g.shadowBlur = isSmallScreen ? 16 : 28;
        g.strokeStyle = "#b9f35a";
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(px[tail], py[tail]);
        for (let i = tail + 1; i < head; i++) {
          g.lineTo(px[i], py[i]);
        }
        g.stroke();
        g.restore();
      }

      // Editorial caption inside canvas
      g.fillStyle = "#ffffff";
      g.font = '800 24px "Outfit", system-ui, sans-serif';
      g.textAlign = "center";
      g.fillText("One line. Yours.", 300, 672);

      if (!prefersReducedMotion && inView && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    }

    function start() {
      if (prefersReducedMotion) {
        draw(0);
        return;
      }
      if (!rafId && inView && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          inView = entries[0].isIntersecting;
          if (inView) start();
          else stop();
        },
        { threshold: 0.05 }
      );
      io.observe(frame);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
      else start();
    });

    draw(0);
  }

  /* ------------------------------------------------------------------------
     2. Interactive Report Colour Bands (Expand on Hover or Tap/Click)
     ------------------------------------------------------------------------ */
  function initReportBands() {
    const bands = Array.from(document.querySelectorAll(".report-band"));
    if (!bands.length) return;

    function setExpanded(band, expanded) {
      band.classList.toggle("is-expanded", expanded);
      band.setAttribute("aria-expanded", expanded ? "true" : "false");
    }

    bands.forEach((band) => {
      band.addEventListener("click", () => {
        const next = !band.classList.contains("is-expanded");
        band.dataset.pinned = next ? "true" : "false";
        setExpanded(band, next);
      });

      band.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const next = !band.classList.contains("is-expanded");
          band.dataset.pinned = next ? "true" : "false";
          setExpanded(band, next);
        }
      });

      if (canHover) {
        band.addEventListener("mouseenter", () => {
          setExpanded(band, true);
        });
        band.addEventListener("mouseleave", () => {
          if (band.dataset.pinned !== "true") {
            setExpanded(band, false);
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     3. Sticky Header, Mobile Menu & Active Nav Links
     ------------------------------------------------------------------------ */
  function initNavigation() {
    const header = document.querySelector(".site-header");
    const toggle = document.getElementById("nav-toggle");
    const menu = document.getElementById("mobile-menu");
    const desktopLinks = Array.from(document.querySelectorAll(".nav-links a"));

    if (header) {
      const onScroll = () => {
        header.classList.toggle("is-scrolled", window.scrollY > 12);
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }

    if (toggle && menu) {
      const closeMenu = () => {
        toggle.setAttribute("aria-expanded", "false");
        menu.hidden = true;
      };

      toggle.addEventListener("click", () => {
        const isOpen = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!isOpen));
        menu.hidden = isOpen;
      });

      menu.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", closeMenu);
      });

      window.addEventListener("resize", () => {
        if (window.innerWidth > 960) closeMenu();
      });
    }

    // Smooth anchor scrolling for in-page links
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener("click", (e) => {
        const href = anchor.getAttribute("href");
        if (!href || href === "#") return;
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
      });
    });

    if (desktopLinks.length && "IntersectionObserver" in window) {
      const linkById = new Map();
      desktopLinks.forEach((link) => {
        const id = link.getAttribute("href").slice(1);
        if (id) linkById.set(id, link);
      });

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const activeLink = linkById.get(entry.target.id);
            if (!activeLink) return;
            desktopLinks.forEach((l) => l.classList.remove("is-current"));
            activeLink.classList.add("is-current");
          });
        },
        { rootMargin: "-35% 0px -55% 0px", threshold: 0 }
      );

      linkById.forEach((_, id) => {
        const section = document.getElementById(id);
        if (section) observer.observe(section);
      });
    }
  }

  /* ------------------------------------------------------------------------
     4. Testimonials Carousel (One-by-one animated reviews)
     ------------------------------------------------------------------------ */
  function initTestimonials() {
    const panel = document.querySelector(".testimonials-panel");
    const stage = document.getElementById("testimonials-stage");
    const slides = Array.from(document.querySelectorAll(".t-slide"));
    const dots = Array.from(document.querySelectorAll(".t-dot"));
    const prevBtn = document.getElementById("testimonial-prev");
    const nextBtn = document.getElementById("testimonial-next");
    const counter = document.getElementById("testimonial-counter");
    if (!panel || !slides.length) return;

    const total = slides.length;
    const AUTO_MS = 6000;
    let current = 0;
    let timer = null;
    let isPaused = false;
    let inView = true;

    function pad(n) {
      return n < 10 ? `0${n}` : String(n);
    }

    function restartProgressDot(idx) {
      dots.forEach((dot, i) => {
        const active = i === idx;
        dot.classList.remove("is-active");
        dot.setAttribute("aria-selected", active ? "true" : "false");
        if (active) {
          // Force reflow once on click/transition to restart the 6s bar cleanly
          void dot.offsetWidth;
          dot.classList.add("is-active");
        }
      });
    }

    function goTo(nextIdx, direction) {
      const target = (nextIdx + total) % total;
      if (target === current) return;

      const prevSlide = slides[current];
      const nextSlide = slides[target];
      const dir = direction || (nextIdx > current ? 1 : -1);

      prevSlide.classList.remove("is-active", "is-exit-left", "is-exit-right");
      prevSlide.classList.add(dir > 0 ? "is-exit-left" : "is-exit-right");
      prevSlide.setAttribute("aria-hidden", "true");

      // Position incoming slide on the opposite edge before activating
      nextSlide.classList.remove("is-active", "is-exit-left", "is-exit-right");
      nextSlide.classList.add(dir > 0 ? "is-exit-right" : "is-exit-left");
      void nextSlide.offsetWidth;
      nextSlide.classList.remove("is-exit-left", "is-exit-right");
      nextSlide.classList.add("is-active");
      nextSlide.setAttribute("aria-hidden", "false");

      current = target;
      if (counter) counter.textContent = `${pad(current + 1)} / ${pad(total)}`;
      restartProgressDot(current);
      scheduleNext();
    }

    function stopTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function scheduleNext() {
      stopTimer();
      if (prefersReducedMotion || isPaused || !inView || document.hidden) return;
      timer = setTimeout(() => {
        goTo(current + 1, 1);
      }, AUTO_MS);
    }

    function setPaused(paused) {
      isPaused = paused;
      panel.classList.toggle("is-paused", paused);
      if (paused) stopTimer();
      else scheduleNext();
    }

    if (prevBtn) prevBtn.addEventListener("click", () => goTo(current - 1, -1));
    if (nextBtn) nextBtn.addEventListener("click", () => goTo(current + 1, 1));

    dots.forEach((dot, idx) => {
      dot.addEventListener("click", () => goTo(idx, idx > current ? 1 : -1));
    });

    if (canHover) {
      panel.addEventListener("mouseenter", () => setPaused(true));
      panel.addEventListener("mouseleave", () => setPaused(false));
    }

    panel.addEventListener("focusin", () => setPaused(true));
    panel.addEventListener("focusout", (e) => {
      if (!panel.contains(e.relatedTarget)) setPaused(false);
    });

    panel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") goTo(current + 1, 1);
      else if (e.key === "ArrowLeft") goTo(current - 1, -1);
    });

    // Touch swipe support on phones
    if (stage) {
      let touchStartX = 0;
      stage.addEventListener(
        "touchstart",
        (e) => {
          touchStartX = e.changedTouches[0].clientX;
        },
        { passive: true }
      );
      stage.addEventListener(
        "touchend",
        (e) => {
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(dx) > 48) {
            goTo(current + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
          }
        },
        { passive: true }
      );
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopTimer();
      else scheduleNext();
    });

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          inView = entries[0].isIntersecting;
          panel.classList.toggle("is-paused", !inView || isPaused);
          if (inView) scheduleNext();
          else stopTimer();
        },
        { threshold: 0.2 }
      );
      io.observe(panel);
    } else {
      scheduleNext();
    }
  }

  /* ------------------------------------------------------------------------
     5. Booking Modal
     ------------------------------------------------------------------------ */
  function initModal() {
    const modal = document.getElementById("booking-modal");
    const openBtn = document.getElementById("open-booking-btn");
    const closeBtn = document.getElementById("close-booking-btn");
    const form = document.getElementById("booking-form");
    const status = document.getElementById("form-status");
    const nameInput = document.getElementById("parent-name");
    if (!modal || !openBtn || !closeBtn || !form || !status) return;

    let lastFocused = null;

    function openModal() {
      lastFocused = document.activeElement;
      modal.hidden = false;
      modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
      status.textContent = "";
      setTimeout(() => {
        if (nameInput) nameInput.focus();
      }, 40);
    }

    function closeModal() {
      modal.hidden = true;
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
    }

    openBtn.addEventListener("click", openModal);
    closeBtn.addEventListener("click", closeModal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) closeModal();
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      const contact = form.contact.value.trim();
      if (!name || !contact) {
        status.textContent = "Please enter your name and an email or phone number.";
        return;
      }
      status.textContent =
        "Thank you — your request has been noted in this preview.";
      form.reset();
    });
  }

  /* ------------------------------------------------------------------------
     5. GSAP + ScrollTrigger Choreography
     ------------------------------------------------------------------------ */
  function initAnimations() {
    if (prefersReducedMotion || typeof window.gsap === "undefined") {
      document.querySelectorAll(".step-item").forEach((el) => {
        el.classList.add("is-active");
      });
      return;
    }

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    gsap.config({ force3D: true });
    if (ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.config({ ignoreMobileResize: true });
    }

    // Hero headline rises cleanly without hiding LCP text (opacity stays 1)
    gsap.from(".hero-title .line-inner", {
      yPercent: 28,
      duration: 0.65,
      ease: "power3.out",
      stagger: 0.08,
      clearProps: "transform",
    });

    gsap.from([".hero-sub", ".btn-hero"], {
      y: 14,
      duration: 0.6,
      ease: "power3.out",
      stagger: 0.06,
      delay: 0.12,
      clearProps: "transform",
    });

    if (!ScrollTrigger) return;

    // Section headline lines rise into view once
    document.querySelectorAll(".reveal-heading").forEach((heading) => {
      const lines = heading.querySelectorAll(".line-inner");
      if (!lines.length) return;
      gsap.from(lines, {
        yPercent: 112,
        opacity: 0,
        duration: 0.8,
        ease: "power4.out",
        stagger: 0.08,
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: heading,
          start: "top 86%",
          once: true,
        },
      });
    });

    // Three steps highlight in turn as you scroll, with connecting line filling
    const stepsList = document.getElementById("steps-list");
    const stepsFill = document.getElementById("steps-track-fill");
    const stepItems = Array.from(document.querySelectorAll(".step-item"));

    if (stepsList && stepsFill && stepItems.length) {
      ScrollTrigger.create({
        trigger: stepsList,
        start: "top 72%",
        end: "bottom 58%",
        scrub: true,
        fastScrollEnd: true,
        onUpdate: (self) => {
          const p = self.progress;
          gsap.set(stepsFill, { scaleY: Math.max(0.06, p) });
          const activeIndex = Math.min(
            stepItems.length - 1,
            Math.floor(p * stepItems.length)
          );
          stepItems.forEach((item, idx) => {
            item.classList.toggle("is-active", idx <= activeIndex);
          });
        },
      });
    }

    // Gentle scroll parallax on artwork (lighter on phones)
    const parallaxOffset = isSmallScreen ? 14 : 30;

    const wombImg = document.querySelector('[data-parallax="womb"]');
    if (wombImg) {
      gsap.fromTo(
        wombImg,
        { y: -parallaxOffset },
        {
          y: parallaxOffset,
          ease: "none",
          scrollTrigger: {
            trigger: wombImg.parentElement,
            start: "top bottom",
            end: "bottom top",
            scrub: true,
          },
        }
      );
    }

    const connectionImg = document.querySelector('[data-parallax="connection"]');
    if (connectionImg) {
      gsap.fromTo(
        connectionImg,
        { y: -parallaxOffset * 0.7 },
        {
          y: parallaxOffset * 0.7,
          ease: "none",
          scrollTrigger: {
            trigger: connectionImg.parentElement,
            start: "top bottom",
            end: "bottom top",
            scrub: true,
          },
        }
      );
    }

    // Testimonials panel reveal
    const tPanel = document.querySelector(".testimonials-panel");
    if (tPanel) {
      gsap.from(tPanel, {
        y: isSmallScreen ? 24 : 38,
        scale: isSmallScreen ? 0.98 : 0.96,
        opacity: 0,
        duration: 0.85,
        ease: "power3.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: tPanel,
          start: "top 85%",
          once: true,
        },
      });
    }

    // Editorial "come over" reveal for the orange footer panel
    const footerWrap = document.querySelector(".footer-wrap");
    const footerPanel = document.querySelector(".footer-panel");
    if (footerWrap && footerPanel) {
      gsap.fromTo(
        footerPanel,
        {
          yPercent: isSmallScreen ? 10 : 18,
          scale: isSmallScreen ? 0.97 : 0.94,
        },
        {
          yPercent: 0,
          scale: 1,
          ease: "none",
          scrollTrigger: {
            trigger: footerWrap,
            start: "top bottom",
            end: isSmallScreen ? "top 45%" : "top 28%",
            scrub: true,
          },
        }
      );

      gsap.from(
        [
          ".footer-eyebrow",
          ".footer-lead",
          ".footer-cta-row",
          ".footer-logo-badge",
          ".footer-bottom",
        ],
        {
          y: isSmallScreen ? 16 : 26,
          opacity: 0,
          duration: 0.75,
          ease: "power3.out",
          stagger: 0.08,
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: footerPanel,
            start: "top 80%",
            once: true,
          },
        }
      );
    }
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  function init() {
    initNavigation();
    initFingerprint();
    initBrainPrintMorph();
    initReportBands();
    initTestimonials();
    initModal();
    initAnimations();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
