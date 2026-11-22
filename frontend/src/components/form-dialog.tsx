"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { closeDialog } from "@/lib/dialogs";

export type FormValues = Record<string, string>;

/** Title, fields, Cancel and a primary button. `onSubmit` resolves true to
 *  close the dialog. */
export function FormDialog({
  title,
  children,
  onSubmit,
  submitLabel = "Save",
  leading,
}: {
  title: ReactNode;
  children?: ReactNode;
  onSubmit: (values: FormValues) => boolean | Promise<boolean>;
  submitLabel?: string;
  leading?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(
      new FormData(e.currentTarget),
    ) as FormValues;
    setBusy(true);
    try {
      if (await onSubmit(values)) closeDialog();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>{title}</h2>
      <form onSubmit={submit}>
        {children}
        <div className="actions">
          {leading}
          <button type="button" id="cancel" onClick={closeDialog}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {submitLabel}
          </button>
        </div>
        <p className="error" role="alert"></p>
      </form>
    </>
  );
}
