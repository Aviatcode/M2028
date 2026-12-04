import { createRoot, createSignal, createEffect } from "./solid-2.js";

const VERSION = "2.0.4";
const root = document.documentElement;
let navIntent = false;

const viewEls = () => Array.from(document.querySelectorAll(".vw"));
const idOf = (el) => (el && el.id ? el.id.replace(/^v-/, "") : "");
const currentTab = () => idOf(document.querySelector(".vw.on")) || "dash";
const motionOK = () => !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const viewIndex = (tab) => {
  const index = viewEls().map(idOf).indexOf(tab);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
};

function targetFor(tab) {
  if (tab === "block" && typeof window.isLaptopVersion === "function" && !window.isLaptopVersion()) return "dash";
  return tab;
}

function install() {
  const original = window.showV;
  if (typeof original !== "function" || original.__m2028Solid) return;
  let sequence = 0;
  let vtActive = false;
  let currentVT = null;
  let settled = false;

  createRoot(() => {
    const [activeTab, setActiveTab] = createSignal(currentTab());
    const [direction, setDirection] = createSignal(1);

    createEffect(
      () => [activeTab(), direction()],
      (state) => {
        root.dataset.m2028Tab = state[0];
        root.style.setProperty("--m2028-tab-shift", (state[1] > 0 ? 22 : -22) + "px");
      }
    );

    function animateIn(tab, dir) {
      const el = document.getElementById("v-" + tab);
      if (!el || typeof el.animate !== "function") return;
      try {
        el.animate(
          [
            { opacity: 0, transform: "translate3d(" + (dir * 18) + "px,6px,0) scale(.99)" },
            { opacity: 1, transform: "none" }
          ],
          { duration: 380, easing: "cubic-bezier(.16,1,.3,1)" }
        );
      } catch (e) {}
    }

    function wrapped(tab) {
      const args = arguments;
      const token = ++sequence;
      const target = targetFor(tab);
      if (typeof target !== "string" || !document.getElementById("v-" + target)) return original.apply(this, args);
      const from = currentTab();
      if (target === from || !motionOK() || document.visibilityState === "hidden" || (!settled && !navIntent)) {
        const result = original.apply(this, args);
        setActiveTab(target);
        return result;
      }
      const dir = viewIndex(target) >= viewIndex(from) ? 1 : -1;
      setDirection(dir);
      root.style.setProperty("--m2028-tab-shift", (dir > 0 ? 22 : -22) + "px");

      if (navIntent && !vtActive && typeof document.startViewTransition === "function") {
        const mine = token;
        root.classList.add("m2028-tab-vt");
        let transition;
        try {
          vtActive = true;
          transition = document.startViewTransition(() => {
            if (mine !== sequence) return;
            original.apply(this, args);
            setActiveTab(target);
          });
          currentVT = transition;
        } catch (e) {
          vtActive = false;
          currentVT = null;
          root.classList.remove("m2028-tab-vt");
          original.apply(this, args);
          setActiveTab(target);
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
      setActiveTab(target);
      animateIn(target, dir);
      return result;
    }

    document.addEventListener("click", (event) => {
      const el = event.target && event.target.closest ? event.target.closest('[onclick*="showV("],[onclick*="gotoTab("]') : null;
      if (!el) return;
      navIntent = true;
      setTimeout(() => { navIntent = false; }, 0);
    }, true);

    wrapped.__m2028Solid = true;
    window.showV = wrapped;
    window.M2028SolidTabs = {
      version: VERSION,
      active: () => activeTab(),
      direction: () => direction(),
      ready: () => settled,
      go: (tab) => wrapped(tab),
      dispose: () => { window.showV = original; }
    };
    root.classList.add("m2028-solid-tabs");
    root.dataset.m2028Solid = VERSION;
    const markSettled = () => { settled = true; };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(markSettled, { timeout: 2500 });
    else setTimeout(markSettled, 1200);
  });
}

if (document.readyState === "complete") install();
else window.addEventListener("load", install, { once: true });
