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

    const _isNativeOrTouch = () => root.classList.contains("m2028-native") ||
      (window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);

    function syncTabState(nextTab, nextDir, touchShiftVar) {
      activeTab = nextTab;
      if (nextDir !== undefined) direction = nextDir;
      if (touchShiftVar) root.style.setProperty("--m2028-tab-shift", (direction > 0 ? 22 : -22) + "px");
    }

    function cancelAnim() {
      if (activeAnim && typeof activeAnim.cancel === "function") {
        try { activeAnim.cancel(); } catch (e) {}
      }
      activeAnim = null;
    }

    function animateIn(tab, dir) {
      cancelAnim();
      const el = document.getElementById("v-" + tab);
      if (!el || typeof el.animate !== "function") return;
      try {
        const fast = _isNativeOrTouch();
        const anim = el.animate(
          [
            { opacity: fast ? 0.55 : 0.01, transform: "translate3d(" + (dir * (fast ? 10 : 16)) + "px,0,0)" },
            { opacity: 1, transform: "none" }
          ],
          { duration: fast ? 150 : 220, easing: "cubic-bezier(.16,1,.3,1)" }
        );
        activeAnim = anim;
        const done = () => { if (activeAnim === anim) activeAnim = null; };
        if (anim && anim.finished && typeof anim.finished.then === "function") {
          anim.finished.then(done, done);
        } else {
          setTimeout(done, fast ? 170 : 240);
        }
      } catch (e) {}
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
      animateIn(target, dir);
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
  }

  if (document.readyState === "complete") install();
  else window.addEventListener("load", install, { once: true });
})();
