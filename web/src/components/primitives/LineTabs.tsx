import React from "react";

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
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#e2e5ec]">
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
              className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap py-2.5 text-[13.5px] transition-colors cursor-pointer ${
                isActive
                  ? "font-semibold text-[#18181d] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-t-full after:bg-[#0b5cff]"
                  : "font-medium text-[#5e6370] hover:text-[#18181d]"
              }`}
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span
                  className={`num inline-flex h-[18px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-medium leading-none ring-1 ring-inset ${
                    isActive
                      ? "bg-[#eef4ff] text-[#0b5cff] ring-[#cfe0ff]"
                      : "bg-[#f3f4f6] text-[#555b69] ring-[#e2e5ec]"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2 pb-2">{right}</div>}
    </div>
  );
}
