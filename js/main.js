(function () {
  "use strict";

  var doc = document.documentElement;
  doc.classList.add("js");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Contact details from js/config.js ---------- */
  var cfg = window.ORVYA_CONFIG || {};

  function formatPhone(digits) {
    // "919876543210" -> "+91 98765 43210"
    if (/^91\d{10}$/.test(digits)) {
      return "+91 " + digits.slice(2, 7) + " " + digits.slice(7);
    }
    return "+" + digits;
  }

  // Only use the number once a real one (digits only, 10+) has been entered;
  // until then the placeholder link and text in index.html stay as they are.
  var rawNumber = String(cfg.whatsappNumber || "");
  var number = rawNumber.replace(/[\s+\-()]/g, "");
  if (/^\d{10,15}$/.test(number)) {
    var wa = "https://wa.me/" + number;
    if (cfg.whatsappMessage) wa += "?text=" + encodeURIComponent(cfg.whatsappMessage);
    document.querySelectorAll('[data-contact="whatsapp"]').forEach(function (a) { a.href = wa; });
    document.querySelectorAll('[data-contact-text="phone"]').forEach(function (el) { el.textContent = formatPhone(number); });
  }
  if (cfg.email) {
    document.querySelectorAll('[data-contact="email"]').forEach(function (a) { a.href = "mailto:" + cfg.email; });
    document.querySelectorAll('[data-contact-text="email"]').forEach(function (el) { el.textContent = cfg.email; });
  }
  if (cfg.instagram) {
    var handle = String(cfg.instagram).replace(/^@/, "");
    document.querySelectorAll('[data-contact="instagram"]').forEach(function (a) {
      a.href = "https://www.instagram.com/" + encodeURIComponent(handle) + "/";
    });
    document.querySelectorAll('[data-contact-text="instagram"]').forEach(function (el) { el.textContent = "@" + handle; });
  }

  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();

  /* ---------- Header: clear over the 3D stage, solid below it ---------- */
  var header = document.querySelector("[data-header]");
  var homeSection = document.querySelector("[data-home3d]");
  function onScroll() {
    if (header && homeSection) header.classList.toggle("is-solid", homeSection.getBoundingClientRect().bottom < 90);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Mobile menu ---------- */
  var toggle = document.querySelector("[data-menu-toggle]");
  var menu = document.querySelector("[data-menu]");

  function setMenu(open) {
    if (!toggle || !menu) return;
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.querySelector(".menu-toggle__label").textContent = open ? "Close" : "Menu";
    document.body.classList.toggle("menu-open", open);
    if (open) {
      menu.hidden = false;
      menu.classList.add("is-open");
      var first = menu.querySelector("a");
      if (first) first.focus({ preventScroll: true });
    } else {
      menu.classList.remove("is-open");
      menu.hidden = true;
    }
  }

  if (toggle && menu) {
    toggle.addEventListener("click", function () {
      setMenu(toggle.getAttribute("aria-expanded") !== "true");
    });
    menu.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setMenu(false);
        toggle.focus();
      }
    });
    window.matchMedia("(min-width: 861px)").addEventListener("change", function (mq) {
      if (mq.matches) setMenu(false);
    });
  }

  /* ---------- Photo strips ---------- */
  document.querySelectorAll("[data-gallery]").forEach(function (gallery) {
    var track = gallery.querySelector("[data-track]");
    var slides = Array.prototype.slice.call(track.children);
    var prev = gallery.querySelector("[data-prev]");
    var next = gallery.querySelector("[data-next]");
    var count = gallery.querySelector("[data-count]");
    var current = 0;

    slides.forEach(function (slide, i) {
      slide.setAttribute("role", "group");
      slide.setAttribute("aria-roledescription", "slide");
      slide.setAttribute("aria-label", (i + 1) + " of " + slides.length);
    });

    function left(i) { return slides[i].offsetLeft - slides[0].offsetLeft; }
    function end() { return track.scrollWidth - track.clientWidth; }

    function go(i) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      track.scrollTo({ left: Math.min(left(i), end()), behavior: reduceMotion ? "auto" : "smooth" });
    }

    function update() {
      var x = track.scrollLeft, best = 0;
      slides.forEach(function (s, i) { if (Math.abs(left(i) - x) < Math.abs(left(best) - x)) best = i; });
      var atEnd = x >= end() - 4;
      current = best;
      count.textContent = (atEnd ? slides.length : best + 1) + " / " + slides.length;
      prev.disabled = x <= 4;
      next.disabled = atEnd;
    }

    var raf = null;
    track.addEventListener("scroll", function () {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = null; update(); });
    }, { passive: true });
    window.addEventListener("resize", update);

    prev.addEventListener("click", function () { go(current - 1); });
    next.addEventListener("click", function () { go(current + 1); });
    track.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") { e.preventDefault(); go(current + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(current - 1); }
    });

    update();
  });
  /* ---------- Why section: photo follows the highlighted row ---------- */
  var whyImgs = document.querySelectorAll("[data-why-img]");
  var whyItems = document.querySelectorAll("[data-why]");
  function showWhy(n) {
    whyImgs.forEach(function (img) { img.classList.toggle("is-active", img.getAttribute("data-why-img") === n); });
  }
  whyItems.forEach(function (item) {
    item.addEventListener("mouseenter", function () { showWhy(item.getAttribute("data-why")); });
  });

  // The Why photo also follows scrolling, for touch and keyboard users.
  if ("IntersectionObserver" in window) {
    var whyIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) showWhy(entry.target.getAttribute("data-why"));
      });
    }, { rootMargin: "-45% 0px -45% 0px" });
    whyItems.forEach(function (el) { whyIo.observe(el); });
  }
})();