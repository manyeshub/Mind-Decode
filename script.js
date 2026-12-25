/* ==========================================================================
   MindDecode — Smooth 60fps+ HiDPI Fingerprint Canvas & GSAP Motion
   ========================================================================== */

(function () {
  "use strict";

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
     1. High-Performance Concentric Arched Fingerprint Renderer (Canvas 2D)
        - Zero SVG textPath reflow or CSS blur filters
        - Precomputed Float32Array arc-length lookup tables
        - Seamless continuous drift at 2.25x speed (50% + 50% faster)
        - Auto-pauses when off-screen or tab is hidden
     ------------------------------------------------------------------------ */
  function initFingerprintCanvas() {
    const canvas = document.getElementById("fingerprint-canvas");
    const stage = canvas ? canvas.closest(".fingerprint-stage") : null;
    if (!canvas || !stage) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Logical coordinate space matches the original SVG viewBox (1000 x 540)
    const VW = 1000;
    const VH = isSmallScreen ? 610 : 540;
    const ridgeCount = isSmallScreen ? 11 : 15;
    const cx = 500;
    const baseY = isSmallScreen ? 626 : 556;
    const accentIndices = isSmallScreen
      ? new Set([2, 6, 9])
      : new Set([2, 5, 9, 13]);
    const fontSize = isSmallScreen ? 15.5 : 15;
    const letterSpacing = fontSize * 0.04;
    const fontSpec = `700 ${fontSize}px "DM Sans", system-ui, -apple-system, sans-serif`;

    // Cubic Bezier evaluator
    function cubic(p0, p1, p2, p3, t) {
      const mt = 1 - t;
      return (
        mt * mt * mt * p0 +
        3 * mt * mt * t * p1 +
        3 * mt * t * t * p2 +
        t * t * t * p3
      );
    }

    function cubicDeriv(p0, p1, p2, p3, t) {
      const mt = 1 - t;
      return (
        3 * mt * mt * (p1 - p0) +
        6 * mt * t * (p2 - p1) +
        3 * t * t * (p3 - p2)
      );
    }

    // Build precomputed LUT for one symmetric-ish arch made of two cubics
    function buildArchLUT(rx, ry, lean) {
      const topY = baseY - ry;
      const leftX = cx - rx;
      const rightX = cx + rx;
      const c1y = baseY - ry * 0.68;
      const c2xLeft = cx - rx * 0.56 + lean;
      const c2xRight = cx + rx * 0.56 + lean;
      const peakX = cx + lean;

      const seg1 = {
        x0: leftX,
        y0: baseY,
        x1: leftX + rx * 0.04,
        y1: c1y,
        x2: c2xLeft,
        y2: topY,
        x3: peakX,
        y3: topY,
      };
      const seg2 = {
        x0: peakX,
        y0: topY,
        x1: c2xRight,
        y1: topY,
        x2: rightX - rx * 0.04,
        y2: c1y,
        x3: rightX,
        y3: baseY,
      };

      const perSeg = 140;
      const totalSamples = perSeg * 2 + 1;
      const xs = new Float32Array(totalSamples);
      const ys = new Float32Array(totalSamples);
      const coss = new Float32Array(totalSamples);
      const sins = new Float32Array(totalSamples);
      const dists = new Float32Array(totalSamples);

      let totalLen = 0;
      let idx = 0;
      for (let s = 0; s < 2; s++) {
        const seg = s === 0 ? seg1 : seg2;
        const startI = s === 0 ? 0 : 1;
        for (let i = startI; i <= perSeg; i++) {
          const t = i / perSeg;
          const x = cubic(seg.x0, seg.x1, seg.x2, seg.x3, t);
          const y = cubic(seg.y0, seg.y1, seg.y2, seg.y3, t);
          const dx = cubicDeriv(seg.x0, seg.x1, seg.x2, seg.x3, t);
          const dy = cubicDeriv(seg.y0, seg.y1, seg.y2, seg.y3, t);
          const invLen = 1 / (Math.hypot(dx, dy) || 1);
          if (idx > 0) {
            totalLen += Math.hypot(x - xs[idx - 1], y - ys[idx - 1]);
          }
          xs[idx] = x;
          ys[idx] = y;
          coss[idx] = dx * invLen;
          sins[idx] = dy * invLen;
          dists[idx] = totalLen;
          idx++;
        }
      }

      // Coarse hit-test points for fast hover glow
      const hitPoints = [];
      for (let i = 0; i < totalSamples; i += 10) {
        hitPoints.push({ x: xs[i], y: ys[i] });
      }

      return { xs, ys, coss, sins, dists, totalLen, count: idx, hitPoints, seg1, seg2 };
    }

    // Fast binary-search arc-length lookup (writes into shared out object to avoid GC)
    const sampleOut = { x: 0, y: 0, cos: 1, sin: 0 };
    function sampleArch(lut, d) {
      const dists = lut.dists;
      let lo = 0;
      let hi = lut.count - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (dists[mid] <= d) lo = mid;
        else hi = mid;
      }
      const d0 = dists[lo];
      const d1 = dists[hi];
      const frac = d1 > d0 ? (d - d0) / (d1 - d0) : 0;
      sampleOut.x = lut.xs[lo] + (lut.xs[hi] - lut.xs[lo]) * frac;
      sampleOut.y = lut.ys[lo] + (lut.ys[hi] - lut.ys[lo]) * frac;
      const cx0 = lut.coss[lo] + (lut.coss[hi] - lut.coss[lo]) * frac;
      const sy0 = lut.sins[lo] + (lut.sins[hi] - lut.sins[lo]) * frac;
      const norm = 1 / (Math.hypot(cx0, sy0) || 1);
      sampleOut.cos = cx0 * norm;
      sampleOut.sin = sy0 * norm;
      return sampleOut;
    }

    // Build reusable character advance cache once font is loaded
    const charWidths = new Map();
    function measurePhrase(text) {
      ctx.font = fontSpec;
      const chars = [];
      const advances = [];
      let total = 0;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        let w = charWidths.get(ch);
        if (w === undefined) {
          w = ctx.measureText(ch).width + letterSpacing;
          charWidths.set(ch, w);
        }
        chars.push(ch);
        advances.push(w);
        total += w;
      }
      return { chars, advances, total };
    }

    const basePhrase = `${WORDS.join(" · ")} · `;
    let phraseMetrics = measurePhrase(basePhrase);

    // Precompute ridge geometry & speeds
    // Speed increased by 50% and then another 50% (2.25x faster than original)
    const ridges = [];
    for (let i = 0; i < ridgeCount; i++) {
      const rx = 56 + i * (isSmallScreen ? 40 : 34);
      const ry = 54 + i * (isSmallScreen ? 41 : 33.5);
      const lean = Math.sin(i * 0.45) * 6;
      const lut = buildArchLUT(rx, ry, lean);
      const dir = i % 2 === 0 ? -1 : 1;
      // Original drift: 95px over (18 + (idx % 5)*3.5)s => 2.25x faster speed
      const origDuration = 18 + (i % 5) * 3.5;
      const pxPerSec = ((isSmallScreen ? 75 : 120) / origDuration) * 2.25;

      ridges.push({
        index: i,
        lut,
        isAccent: accentIndices.has(i),
        dir,
        speed: pxPerSec,
        offset: ((i * 37) % 500),
        glow: 0,
        targetGlow: 0,
        startDelay: i * 0.048,
      });
    }

    // HiDPI sizing
    let scaleX = 1;
    let scaleY = 1;
    function resize() {
      const rect = stage.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.5 : 1.75);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      scaleX = canvas.width / VW;
      scaleY = canvas.height / VH;
    }
    resize();

    // Pointer tracking for smooth orange proximity glow (desktop only)
    let pointerActive = false;
    let pointerX = -9999;
    let pointerY = -9999;
    const glowRadiusSq = 110 * 110;

    if (canHover && !prefersReducedMotion) {
      stage.addEventListener(
        "pointermove",
        (e) => {
          const rect = stage.getBoundingClientRect();
          pointerX = ((e.clientX - rect.left) / rect.width) * VW;
          pointerY = ((e.clientY - rect.top) / rect.height) * VH;
          pointerActive = true;
        },
        { passive: true }
      );

      stage.addEventListener(
        "pointerleave",
        () => {
          pointerActive = false;
        },
        { passive: true }
      );
    }

    // Draw a single frame
    let elapsed = 0;
    function draw(dt, animate) {
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.clearRect(0, 0, VW, VH);

      ctx.font = fontSpec;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const pLen = phraseMetrics.total;
      const chars = phraseMetrics.chars;
      const advances = phraseMetrics.advances;
      const nChars = chars.length;

      const revealing = !prefersReducedMotion && animate && elapsed < 1.9;
      for (let r = 0; r < ridges.length; r++) {
        const ridge = ridges[r];
        const lut = ridge.lut;

        // Centre-outward entrance animation (skipped once done)
        let alpha = 1;
        let revealScale = 1;
        if (revealing) {
          const t = Math.max(0, Math.min(1, (elapsed - ridge.startDelay) / 0.85));
          const eased = 1 - Math.pow(1 - t, 3);
          alpha = eased;
          revealScale = 0.93 + 0.07 * eased;
        }
        if (alpha <= 0.004) continue;

        // Hover glow proximity (squared distance, zero Math.hypot overhead)
        if (pointerActive && canHover && !prefersReducedMotion) {
          let minDistSq = Infinity;
          const pts = lut.hitPoints;
          for (let p = 0; p < pts.length; p++) {
            const dx = pts[p].x - pointerX;
            const dy = pts[p].y - pointerY;
            const dSq = dx * dx + dy * dy;
            if (dSq < minDistSq) minDistSq = dSq;
          }
          ridge.targetGlow = minDistSq < glowRadiusSq ? 1 : 0;
        } else {
          ridge.targetGlow = 0;
        }
        if (ridge.glow !== ridge.targetGlow) {
          ridge.glow += (ridge.targetGlow - ridge.glow) * Math.min(1, dt * 10);
          if (Math.abs(ridge.targetGlow - ridge.glow) < 0.005) {
            ridge.glow = ridge.targetGlow;
          }
        }

        // Continuous seamless drift
        if (animate && !prefersReducedMotion) {
          ridge.offset = (ridge.offset + ridge.dir * ridge.speed * dt) % pLen;
          if (ridge.offset < 0) ridge.offset += pLen;
        }

        const s = revealScale;
        const g = ridge.glow;
        const baseX = cx * (1 - s);
        const baseTY = baseY * (1 - s);

        // Subtle guide curve beneath words
        ctx.setTransform(scaleX * s, 0, 0, scaleY * s, baseX * scaleX, baseTY * scaleY);
        ctx.beginPath();
        ctx.moveTo(lut.seg1.x0, lut.seg1.y0);
        ctx.bezierCurveTo(
          lut.seg1.x1,
          lut.seg1.y1,
          lut.seg1.x2,
          lut.seg1.y2,
          lut.seg1.x3,
          lut.seg1.y3
        );
        ctx.bezierCurveTo(
          lut.seg2.x1,
          lut.seg2.y1,
          lut.seg2.x2,
          lut.seg2.y2,
          lut.seg2.x3,
          lut.seg2.y3
        );
        ctx.lineWidth = g > 0.1 ? 1 + g * 1.1 : 1;
        if (g > 0.05) {
          ctx.strokeStyle = `rgba(255, 90, 31, ${(0.22 + 0.42 * g) * alpha})`;
        } else if (ridge.isAccent) {
          ctx.strokeStyle = `rgba(255, 90, 31, ${0.22 * alpha})`;
        } else {
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.08 * alpha})`;
        }
        ctx.stroke();

        // Determine crisp text fill color
        const orangeMix = ridge.isAccent ? 1 : g;
        const cg = (255 + (90 - 255) * orangeMix) | 0;
        const cb = (255 + (31 - 255) * orangeMix) | 0;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = `rgb(255,${cg},${cb})`;

        const hasGlowStroke = g > 0.18;
        if (hasGlowStroke) {
          ctx.lineWidth = 3 * g;
          ctx.strokeStyle = `rgba(255, 110, 50, ${0.3 * g})`;
        }

        // Walk the arch drawing chars with DIRECT setTransform (no save/restore stack!)
        let dist = -ridge.offset;
        let charIdx = 0;
        while (dist + advances[charIdx] < 0) {
          dist += advances[charIdx];
          charIdx = (charIdx + 1) % nChars;
        }

        const totalLen = lut.totalLen;
        const sxS = scaleX * s;
        const syS = scaleY * s;
        while (dist < totalLen) {
          const adv = advances[charIdx];
          const mid = dist + adv * 0.5;
          if (mid >= 0 && mid <= totalLen) {
            const pt = sampleArch(lut, mid);
            if (pt.y <= VH + fontSize) {
              const px = (baseX + pt.x * s) * scaleX;
              const py = (baseTY + pt.y * s) * scaleY;
              ctx.setTransform(
                pt.cos * sxS,
                pt.sin * syS,
                -pt.sin * sxS,
                pt.cos * syS,
                px,
                py
              );
              if (hasGlowStroke) {
                ctx.strokeText(chars[charIdx], 0, 0);
              }
              ctx.fillText(chars[charIdx], 0, 0);
            }
          }
          dist += adv;
          charIdx = (charIdx + 1) % nChars;
        }
      }
      ctx.globalAlpha = 1;
    }

    // Animation loop control (pauses off-screen or when tab is hidden)
    let rafId = null;
    let lastTime = 0;
    let inView = true;
    let pageVisible = !document.hidden;

    function tick(now) {
      if (!inView || !pageVisible) {
        rafId = null;
        return;
      }
      if (!lastTime) lastTime = now;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;
      draw(dt, true);
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (prefersReducedMotion) {
        draw(0, false);
        return;
      }
      if (!rafId && inView && pageVisible) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    // Pause when scrolled out of view
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          inView = entries[0].isIntersecting;
          if (inView) startLoop();
          else stopLoop();
        },
        { threshold: 0 }
      );
      io.observe(stage);
    }

    // Pause when tab hidden
    document.addEventListener("visibilitychange", () => {
      pageVisible = !document.hidden;
      if (pageVisible) startLoop();
      else stopLoop();
    });

    // Resize smoothly
    let resizeRaf = null;
    window.addEventListener(
      "resize",
      () => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          resize();
          if (prefersReducedMotion || !inView) draw(0, false);
        });
      },
      { passive: true }
    );

    // Re-measure once DM Sans webfont finishes loading for crisp kerning
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        charWidths.clear();
        phraseMetrics = measurePhrase(basePhrase);
        if (prefersReducedMotion) draw(0, false);
      });
    }

    startLoop();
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

    // Smooth anchor scrolling for in-page links (without conflicting with ScrollTrigger)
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
     4. Booking Modal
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

    // Hero headline lines rise into view once
    const heroLines = document.querySelectorAll(".hero-title .line-inner");
    gsap.from(heroLines, {
      yPercent: 112,
      opacity: 0,
      duration: 0.9,
      ease: "power4.out",
      stagger: 0.1,
      clearProps: "transform,opacity",
    });

    gsap.from([".hero-sub", ".btn-hero"], {
      y: 20,
      opacity: 0,
      duration: 0.75,
      ease: "power3.out",
      stagger: 0.08,
      delay: 0.25,
      clearProps: "transform,opacity",
    });

    if (!ScrollTrigger) return;

    // Section headline lines rise into view once
    document.querySelectorAll(".reveal-heading").forEach((heading) => {
      const lines = heading.querySelectorAll(".line-inner");
      if (!lines.length) return;
      gsap.from(lines, {
        yPercent: 112,
        opacity: 0,
        duration: 0.85,
        ease: "power4.out",
        stagger: 0.09,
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
    const parallaxOffset = isSmallScreen ? 14 : 32;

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
        { y: -parallaxOffset * 0.75 },
        {
          y: parallaxOffset * 0.75,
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
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  function init() {
    initNavigation();
    initFingerprintCanvas();
    initReportBands();
    initModal();
    initAnimations();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
