"use client";

// A page failed to load (for example the database is unreachable). Say so plainly and offer a retry.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-xl rounded-lg border border-line bg-surface p-6">
      <h1 className="text-lg font-semibold">This page could not load its data</h1>
      <p className="mt-2 text-sm text-ink-2">
        The numbers are read live from the database. If it is waking up (free Supabase projects pause when idle), wait a few seconds and retry.
      </p>
      {error.digest && <p className="mt-2 text-xs text-ink-3">Reference: {error.digest}</p>}
      <button onClick={reset} className="mt-4 h-9 rounded-sm bg-ink px-4 text-sm font-medium text-white hover:opacity-85">Try again</button>
    </div>
  );
}
