let last = 0

/**
 * Two things can be there at once: a class that was started, and an answer that was gone
 * back to. The one that was opened last is the one on the screen; the other waits behind.
 */
export const inFront = () => ++last
