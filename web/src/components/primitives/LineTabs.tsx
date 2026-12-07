import React from "react";
import { Badge } from "@/components/ui/badge";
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
}: {
  tabs: ReadonlyArray<LineTabItem<T>>;
  active: T;
  onChange: (id: T) => void;
  right?: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border">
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
                "relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap py-2.5 text-[13.5px] transition-colors cursor-pointer",
                isActive
                  ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-t-full after:bg-primary"
                  : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <Badge
                  variant="secondary"
                  className={cn(
                    "num h-[18px] min-w-[20px] px-1.5 text-[11px] font-medium leading-none",
                    isActive
                      ? "bg-primary-soft text-primary border-info-border"
                      : "bg-muted text-muted-foreground border-border",
                  )}
                >
                  {t.count}
                </Badge>
              )}
            </button>
          );
        })}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2 pb-2">{right}</div>}
    </div>
  );
}
