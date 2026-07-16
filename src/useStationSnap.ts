import { useEffect } from "react";

/** Must match GopherNetwork READ_RATIO — where the gopher "reads" the page */
const READ_RATIO = 0.45;
const SETTLE_MS = 140;
/** Snap only when the reading line is this close to a station (px) */
const SNAP_RANGE = () => Math.min(220, window.innerHeight * 0.2);
/** Skip if already parked close enough */
const SNAP_EPSILON = 6;

function docTopOf(el: HTMLElement) {
  let y = 0;
  let node: HTMLElement | null = el;
  while (node) {
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return y;
}

function measureStations() {
  return Array.from(
    document.querySelectorAll<HTMLElement>("[data-network-node]"),
  ).map((el) => {
    if (el.hasAttribute("data-network-origin")) {
      return docTopOf(el) + el.offsetHeight / 2;
    }
    return docTopOf(el) + Math.min(el.offsetHeight / 2, 56);
  });
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* Smooth ease-in-out — gentle start and settle, no cubic slap at the end */
function easeInOutQuart(t: number) {
  return t < 0.5 ? 8 * t * t * t * t : 1 - (-2 * t + 2) ** 4 / 2;
}

/**
 * Soft station snap: while the user scrolls, leave them alone.
 * When they settle near a network node, ease the page so the reading
 * line lands on that station — locking the gopher into its dock.
 */
export function useStationSnap() {
  useEffect(() => {
    let settleTimer = 0;
    let raf = 0;
    let snapping = false;
    let lockedIndex = -1;
    let lastScrollY = window.scrollY;

    const maxScroll = () =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const cancelSnap = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      snapping = false;
    };

    const animateTo = (target: number) => {
      cancelSnap();
      const reduced = prefersReducedMotion();
      if (reduced) {
        window.scrollTo(0, target);
        lastScrollY = target;
        return;
      }

      snapping = true;
      const start = window.scrollY;
      const delta = target - start;
      // Distance-scaled duration: short docks ease gently, long ones don't drag
      const duration = Math.min(720, Math.max(380, Math.abs(delta) * 0.9));
      const t0 = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / duration);
        const y = start + delta * easeInOutQuart(t);
        window.scrollTo({ top: y, left: 0, behavior: "instant" });
        if (t < 1) {
          raf = requestAnimationFrame(step);
        } else {
          snapping = false;
          raf = 0;
          lastScrollY = target;
        }
      };

      raf = requestAnimationFrame(step);
    };

    const trySnap = () => {
      if (snapping) return;

      const stations = measureStations();
      if (stations.length < 2) return;

      const scrollY = window.scrollY;
      const readY = scrollY + window.innerHeight * READ_RATIO;

      let nearest = 0;
      let nearestDist = Infinity;
      for (let i = 0; i < stations.length; i++) {
        const d = Math.abs(readY - stations[i]);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = i;
        }
      }

      // Already locked on this stop and still close — hold
      if (nearest === lockedIndex && nearestDist < SNAP_RANGE()) return;

      if (nearestDist > SNAP_RANGE()) {
        lockedIndex = -1;
        return;
      }

      const target = Math.min(
        maxScroll(),
        Math.max(0, stations[nearest] - window.innerHeight * READ_RATIO),
      );

      if (Math.abs(target - scrollY) < SNAP_EPSILON) {
        lockedIndex = nearest;
        return;
      }

      lockedIndex = nearest;
      animateTo(target);
    };

    const onScroll = () => {
      const y = window.scrollY;
      // User broke out of a lock if they moved meaningfully
      if (!snapping && lockedIndex >= 0 && Math.abs(y - lastScrollY) > 64) {
        lockedIndex = -1;
      }
      if (!snapping) lastScrollY = y;

      window.clearTimeout(settleTimer);
      // Don't reschedule settle while we ourselves are animating
      if (snapping) return;
      settleTimer = window.setTimeout(trySnap, SETTLE_MS);
    };

    const onScrollEnd = () => {
      if (!snapping) trySnap();
    };

    const onInterrupt = () => {
      if (snapping) {
        cancelSnap();
        lockedIndex = -1;
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("wheel", onInterrupt, { passive: true });
    window.addEventListener("touchstart", onInterrupt, { passive: true });

    // Initial park at origin if we loaded at the top
    settleTimer = window.setTimeout(trySnap, 280);

    return () => {
      window.clearTimeout(settleTimer);
      cancelSnap();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("wheel", onInterrupt);
      window.removeEventListener("touchstart", onInterrupt);
    };
  }, []);
}
