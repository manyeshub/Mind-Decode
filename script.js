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

    // Hero headline lines rise into view once
    gsap.from(".hero-title .line-inner", {
      yPercent: 112,
      opacity: 0,
      duration: 0.85,
      ease: "power4.out",
      stagger: 0.09,
      clearProps: "transform,opacity",
    });

    gsap.from([".hero-sub", ".btn-hero"], {
      y: 18,
      opacity: 0,
      duration: 0.7,
      ease: "power3.out",
      stagger: 0.08,
      delay: 0.2,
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
