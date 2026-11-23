// A click on a trigger arrives after light dismiss has already closed its
// popover, so a click right after a close means "close", not "open again".
export function recentlyClosed(popover: HTMLElement | null) {
  return (
    popover?.dataset.closedAt !== undefined &&
    performance.now() - Number(popover.dataset.closedAt) < 350
  );
}

export function trackClose(popover: HTMLElement) {
  const listener = (e: Event) => {
    if ((e as ToggleEvent).newState === "closed")
      popover.dataset.closedAt = String(performance.now());
  };
  popover.addEventListener("beforetoggle", listener);
  return () => popover.removeEventListener("beforetoggle", listener);
}

/** Popovers that close when the page scrolls or resizes, or a dialog closes. */
export function closeOnPageMove(
  popover: HTMLElement,
  close: () => void,
  inside: string,
) {
  const onScroll = (e: Event) => {
    if (!(e.target as Element).closest?.(inside)) close();
  };
  window.addEventListener("resize", close);
  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("close", close, true);
  const stopTracking = trackClose(popover);
  return () => {
    window.removeEventListener("resize", close);
    document.removeEventListener("scroll", onScroll, true);
    document.removeEventListener("close", close, true);
    stopTracking();
  };
}
