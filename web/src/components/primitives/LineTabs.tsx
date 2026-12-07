import React from "react";
import { cn } from "cn";

export interface LineTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number | string;
}

export function LineTabs<T extends string>({
  tabs,
  active,
  onChange,
  right,
  ariaLabel = "Sections",
  surface: _surface,
}: {
  tabs: ReadonlyArray<LineTabItem<T>>;
  active: T;
  onChange: (id: T) => void;
  right?: React.ReactNode;
  ariaLabel?: string;
  surface?: "canvas" | "card";
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex items-center gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => onChange(t.id)}
              className={cn(
                "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap py-2.5 text-[14px] transition-colors cursor-pointer",
                isActive
                  ? "font-medium text-foreground after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[2px] after:bg-primary"
                  : "font-normal text-[#5f5d68] hover:text-foreground",
              )}
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span className="num rounded-full bg-[#f0eff2] px-2 py-0.5 text-[11.5px] font-medium text-[#51525a]">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2 pb-1.5">{right}</div>}
    </div>
  );
}
