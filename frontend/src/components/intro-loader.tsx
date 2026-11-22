"use client";

/* eslint-disable @next/next/no-img-element -- animated webps, one per theme, switched in CSS. */
import { useEffect, useState } from "react";

/**
 * Intro animation in the current theme, on the first page after signing in and
 * on a hard reload. The root layout decides on the server, so the overlay is in
 * the first HTML and covers the page from the first paint. Both theme versions
 * are rendered; CSS shows the one for the theme applied before paint.
 */
export function IntroLoader({ play }: { play: boolean }) {
  const [phase, setPhase] = useState<"show" | "done" | null>(
    play ? "show" : null,
  );
  useEffect(() => {
    // The sign-in marker has done its job; keep it out of the address bar.
    const params = new URLSearchParams(location.search);
    if (params.has("signed_in")) {
      params.delete("signed_in");
      history.replaceState(
        history.state,
        "",
        location.pathname + (params.size ? "?" + params : "") + location.hash,
      );
    }
    if (!play) return;
    const hold = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 300
      : 1400;
    const fade = setTimeout(() => setPhase("done"), hold);
    const remove = setTimeout(() => setPhase(null), hold + 400);
    return () => {
      clearTimeout(fade);
      clearTimeout(remove);
    };
  }, [play]);
  if (!phase) return null;
  return (
    <div
      className={`signin-loader${phase === "done" ? " done" : ""}`}
      aria-hidden="true"
    >
      <img className="loader-on-dark" src="/assets/loader-dark.webp" alt="" />
      <img className="loader-on-light" src="/assets/loader-light.webp" alt="" />
    </div>
  );
}
