"use client";

/* eslint-disable @next/next/no-img-element -- static banner, inverted by theme in CSS. */
import { useEffect, useRef, useState } from "react";

// Sign-in seam: short chunks on parallel lanes along the tilted edge, each
// drifting up or down at its own pace.
const SEAM_LANES: [number, number][] = [
  [0, 1],
  [7, 0.9],
  [15, 0.78],
  [24, 0.66],
  [34, 0.55],
  [45, 0.45],
  [57, 0.36],
  [70, 0.28],
  [84, 0.21],
  [99, 0.15],
  [115, 0.1],
];
const SEAM_CHUNKS = 5;

function randomizeSeam(seam: HTMLElement) {
  const r = (min: number, max: number) => min + Math.random() * (max - min);
  seam.querySelectorAll<HTMLElement>("i").forEach((chunk, i) => {
    const [o, a] = SEAM_LANES[i % SEAM_LANES.length],
      from = r(0, 100),
      shift = r(15, 45) * (Math.random() < 0.5 ? -1 : 1),
      to = Math.min(100, Math.max(0, from + shift));
    const vars: Record<string, string> = {
      "--o": o + "px",
      "--a": String(a),
      "--len": Math.round(r(24, 110)) + "px",
      "--from": from.toFixed(1) + "%",
      "--to": to.toFixed(1) + "%",
      "--dur": r(2.5, 6.5).toFixed(2) + "s",
      "--delay": (-r(0, 6)).toFixed(2) + "s",
      "--fade": (0.5 + i * 0.018).toFixed(2) + "s",
    };
    for (const [k, v] of Object.entries(vars)) chunk.style.setProperty(k, v);
  });
}

// The sign-in link is absolute on the public origin: cookies belong to one host
// name, and Google always returns to the public origin, so a sign-in started on
// another name for the same server (localhost vs 127.0.0.1) would lose its
// state cookie.
export function LoginScreen({ signInUrl }: { signInUrl: string }) {
  const seam = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (seam.current) randomizeSeam(seam.current);
    const params = new URLSearchParams(location.search),
      authError = params.get("auth_error");
    if (authError) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL, then removed from it.
      setError(authError);
      params.delete("auth_error");
      history.replaceState(
        history.state,
        "",
        location.pathname + (params.size ? "?" + params : "") + location.hash,
      );
    }
  }, []);
  return (
    <div className="login-page">
      <div className="seam" aria-hidden="true" ref={seam}>
        {Array.from({ length: SEAM_LANES.length * SEAM_CHUNKS }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <section className="login-intro">
        <img
          className="login-intro-logo"
          src="/assets/banner.png"
          alt="TaskBoard"
        />
        <p className="login-eyebrow">Team allocation, week by week</p>
        <h2>Who is on what, every day.</h2>
        <p className="login-lede">
          One shared weekly sheet for the whole team.
        </p>
        <ul className="login-features">
          <li>
            <strong>Weekly grid</strong>
            <span>Plan tasks by person and day.</span>
          </li>
          <li>
            <strong>Priorities</strong>
            <span>Star what matters most.</span>
          </li>
          <li>
            <strong>Access</strong>
            <span>Admins edit, everyone views.</span>
          </li>
          <li>
            <strong>History</strong>
            <span>Every change tracked, CSV export.</span>
          </li>
        </ul>
      </section>
      <section className="login-panel">
        <div className="login">
          <h1>Sign in</h1>
          <p>Use your Scaler AI Labs Google account to continue.</p>
          {/* A full navigation: the API answers with a redirect to Google. */}
          <a className="button primary google-signin" href={signInUrl}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1H12v2.98h5.35c-.23 1.45-1.66 4.25-5.35 4.25-3.22 0-5.85-2.67-5.85-5.96S8.78 6.41 12 6.41c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.85 14.55 2.9 12 2.9 6.98 2.9 2.9 6.98 2.9 12s4.08 9.1 9.1 9.1c5.25 0 8.74-3.69 8.74-8.89 0-.6-.07-1.05-.15-1.51z"
              />
            </svg>
            Sign in with Google
          </a>
          <p className="error" role="alert">
            {error}
          </p>
          <p className="login-note">
            Access is limited to scalerailabs.com accounts.
          </p>
        </div>
      </section>
    </div>
  );
}
