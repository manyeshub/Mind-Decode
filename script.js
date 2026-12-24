/* ==========================================================================
   MindDecode — Interactive Fingerprint & GSAP ScrollTrigger Motion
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
     1. Build Giant Concentric Arched SVG Fingerprint with textPath
     ------------------------------------------------------------------------ */
  function buildFingerprint() {
    const svg = document.getElementById("fingerprint-svg");
    const defs = document.getElementById("fingerprint-defs");
    const guidesGroup = document.getElementById("fingerprint-guides");
    const ridgesGroup = document.getElementById("fingerprint-ridges");
    if (!svg || !defs || !guidesGroup || !ridgesGroup) return [];

    // Lighter ridge count on phones for crisp legibility & 60fps performance
    const ridgeCount = isSmallScreen ? 11 : 15;
    const cx = 500;
    const baseY = 556;
    const accentIndices = isSmallScreen ? new Set([2, 6, 9]) : new Set([2, 5, 9, 13]);

    const ridgeData = [];

    for (let i = 0; i < ridgeCount; i++) {
      const rx = 56 + i * (isSmallScreen ? 40 : 34);
      const ry = 54 + i * (isSmallScreen ? 41 : 33.5);
      // Slight organic asymmetry matching a real fingerprint arch
      const lean = Math.sin(i * 0.45) * 6;
      const topY = baseY - ry;
      const leftX = cx - rx;
      const rightX = cx + rx;

      // Smooth concentric arch using two cubic Beziers
      const c1y = baseY - ry * 0.68;
      const c2xLeft = cx - rx * 0.56 + lean;
      const c2xRight = cx + rx * 0.56 + lean;
      const peakX = cx + lean;

      const d = [
        `M ${leftX.toFixed(1)} ${baseY.toFixed(1)}`,
        `C ${(leftX + rx * 0.04).toFixed(1)} ${c1y.toFixed(1)}, ${c2xLeft.toFixed(1)} ${topY.toFixed(1)}, ${peakX.toFixed(1)} ${topY.toFixed(1)}`,
        `C ${c2xRight.toFixed(1)} ${topY.toFixed(1)}, ${(rightX - rx * 0.04).toFixed(1)} ${c1y.toFixed(1)}, ${rightX.toFixed(1)} ${baseY.toFixed(1)}`,
      ].join(" ");

      const pathId = `fp-ridge-path-${i}`;
      const pathEl = document.createElementNS(SVG_NS, "path");
      pathEl.setAttribute("id", pathId);
      pathEl.setAttribute("d", d);
      defs.appendChild(pathEl);

      // Subtle guide curve beneath words to reinforce the ridge silhouette
      const guideEl = document.createElementNS(SVG_NS, "path");
      guideEl.setAttribute("d", d);
      guideEl.setAttribute(
        "class",
        accentIndices.has(i) ? "ridge-guide is-orange" : "ridge-guide"
      );
      guidesGroup.appendChild(guideEl);

      // Repeat words generously so text covers the full arch seamlessly
      const length = pathEl.getTotalLength();
      const fontSize = isSmallScreen ? 15.5 : 15;
      const phraseStart = i % WORDS.length;
      let stream = "";
      // Approximate characters needed (+ buffer for continuous drift)
      const targetChars = Math.ceil((length / (fontSize * 0.56)) * 1.45);
      let cursor = phraseStart;
      while (stream.length < targetChars) {
        stream += `${WORDS[cursor % WORDS.length]} · `;
        cursor += 1;
      }

      const textEl = document.createElementNS(SVG_NS, "text");
      textEl.setAttribute(
        "class",
        accentIndices.has(i) ? "ridge-text is-accent" : "ridge-text"
      );
      textEl.setAttribute("font-size", String(fontSize));

      const textPathEl = document.createElementNS(SVG_NS, "textPath");
      textPathEl.setAttribute("href", `#${pathId}`);
      textPathEl.setAttributeNS(
        "http://www.w3.org/1999/xlink",
        "xlink:href",
        `#${pathId}`
      );
      const startOffset = -((i * 19) % 140);
      textPathEl.setAttribute("startOffset", `${startOffset}px`);
      textPathEl.textContent = stream;

      textEl.appendChild(textPathEl);
      ridgesGroup.appendChild(textEl);

      // Pre-sample points along the path for fast 60fps cursor glow hit-testing
      const sampleCount = 28;
      const points = [];
      for (let s = 0; s <= sampleCount; s++) {
        const pt = pathEl.getPointAtLength((length * s) / sampleCount);
        points.push({ x: pt.x, y: pt.y });
      }

      ridgeData.push({
        index: i,
        length,
        baseOffset: startOffset,
        textEl,
        textPathEl,
        guideEl,
        points,
        isAccent: accentIndices.has(i),
      });
    }

    return ridgeData;
  }

  /* ------------------------------------------------------------------------
     2. Cursor Proximity Glow on Fingerprint Ridges
     ------------------------------------------------------------------------ */
  function initFingerprintHover(ridgeData) {
    if (!canHover || prefersReducedMotion || !ridgeData.length) return;
    const svg = document.getElementById("fingerprint-svg");
    const stage = svg ? svg.closest(".fingerprint-stage") : null;
    if (!svg || !stage) return;

    let rafId = null;
    let pointerX = 0;
    let pointerY = 0;
    const radius = 105;

    function updateGlow() {
      rafId = null;
      for (let i = 0; i < ridgeData.length; i++) {
        const ridge = ridgeData[i];
        let minDist = Infinity;
        for (let p = 0; p < ridge.points.length; p++) {
          const dx = ridge.points[p].x - pointerX;
          const dy = ridge.points[p].y - pointerY;
          const dist = Math.hypot(dx, dy);
          if (dist < minDist) minDist = dist;
        }
        const active = minDist < radius;
        ridge.textEl.classList.toggle("is-glow", active);
        ridge.guideEl.classList.toggle("is-glow", active);
      }
    }

    function clearGlow() {
      for (let i = 0; i < ridgeData.length; i++) {
        ridgeData[i].textEl.classList.remove("is-glow");
        ridgeData[i].guideEl.classList.remove("is-glow");
      }
    }

    stage.addEventListener("pointermove", (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const local = pt.matrixTransform(ctm.inverse());
      pointerX = local.x;
      pointerY = local.y;
      if (!rafId) rafId = requestAnimationFrame(updateGlow);
    });

    stage.addEventListener("pointerleave", () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      clearGlow();
    });
  }

  /* ------------------------------------------------------------------------
     3. Interactive Report Colour Bands (Expand on Hover or Tap/Click)
     ------------------------------------------------------------------------ */
  function initReportBands() {
    const bands = Array.from(document.querySelectorAll(".report-band"));
    if (!bands.length) return;

    function setExpanded(band, expanded) {
      band.classList.toggle("is-expanded", expanded);
      band.setAttribute("aria-expanded", expanded ? "true" : "false");
    }

    bands.forEach((band) => {
      // Tap / Click toggles expansion
      band.addEventListener("click", () => {
        const next = !band.classList.contains("is-expanded");
        band.dataset.pinned = next ? "true" : "false";
        setExpanded(band, next);
      });

      // Keyboard accessibility
      band.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const next = !band.classList.contains("is-expanded");
          band.dataset.pinned = next ? "true" : "false";
          setExpanded(band, next);
        }
      });

      // Hover preview on desktop pointer devices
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
     4. Sticky Header, Mobile Menu & Active Nav Links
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
  function initAnimations(ridgeData) {
    if (prefersReducedMotion || typeof window.gsap === "undefined") {
      // Ensure everything is immediately visible if reduced motion or offline
      document.querySelectorAll(".step-item").forEach((el) => {
        el.classList.add("is-active");
      });
      return;
    }

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    // 5a. Hero headline lines rise into view once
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

    // 5b. Fingerprint ridges draw in from the centre outward on load, then drift
    if (ridgeData.length) {
      const texts = ridgeData.map((r) => r.textEl);
      const guides = ridgeData.map((r) => r.guideEl);

      gsap.set([texts, guides], {
        opacity: 0,
        scale: 0.92,
        transformOrigin: "50% 100%",
      });

      gsap.to(guides, {
        opacity: 1,
        scale: 1,
        duration: 0.9,
        ease: "power3.out",
        stagger: isSmallScreen ? 0.045 : 0.04,
        delay: 0.2,
      });

      gsap.to(texts, {
        opacity: 1,
        scale: 1,
        duration: 1.0,
        ease: "power3.out",
        stagger: isSmallScreen ? 0.055 : 0.05,
        delay: 0.26,
        onComplete: () => {
          // Gentle continuous drift along each textPath
          ridgeData.forEach((ridge, idx) => {
            const dir = idx % 2 === 0 ? -1 : 1;
            const driftDistance = isSmallScreen ? 60 : 95;
            const duration = 18 + (idx % 5) * 3.5;

            gsap.to(ridge.textPathEl, {
              attr: {
                startOffset: `${ridge.baseOffset + dir * driftDistance}px`,
              },
              duration,
              ease: "none",
              repeat: -1,
              yoyo: true,
            });
          });
        },
      });
    }

    if (!ScrollTrigger) return;

    // 5c. Section headline lines rise into view once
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

    // 5d. Three steps highlight in turn as you scroll, with connecting line filling
    const stepsList = document.getElementById("steps-list");
    const stepsFill = document.getElementById("steps-track-fill");
    const stepItems = Array.from(document.querySelectorAll(".step-item"));

    if (stepsList && stepsFill && stepItems.length) {
      ScrollTrigger.create({
        trigger: stepsList,
        start: "top 72%",
        end: "bottom 58%",
        scrub: 0.45,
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

    // 5e. Gentle scroll parallax on artwork (lighter on phones)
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
    const ridgeData = buildFingerprint();
    initFingerprintHover(ridgeData);
    initReportBands();
    initModal();
    initAnimations(ridgeData);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
