/* eslint-disable @next/next/no-img-element -- the static banner swaps colours by theme in CSS. */
import Link from "next/link";

export const metadata = { title: "Page not found · TaskBoard" };

export default function NotFound() {
  return (
    <main className="not-found">
      <div className="not-found-card">
        <img
          className="not-found-banner"
          src="/assets/banner.png"
          alt="TaskBoard"
        />
        <p className="not-found-code">404</p>
        <h1>Page not found</h1>
        <p>
          This page doesn’t exist or has moved. Your weekly sheet is one click
          away.
        </p>
        <Link className="not-found-home" href="/">
          Back to TaskBoard
        </Link>
      </div>
    </main>
  );
}
