"use client";

import { useEffect, useRef } from "react";
import { closeDialog, useDialogContent } from "@/lib/dialogs";

/** The page's single modal. Content opened with openDialog() renders here. */
export function DialogHost() {
  const { content, version } = useDialogContent();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (content && !dialog.open) dialog.showModal();
    if (!content && dialog.open) dialog.close();
  }, [content, version]);
  return (
    <dialog id="modal" ref={ref} onClose={() => closeDialog()}>
      {content ? <DialogBody key={version}>{content}</DialogBody> : null}
    </dialog>
  );
}

function DialogBody({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
