"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMenuDismiss } from "@/components/use-menu-dismiss";
import { signOut } from "@/lib/mutations";
import type { WorkspaceState } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import { openPasswordForm } from "@/features/sheet/forms";

const TABS = [
  ["/admin", "Team members"],
  ["/admin/posts", "Posts"],
  ["/admin/types", "Types"],
  ["/admin/access", "Access"],
  ["/admin/activity", "Activity"],
  ["/admin/import", "Import / export"],
  ["/admin/settings", "Settings"],
] as const;

/** The admin dashboard: same header as the weekly page, sections as tabs. */
export function AdminShell({
  initial,
  children,
}: {
  initial: WorkspaceState;
  children: React.ReactNode;
}) {
  const state = useWorkspace(initial);
  const path = usePathname();
  useMenuDismiss();
  return (
    <>
      <div className="sheet admin-shell">
        <header>
          <h1 className="brand">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload to the weekly sheet. */}
            <a className="brand-link" href="/" title="Back to weekly tasks">
              <Logo />
              <span>TaskBoard</span>
            </a>
            <small className="admin-badge">Admin</small>
          </h1>
          <span className="spacer"></span>
          <ThemeToggle />
          <Link className="button" id="admin-return" href="/">
            ← Return
          </Link>
          {state.passwordLogin && (
            <details className="more">
              <summary aria-label="More options">···</summary>
              <div className="menu">
                <button type="button" onClick={openPasswordForm}>
                  Change password
                </button>
              </div>
            </details>
          )}
          <button id="logout" type="button" onClick={signOut}>
            Sign out
          </button>
        </header>
        <nav className="tabs" aria-label="Admin sections">
          {TABS.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className={`tab ${path === href ? "active" : ""}`}
              aria-current={path === href ? "page" : "false"}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </>
  );
}
