(function () {
  "use strict";

  const VERSION = "3.0.0-vanilla";
  const root = document.documentElement;
  let navIntent = false;

  const _viewsCache = Array.from(document.querySelectorAll(".vw"));
  const _viewIdsCache = _viewsCache.map((el) => (el && el.id ? el.id.replace(/^v-/, "") : ""));
  const idOf = (el) => (el && el.id ? el.id.replace(/^v-/, "") : "");
  const currentTab = () => idOf(document.querySelector(".vw.on")) || "dash";
  const motionOK = () => !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const viewIndex = (tab) => {
    const index = _viewIdsCache.indexOf(tab);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };

  function targetFor(tab) {
    if (tab === "block" && typeof window.isLaptopVersion === "function" && !window.isLaptopVersion()) return "dash";
    return tab;
  }

  function install() {
    const original = window.showV;
    if (typeof original !== "function" || original.__m2028Solid) return;

    let activeTab = currentTab();
    let direction = 1;
    let sequence = 0;
    let vtActive = false;
    let currentVT = null;
    let settled = false;
    let activeAnim = null;
    let activeAnimEl = null;
    let animRaf = 0;

    const _isNativeOrTouch = () => root.classList.contains("m2028-native") ||
      (window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);

    function syncTabState(nextTab, nextDir, touchShiftVar) {
      activeTab = nextTab;
      if (nextDir !== undefined) direction = nextDir;
      if (touchShiftVar) root.style.setProperty("--m2028-tab-shift", (direction > 0 ? 22 : -22) + "px");
    }

    function cancelAnim() {
      if (animRaf) {
        cancelAnimationFrame(animRaf);
        animRaf = 0;
      }
      if (activeAnim && typeof activeAnim.cancel === "function") {
        try { activeAnim.cancel(); } catch (e) {}
      }
      if (activeAnimEl) {
        activeAnimEl.style.willChange = "";
        activeAnimEl.style.opacity = "";
        activeAnimEl.style.transform = "";
      }
      activeAnim = null;
      activeAnimEl = null;
    }

    /** Compositor-only, rAF-aligned enter animation tuned for 90/120Hz displays. */
    function animateIn(tab, dir) {
      cancelAnim();
      const el = document.getElementById("v-" + tab);
      if (!el || typeof el.animate !== "function") return;
      const fast = _isNativeOrTouch();
      const startX = dir * (fast ? 18 : 22);
      const startOp = fast ? 0.72 : 0.01;
      const dur = fast ? 210 : 240;
      activeAnimEl = el;
      // Set start frame synchronously so the freshly revealed view never flashes un-offset before rAF
      el.style.willChange = "transform, opacity";
      el.style.opacity = String(startOp);
      el.style.transform = "translate3d(" + startX + "px,0,0)";
      const mine = sequence;
      animRaf = requestAnimationFrame(() => {
        animRaf = 0;
        if (mine !== sequence || activeAnimEl !== el) return;
        try {
          const anim = el.animate(
            [
              { opacity: startOp, transform: "translate3d(" + startX + "px,0,0)" },
              { opacity: 1, transform: "translate3d(0,0,0)" }
            ],
            { duration: dur, easing: "cubic-bezier(.22,1,.36,1)", fill: "none" }
          );
          activeAnim = anim;
          el.style.opacity = "";
          el.style.transform = "";
          const done = () => {
            if (activeAnim === anim) {
              activeAnim = null;
              el.style.willChange = "";
              if (activeAnimEl === el) activeAnimEl = null;
            }
          };
          if (anim && anim.finished && typeof anim.finished.then === "function") {
            anim.finished.then(done, done);
          } else {
            setTimeout(done, dur + 30);
          }
        } catch (e) {
          el.style.willChange = "";
          el.style.opacity = "";
          el.style.transform = "";
          activeAnimEl = null;
        }
      });
    }

    function wrapped(tab) {
      const args = arguments;
      const token = ++sequence;
      const target = targetFor(tab);
      if (typeof target !== "string" || !document.getElementById("v-" + target)) return original.apply(this, args);
      const from = currentTab();

      if (target === from || !motionOK() || document.visibilityState === "hidden" || (!settled && !navIntent)) {
        cancelAnim();
        const result = original.apply(this, args);
        syncTabState(target, undefined, false);
        return result;
      }

      const dir = viewIndex(target) >= viewIndex(from) ? 1 : -1;
      const skipVT = _isNativeOrTouch();

      if (navIntent && !skipVT && !vtActive && typeof document.startViewTransition === "function") {
        root.style.setProperty("--m2028-tab-shift", (dir > 0 ? 22 : -22) + "px");
        cancelAnim();
        const mine = token;
        root.classList.add("m2028-tab-vt");
        let transition;
        try {
          vtActive = true;
          transition = document.startViewTransition(() => {
            if (mine !== sequence) return;
            original.apply(this, args);
            syncTabState(target, dir, true);
          });
          currentVT = transition;
        } catch (e) {
          vtActive = false;
          currentVT = null;
          root.classList.remove("m2028-tab-vt");
          original.apply(this, args);
          syncTabState(target, dir, false);
          animateIn(target, dir);
          return;
        }
        transition.ready.catch(() => {});
        transition.updateCallbackDone.catch(() => {});
        transition.finished.catch(() => {}).finally(() => {
          if (currentVT === transition) currentVT = null;
          if (mine === sequence) {
            vtActive = false;
            root.classList.remove("m2028-tab-vt");
          }
        });
        return;
      }

      if (vtActive && currentVT && typeof currentVT.skipTransition === "function") {
        try { currentVT.skipTransition(); } catch (e) {}
        vtActive = false;
        currentVT = null;
        root.classList.remove("m2028-tab-vt");
      }

      const result = original.apply(this, args);
      syncTabState(target, dir, false);
      if (!window.__m2028SwipeSwitch) animateIn(target, dir);
      return result;
    }

    document.addEventListener("click", (event) => {
      const el = event.target && event.target.closest ? event.target.closest('[onclick*="showV("],[onclick*="gotoTab("]') : null;
      if (!el) return;
      navIntent = true;
      setTimeout(() => { navIntent = false; }, 0);
    }, true);

    syncTabState(activeTab, direction);
    wrapped.__m2028Solid = true;
    window.showV = wrapped;
    window.M2028SolidTabs = {
      version: VERSION,
      active: () => activeTab,
      direction: () => direction,
      ready: () => settled,
      go: (tab) => wrapped(tab),
      dispose: () => {
        cancelAnim();
        window.showV = original;
      }
    };
    root.classList.add("m2028-solid-tabs");
    root.dataset.m2028Solid = VERSION;

    const markSettled = () => { settled = true; };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(markSettled, { timeout: 2500 });
    else setTimeout(markSettled, 900);

    // One-shot passive refresh-rate probe (costs ~0ms, no background loop)
    window.M2028RefreshRate = { hz: 60 };
    const probeHz = () => {
      const deltas = [];
      let prev = 0, frames = 0;
      const step = (ts) => {
        if (prev) deltas.push(ts - prev);
        prev = ts;
        if (++frames < 12) return requestAnimationFrame(step);
        deltas.sort((a, b) => a - b);
        const mid = deltas[Math.floor(deltas.length / 2)] || 16.67;
        const est = 1000 / mid;
        const snapped = est >= 132 ? 144 : est >= 105 ? 120 : est >= 78 ? 90 : 60;
        window.M2028RefreshRate.hz = snapped;
        root.dataset.m2028Hz = String(snapped);
      };
      requestAnimationFrame(step);
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(probeHz, { timeout: 3000 });
    else setTimeout(probeHz, 1400);
  }

  if (document.readyState === "complete") install();
  else window.addEventListener("load", install, { once: true });
})();
