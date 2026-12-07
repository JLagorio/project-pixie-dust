import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { registerEscapeHandler } from "../../lib/escape-stack";

export interface RowActionItem {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export function RowActionsMenu({
  items,
  ariaLabel = "Row actions",
}: {
  items: RowActionItem[];
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const el = btnRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const menuW = 176;
      const left = Math.max(8, Math.min(r.right - menuW, window.innerWidth - menuW - 8));
      const estH = items.length * 34 + 12;
      const top =
        window.innerHeight - r.bottom < estH + 12 && r.top > estH + 12
          ? Math.max(8, r.top - estH - 4)
          : r.bottom + 4;
      setPos({ top, left });
    };
    update();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    const unsub = registerEscapeHandler(() => {
      setOpen(false);
      btnRef.current?.focus();
    });
    return () => {
      unsub();
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, items.length]);

  if (items.length === 0) return null;

  return (
    <div className="inline-flex items-center justify-end" data-no-row-click="true">
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-grid h-7 w-7 place-items-center rounded-md transition hover:bg-[#ebedf0] hover:text-[#1f2128] cursor-pointer ${
          open
            ? "bg-[#ebedf0] text-[#1f2128]"
            : "text-[#9aa0ae] group-hover/row:text-[#353a46]"
        }`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onMouseDown={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, width: 176 }}
            className="fixed z-[85] rounded-xl border border-[#e3e5e9] bg-white p-1 shadow-[0_0_0_1px_rgb(31_33_40/0.04),0_12px_28px_-8px_rgb(31_33_40/0.16)]"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors cursor-pointer ${
                  item.danger
                    ? "text-[#c43230] hover:bg-[#fef0ee]"
                    : "text-[#1f2128] hover:bg-[#f4f5f7]"
                }`}
              >
                {item.icon && <span className="shrink-0 opacity-75">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
