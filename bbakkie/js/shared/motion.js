// Small motion helpers shared by Inner Clock, Mexen and Dertigen (Jas-boek
// keeps its own copy in its ui.js). Only visuals: nothing here knows game
// rules. Everything is instant when iOS "Reduce Motion" is on.

export const EASE_IN = "cubic-bezier(0.2, 0.9, 0.3, 1)"; // fast start, soft landing
export const EASE_OUT = "cubic-bezier(0.4, 0, 0.7, 1)";

export function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Restart a one-shot CSS animation class on an element.
export function replay(el, cls) {
  if (!el || reduceMotion()) return;
  el.classList.remove(cls);
  void el.offsetWidth; // reflow, so the animation starts again
  el.classList.add(cls);
}

// Set a number and give it a small bump when it changed (only when
// `animate`, so a screen that just opened doesn't bump its starting value).
export function setNumber(el, value, animate = true) {
  const text = String(value);
  if (el.textContent === text) return;
  const had = el.textContent !== "";
  el.textContent = text;
  if (animate && had) replay(el, "bb-bump");
}

// Roll a number from `from` to `to`.
export function countTo(el, from, to, delay = 0, duration = 650) {
  const token = (el._count = (el._count || 0) + 1);
  if (from === to || reduceMotion()) {
    el.textContent = String(to);
    return;
  }
  el.textContent = String(from);
  const start = performance.now() + delay;
  const step = (now) => {
    if (token !== el._count) return;
    const p = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(from + (to - from) * eased));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Screen switcher with slides. show(name, direction):
//   "in"  — the new screen slides in from the right, over the old one
//   "out" — the old screen slides away to the right, revealing the new one
//   null  — instant
// "leaving" keeps the old screen visible during the slide, "moving" puts
// the sliding one on top (styles in core.css).
export function createScreens(screens) {
  let shown = null;
  let slide = null; // { anim, done } while a slide runs

  return function show(name, direction = null) {
    if (name === shown) return;
    const prev = shown;
    shown = name;
    if (slide) {
      slide.anim.cancel();
      slide.done();
    }
    Object.entries(screens).forEach(([key, el]) => {
      el.classList.toggle("active", key === name);
    });

    const prevEl = prev ? screens[prev] : null;
    const nextEl = screens[name];
    if (!direction || !prevEl || !nextEl || !nextEl.animate || reduceMotion()) return;

    const moving = direction === "in" ? nextEl : prevEl;
    prevEl.classList.add("leaving");
    moving.classList.add("moving");
    const frames = [{ transform: "none" }, { transform: "translateX(100%)" }];
    const anim = moving.animate(direction === "in" ? frames.reverse() : frames, {
      duration: direction === "in" ? 340 : 280,
      easing: direction === "in" ? EASE_IN : EASE_OUT,
    });
    const done = () => {
      prevEl.classList.remove("leaving");
      moving.classList.remove("moving");
      if (slide && slide.anim === anim) slide = null;
    };
    slide = { anim, done };
    anim.onfinish = done;
  };
}

// Results tables: rows appear one after another. Call once per row while
// building the table; `animate` false paints them straight away.
export function staggerRow(tr, index, animate = true) {
  if (!animate || reduceMotion()) return;
  tr.style.setProperty("--d", `${index * 70}ms`);
  tr.classList.add("bb-row-in");
}
