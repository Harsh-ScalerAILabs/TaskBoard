"use client";

export default function Error({ reset }: { reset: () => void }) {
  return (
    <main className="sheet">
      <div className="empty">
        <p>TaskBoard could not load this page.</p>
        <button onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
