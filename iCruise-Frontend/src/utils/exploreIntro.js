// The cinematic way into Explore (components/explore/ExploreIntro.jsx).
// The landing page's Start Exploring button asks for it; Explore plays it on
// arrival — straight away for a signed-in traveler, or after login for a
// guest (Explore sends them to log in first, then back). Every click asks
// again, so every click plays it.

const REQUEST_KEY = "icruise_explore_intro";
const FRESH_MS = 10 * 60 * 1000;   // a request older than this is forgotten

const signedIn = () => Boolean(sessionStorage.getItem("icruise_role"));

/** Start Exploring was clicked: play the intro when Explore opens. */
export function requestExploreIntro() {
  try {
    sessionStorage.setItem(REQUEST_KEY, String(Date.now()));
  } catch {
    /* storage off: Explore just opens */
  }
}

/** Explore is opening: is the intro due? Not for a guest on the way to
 *  login, not when a booking is being resumed, never with reduced motion. */
export function exploreIntroDue() {
  try {
    const askedAt = Number(sessionStorage.getItem(REQUEST_KEY));
    return Boolean(askedAt) && Date.now() - askedAt < FRESH_MS && signedIn()
      && !sessionStorage.getItem("pending_cruise_booking")
      && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Explore opened for a signed-in traveler: the request is used up (a
 *  refresh or Back doesn't replay it). A guest's waits for their login. */
export function settleExploreIntro() {
  try {
    if (signedIn()) sessionStorage.removeItem(REQUEST_KEY);
  } catch {
    /* nothing to clear */
  }
}
