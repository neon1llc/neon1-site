// packages/ui/src/motion.js - Whether to hold still: the device or the reader asked for less motion, however the product marks it.

/** True on a page with no motion; false where there is no page (a build, a test) */
export const still = () =>
  (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
  || (typeof document !== "undefined" && !!document.querySelector('[data-motion="off"], [data-motion="reduce"]'));
