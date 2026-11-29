"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { HISTORY_END, HISTORY_START } from "@/lib/metrics";
import { resolveAsOf } from "@/lib/as-of";

const TABS = [
  { href: "/", label: "Overview" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "/planner", label: "Planner" },
  { href: "/tasks", label: "Tasks" },
  { href: "/data", label: "Data and rules" },
  { href: "/copilot", label: "Copilot" },
];

export function TopBar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [pending, start] = useTransition();
  const asOf = resolveAsOf(params.get("asOf") ?? undefined);
  const qs = asOf === HISTORY_END ? "" : `?asOf=${asOf}`;

  function setAsOf(v: string) {
    if (!v) return;
    const next = new URLSearchParams(params);
    next.set("asOf", resolveAsOf(v));
    start(() => router.push(`${pathname}?${next}`, { scroll: false }));
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] 2xl:max-w-[1760px] flex-wrap items-center gap-x-8 gap-y-2 px-4 pt-3 sm:px-8 lg:h-14 lg:flex-nowrap lg:pt-0">
        <Link href={`/${qs}`} className="flex shrink-0 items-baseline gap-2">
          <span className="text-base font-semibold tracking-tight">CampusFest</span>
          <span className="text-sm text-ink-3">Growth Center</span>
        </Link>

        <label className="ml-auto flex items-center gap-2 text-sm text-ink-3 lg:order-last">
          <span className="hidden sm:inline">Showing data as of</span>
          <span className="sm:hidden">As of</span>
          <input
            type="date"
            value={asOf}
            min={HISTORY_START}
            max={HISTORY_END}
            onChange={(e) => setAsOf(e.target.value)}
            aria-busy={pending}
            className={`num h-8 rounded-sm border border-line bg-surface px-2 text-sm text-ink transition-colors hover:border-ink-4 ${pending ? "opacity-60" : ""}`}
          />
        </label>

        <nav aria-label="Sections" className="-mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:w-auto lg:px-0">
          <ul className="flex gap-6 whitespace-nowrap">
            {TABS.map((t) => {
              const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
              return (
                <li key={t.href}>
                  <Link
                    href={`${t.href}${qs}`}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex h-11 items-center text-sm transition-colors lg:h-14 ${
                      active ? "font-medium text-ink" : "text-ink-3 hover:text-ink"
                    }`}
                  >
                    {t.label}
                    {active && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-ink" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}
