"use client";

import { Suspense, useState, type ReactNode } from "react";
import { Copilot } from "./Copilot";

// Docked copilot column on wide screens; a button + slide-in drawer below that width.
export function WithCopilot({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="2xl:grid 2xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:gap-10">
      <div className="min-w-0">{children}</div>
      <aside className="hidden 2xl:block">
        <div className="sticky top-20 h-[calc(100dvh-6.5rem)] overflow-hidden rounded-lg border border-line bg-surface shadow-float">
          <Suspense><Copilot /></Suspense>
        </div>
      </aside>

      <button onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-30 h-11 rounded-full bg-ink px-5 text-sm font-medium text-white shadow-float transition-transform hover:-translate-y-0.5 2xl:hidden">
        Ask the copilot
      </button>
      {/* inert while closed: the off-screen drawer must not take keyboard focus */}
      <div className={`fixed inset-0 z-40 2xl:hidden ${open ? "" : "pointer-events-none"}`} aria-hidden={!open} inert={!open}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
        <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-ink/20 transition-opacity ${open ? "opacity-100" : "opacity-0"}`} />
        <div role="dialog" aria-label="Copilot" aria-modal="true"
          className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface shadow-float transition-transform duration-200 ${open ? "translate-x-0" : "translate-x-full"}`}>
          {open && <Suspense><Copilot onClose={() => setOpen(false)} /></Suspense>}
        </div>
      </div>
    </div>
  );
}
