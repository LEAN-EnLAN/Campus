/** Someone who asked for less motion, and any place that cannot say. */
export const prefersStill = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
