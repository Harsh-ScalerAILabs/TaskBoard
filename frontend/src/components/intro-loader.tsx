"use client";

/* eslint-disable @next/next/no-img-element -- an animated webp that must restart each time. */
import { useEffect, useState } from "react";
import { readTheme } from "./theme-toggle";

/**
 * Intro animation in the current theme. Plays once on the first load after
 * signing in (the API redirects to /?signed_in=1) and on a hard reload
 * (Cmd/Ctrl+Shift+R), which the root layout marks with data-intro.
 */
// Decided once per page load (effects may run twice in development).
let shouldPlay: boolean | null = null;
function decide() {
  if (shouldPlay !== null) return shouldPlay;
  const params = new URLSearchParams(location.search),
    signedIn = params.has("signed_in");
  if (signedIn) {
    params.delete("signed_in");
    history.replaceState(
      history.state,
      "",
      location.pathname + (params.size ? "?" + params : "") + location.hash,
    );
  }
  shouldPlay = signedIn || document.documentElement.dataset.intro === "1";
  delete document.documentElement.dataset.intro;
  return shouldPlay;
}

export function IntroLoader() {
  const [play, setPlay] = useState<{ src: string; done: boolean } | null>(null);
  useEffect(() => {
    if (!decide()) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches,
      hold = reduce ? 300 : 1400;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL and DOM once on mount.
    setPlay({
      src: `/assets/loader-${readTheme()}.webp?t=${Date.now()}`,
      done: false,
    });
    const fade = setTimeout(
      () => setPlay((p) => (p ? { ...p, done: true } : p)),
      hold,
    );
    const remove = setTimeout(() => {
      setPlay(null);
      shouldPlay = false;
    }, hold + 400);
    return () => {
      clearTimeout(fade);
      clearTimeout(remove);
    };
  }, []);
  if (!play) return null;
  return (
    <div
      className={`signin-loader${play.done ? " done" : ""}`}
      aria-hidden="true"
    >
      <img src={play.src} alt="" />
    </div>
  );
}
