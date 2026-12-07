import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { useApp } from "../../context/AppContext";

/**
 * Real <a href> navigation link supporting native Cmd/Ctrl+Click, middle-click open-in-new-tab,
 * hover URL previews, and SPA routing on normal left-click.
 */
export function AppLink({
  to,
  children,
  onClick,
  ...rest
}: {
  to: string;
  children: React.ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const { navigate, resolveHref } = useApp();
  const href = resolveHref(to);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
