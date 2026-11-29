import type { ReactNode } from "react";

// A takeaway is always built from data by a function in lib/takeaways.ts; basedOn says which numbers.
export type Takeaway = { text: string; basedOn: string };

export function PageHeader({ question, takeaway, aside }: { question: string; takeaway: Takeaway; aside?: ReactNode }) {
  return (
    <header className="mb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="max-w-3xl text-xl font-semibold tracking-[-0.02em] text-ink sm:text-2xl">{question}</h1>
        {aside}
      </div>
      <p className="mt-5 rounded-md bg-accent-wash px-4 py-3 text-base text-accent-ink sm:px-5">
        <span className="font-medium">{takeaway.text}</span>
        <span className="mt-1 block text-xs text-accent-ink">Based on {takeaway.basedOn}</span>
      </p>
    </header>
  );
}

export function Section({ title, shows, children, action }: { title: string; shows: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
          <p className="mt-0.5 text-sm text-ink-3">{shows}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
