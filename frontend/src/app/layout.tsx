import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { DialogHost } from "@/components/dialog-host";
import { IntroLoader } from "@/components/intro-loader";
import { Notice } from "@/components/notice";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "TaskBoard",
  description: "Who is on what, every day: one shared weekly sheet.",
  robots: { index: false, follow: false },
  icons: {
    icon: { url: "/assets/favicon.png", type: "image/png" },
    apple: "/assets/apple-touch-icon.png",
  },
};

// Moves browser settings from the app's old name once, then applies the saved
// theme (dark by default) before the first paint. Every transition stays off
// until the page has loaded, so a refresh never fades in from the wrong colours.
const THEME_SCRIPT = `var r=document.documentElement;r.classList.add("theme-switching");addEventListener("load",function(){requestAnimationFrame(function(){requestAnimationFrame(function(){r.classList.remove("theme-switching")})})});try{for(var k of Object.keys(localStorage))if(k.indexOf("weekly-tracker-")===0){var n="taskboard-"+k.slice(15);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(k));localStorage.removeItem(k)}if(localStorage.getItem("taskboard-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The intro plays on the first page after signing in (marked by the request
  // guard) and on a hard reload (Cmd/Ctrl+Shift+R), which asks to bypass the
  // cache with no-cache; a normal reload sends max-age=0. It is decided here so
  // the intro is part of the first paint, before any script runs.
  const request = await headers();
  const hardReload = /no-cache/i.test(
    `${request.get("cache-control") ?? ""} ${request.get("pragma") ?? ""}`,
  );
  const intro = hardReload || request.get("x-taskboard-intro") === "1";
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>
          {children}
          <DialogHost />
          <Notice />
          <IntroLoader play={intro} />
        </Providers>
      </body>
    </html>
  );
}
