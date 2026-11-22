/* eslint-disable @next/next/no-img-element -- small static logos swap by theme in CSS. */

/** Black logo in light mode, white logo in dark mode (switched in CSS). */
export function Logo() {
  return (
    <>
      <img
        className="logo logo-on-light"
        src="/assets/logo-black.png"
        alt=""
        aria-hidden="true"
      />
      <img
        className="logo logo-on-dark"
        src="/assets/logo-white.png"
        alt=""
        aria-hidden="true"
      />
    </>
  );
}
