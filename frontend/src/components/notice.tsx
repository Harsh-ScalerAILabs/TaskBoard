"use client";

import { useEffect, useState } from "react";
import { onNotice } from "@/lib/mutations";

/** The status toast at the bottom of the page; hides after 6.5 seconds. */
export function Notice() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onNotice((message) => {
      setText(message);
      clearTimeout(timer);
      timer = setTimeout(() => setText(null), 6500);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, []);
  return (
    <div
      id="notice"
      role="status"
      aria-live="polite"
      style={{ display: text ? "block" : "none" }}
    >
      {text}
    </div>
  );
}
