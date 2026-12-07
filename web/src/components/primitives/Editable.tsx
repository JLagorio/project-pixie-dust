import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Loader2, Pencil } from "lucide-react";
import { cn } from "cn";
import { registerEscapeHandler } from "../../lib/escape-stack";
import { DatePicker } from "./DatePicker";
import { Select, type SelectOption } from "./Select";

type SaveState = "idle" | "saving" | "saved" | "error";

function SaveBadge({ state, error }: { state: SaveState; error?: string | null }) {
  if (state === "saving") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        Saving…
      </span>
    );
  }
  if (state === "saved") {
    return (
      <span
        data-inline-saved="true"
        className="inline-flex items-center gap-1 rounded-full bg-success-soft px-1.5 py-0.5 text-[11px] font-medium text-success"
      >
        <Check className="h-2.5 w-2.5" />
        Saved
      </span>
    );
  }
  if (state === "error") {
    return (
      <span
        title={error || "Save failed"}
        className="inline-flex items-center rounded-full bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger"
      >
        {error || "Save failed"}
      </span>
    );
  }
  return null;
}

function useInlineSave<T>(
  value: T,
  onSave: (next: T) => Promise<void> | void,
) {
  const [optimistic, setOptimistic] = useState<T>(value);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const latestRef = useRef<T>(value);

  useEffect(() => {
    latestRef.current = value;
    setOptimistic(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const commit = async (next: T) => {
    if (Object.is(next, latestRef.current)) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const prev = optimistic;
    setOptimistic(next);
    setState("saving");
    setError(null);
    try {
      await onSave(next);
      latestRef.current = next;
      setState("saved");
      timerRef.current = window.setTimeout(() => {
        setState("idle");
      }, 1600);
    } catch (e) {
      setOptimistic(prev);
      setState("error");
      setError(e instanceof Error ? e.message : "Failed to save");
    }
  };

  return { optimistic, state, error, commit };
}

export interface EditableTextProps {
  value: string;
  onSave: (next: string) => Promise<void> | void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
  displayClassName?: string;
  mono?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  allowEmpty?: boolean;
}

export function EditableText({
  value,
  onSave,
  placeholder = "Click to edit…",
  ariaLabel,
  className = "",
  inputClassName = "",
  displayClassName = "",
  mono = false,
  emptyLabel,
  disabled = false,
  allowEmpty = true,
}: EditableTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(false);
  const { optimistic, state, error, commit } = useInlineSave(value, onSave);

  useEffect(() => {
    if (!editing) setDraft(optimistic);
  }, [optimistic, editing]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    return registerEscapeHandler(() => {
      cancelRef.current = true;
      setDraft(optimistic);
      setEditing(false);
      requestAnimationFrame(() => btnRef.current?.focus());
    });
  }, [editing, optimistic]);

  const finish = async () => {
    if (cancelRef.current) {
      cancelRef.current = false;
      setDraft(optimistic);
      setEditing(false);
      requestAnimationFrame(() => btnRef.current?.focus());
      return;
    }
    const trimmed = draft.trim();
    setEditing(false);
    if (!allowEmpty && trimmed === "") {
      setDraft(optimistic);
      setValidationMsg("Value cannot be empty");
      window.setTimeout(() => setValidationMsg(null), 2200);
      requestAnimationFrame(() => btnRef.current?.focus());
      return;
    }
    if (trimmed !== optimistic) {
      await commit(trimmed);
    }
    requestAnimationFrame(() => btnRef.current?.focus());
  };

  if (editing && !disabled) {
    return (
      <div
        className={cn("inline-flex max-w-full items-center gap-1.5", className)}
        data-no-row-click="true"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="text"
          aria-label={ariaLabel || placeholder}
          data-inline-editor="text"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void finish()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void finish();
            }
          }}
          className={cn(
            "min-w-[140px] w-full rounded-md border border-ring bg-background px-2 py-1 text-[13px] font-medium text-foreground ring-2 ring-ring/20 focus:outline-none",
            mono && "font-mono",
            inputClassName,
          )}
        />
      </div>
    );
  }

  return (
    <div
      className={cn("group/edit inline-flex max-w-full items-center gap-1.5", className)}
      data-no-row-click="true"
    >
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || `Edit ${placeholder}`}
        data-inline-display="text"
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          cancelRef.current = false;
          setValidationMsg(null);
          setDraft(optimistic);
          setEditing(true);
        }}
        className={cn(
          "inline-flex max-w-full items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-left transition-colors",
          disabled
            ? "cursor-default"
            : "cursor-pointer hover:border-border hover:bg-muted focus:border-ring focus:outline-none",
          mono && "font-mono",
          displayClassName,
        )}
      >
        {optimistic ? (
          <span className="truncate">{optimistic}</span>
        ) : (
          <span className="truncate font-normal text-muted-foreground">
            {emptyLabel || placeholder}
          </span>
        )}
        {!disabled && (
          <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/edit:opacity-100 group-focus-within/edit:opacity-100" />
        )}
      </button>
      <SaveBadge state={validationMsg ? "error" : state} error={validationMsg || error} />
    </div>
  );
}

export interface EditableProseProps {
  value: string;
  onSave: (next: string) => Promise<void> | void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  rows?: number;
  disabled?: boolean;
  emptyLabel?: string;
}

export function EditableProse({
  value,
  onSave,
  placeholder = "Click to add narrative…",
  ariaLabel,
  className = "",
  rows = 4,
  disabled = false,
  emptyLabel,
}: EditableProseProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(false);
  const { optimistic, state, error, commit } = useInlineSave(value, onSave);

  useEffect(() => {
    if (!editing) setDraft(optimistic);
  }, [optimistic, editing]);

  useEffect(() => {
    if (!editing) return;
    if (areaRef.current) {
      const el = areaRef.current;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
    return registerEscapeHandler(() => {
      cancelRef.current = true;
      setDraft(optimistic);
      setEditing(false);
      requestAnimationFrame(() => boxRef.current?.focus());
    });
  }, [editing, optimistic]);

  const finish = async () => {
    if (cancelRef.current) {
      cancelRef.current = false;
      setDraft(optimistic);
      setEditing(false);
      requestAnimationFrame(() => boxRef.current?.focus());
      return;
    }
    const next = draft.trimEnd();
    setEditing(false);
    if (next !== optimistic) {
      await commit(next);
    }
    requestAnimationFrame(() => boxRef.current?.focus());
  };

  if (editing && !disabled) {
    return (
      <div
        className={cn("space-y-1.5", className)}
        data-no-row-click="true"
        onClick={(e) => e.stopPropagation()}
      >
        <textarea
          ref={areaRef}
          rows={rows}
          aria-label={ariaLabel || placeholder}
          data-inline-editor="prose"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void finish()}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              void finish();
            }
          }}
          className="w-full rounded-[10px] border border-ring bg-background px-3 py-2 text-sm leading-6 text-foreground ring-2 ring-ring/20 focus:outline-none"
        />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Auto-saves on blur · ⌘+Enter to finish · Esc to cancel</span>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("group/prose space-y-1", className)} data-no-row-click="true">
      <div
        ref={boxRef}
        role={disabled ? undefined : "button"}
        tabIndex={disabled ? undefined : 0}
        aria-label={ariaLabel || `Edit ${placeholder}`}
        data-inline-display="prose"
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          cancelRef.current = false;
          setDraft(optimistic);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            cancelRef.current = false;
            setDraft(optimistic);
            setEditing(true);
          }
        }}
        className={cn(
          "relative rounded-[10px] border px-3 py-2.5 text-sm leading-6 transition-colors",
          disabled
            ? "border-border bg-muted/40 text-foreground"
            : "cursor-pointer border-transparent bg-muted/50 text-foreground hover:border-border hover:bg-background focus:border-ring focus:outline-none",
        )}
      >
        {optimistic ? (
          <p className="whitespace-pre-wrap pr-6 text-foreground">{optimistic}</p>
        ) : (
          <p className="pr-6 text-muted-foreground">{emptyLabel || placeholder}</p>
        )}
        {!disabled && (
          <span className="pointer-events-none absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground opacity-0 shadow-xs ring-1 ring-inset ring-border transition-opacity group-hover/prose:opacity-100 group-focus-within/prose:opacity-100">
            <Pencil className="h-2.5 w-2.5" />
            Edit
          </span>
        )}
      </div>
      <div className="flex min-h-[18px] items-center justify-end">
        <SaveBadge state={state} error={error} />
      </div>
    </div>
  );
}

export interface EditableSelectProps {
  value: string;
  options: SelectOption[];
  onSave: (next: string) => Promise<void> | void;
  placeholder?: string;
  ariaLabel?: string;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
  renderValue?: (selected: SelectOption | undefined) => ReactNode;
}

export function EditableSelect({
  value,
  options,
  onSave,
  placeholder = "Choose…",
  ariaLabel,
  searchable,
  disabled = false,
  className = "",
  renderValue,
}: EditableSelectProps) {
  const { optimistic, state, error, commit } = useInlineSave(value, onSave);

  return (
    <div className={cn("inline-flex max-w-full items-center gap-1.5", className)}>
      <Select
        variant="inline"
        value={optimistic}
        options={options}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        searchable={searchable}
        disabled={disabled}
        renderValue={renderValue}
        onChange={(next) => void commit(next)}
      />
      <SaveBadge state={state} error={error} />
    </div>
  );
}

export interface EditableDateProps {
  value: string;
  onSave: (isoDate: string) => Promise<void> | void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function EditableDate({
  value,
  onSave,
  placeholder = "Set date…",
  ariaLabel,
  className = "",
}: EditableDateProps) {
  const { optimistic, state, error, commit } = useInlineSave(value, onSave);

  return (
    <div className={cn("inline-flex max-w-full items-center gap-1.5", className)}>
      <DatePicker
        variant="inline"
        value={optimistic}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        onChange={(iso) => void commit(iso)}
      />
      <SaveBadge state={state} error={error} />
    </div>
  );
}

export interface EditableNumberProps {
  value: number;
  onSave: (next: number) => Promise<void> | void;
  min?: number;
  max?: number;
  suffix?: string;
  ariaLabel?: string;
  className?: string;
}

export function EditableNumber({
  value,
  onSave,
  min = 0,
  max = 99999,
  suffix,
  ariaLabel,
  className = "",
}: EditableNumberProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(false);
  const { optimistic, state, error, commit } = useInlineSave(value, onSave);

  useEffect(() => {
    if (!editing) setDraft(String(optimistic));
  }, [optimistic, editing]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.select();
    return registerEscapeHandler(() => {
      cancelRef.current = true;
      setDraft(String(optimistic));
      setEditing(false);
      requestAnimationFrame(() => btnRef.current?.focus());
    });
  }, [editing, optimistic]);

  const finish = async () => {
    if (cancelRef.current) {
      cancelRef.current = false;
      setDraft(String(optimistic));
      setEditing(false);
      requestAnimationFrame(() => btnRef.current?.focus());
      return;
    }
    setEditing(false);
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(optimistic));
      requestAnimationFrame(() => btnRef.current?.focus());
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    if (clamped !== optimistic) {
      await commit(clamped);
    }
    requestAnimationFrame(() => btnRef.current?.focus());
  };

  if (editing) {
    return (
      <div
        className={cn("inline-flex items-center gap-1.5", className)}
        data-no-row-click="true"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="number"
          min={min}
          max={max}
          aria-label={ariaLabel || "Numeric value"}
          data-inline-editor="number"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void finish()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void finish();
            }
          }}
          className="w-24 rounded-md border border-ring bg-background px-2 py-1 text-[13px] font-semibold tabular-nums text-foreground focus:outline-none"
        />
        {suffix && <span className="text-xs text-muted-foreground">{suffix}</span>}
      </div>
    );
  }

  return (
    <div className={cn("group/num inline-flex items-center gap-1.5", className)} data-no-row-click="true">
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel || "Edit number"}
        data-inline-display="number"
        onClick={(e) => {
          e.stopPropagation();
          cancelRef.current = false;
          setDraft(String(optimistic));
          setEditing(true);
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-[13px] font-semibold tabular-nums text-foreground transition-colors hover:border-border hover:bg-muted focus:border-ring focus:outline-none"
      >
        <span>{optimistic}</span>
        {suffix && <span className="font-normal text-muted-foreground">{suffix}</span>}
        <Pencil className="h-3 w-3 text-muted-foreground opacity-0 transition-opacity group-hover/num:opacity-100 group-focus-within/num:opacity-100" />
      </button>
      <SaveBadge state={state} error={error} />
    </div>
  );
}

export interface EditableSwitchProps {
  checked: boolean;
  onSave: (next: boolean) => Promise<void> | void;
  onLabel?: string;
  offLabel?: string;
  ariaLabel?: string;
}

export function EditableSwitch({
  checked,
  onSave,
  onLabel = "Enabled",
  offLabel = "Disabled",
  ariaLabel,
}: EditableSwitchProps) {
  const { optimistic, state, error, commit } = useInlineSave(checked, onSave);

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={optimistic}
        aria-label={ariaLabel || (optimistic ? onLabel : offLabel)}
        onClick={() => void commit(!optimistic)}
        className={cn(
          "inline-flex h-7 cursor-pointer items-center gap-2 rounded-full px-2.5 text-xs font-medium ring-1 ring-inset transition-colors",
          optimistic
            ? "bg-success-soft text-success ring-success-border hover:bg-success-soft/80"
            : "bg-muted text-muted-foreground ring-border hover:bg-accent",
        )}
      >
        <span
          className={cn(
            "h-2 w-2 rounded-full",
            optimistic ? "bg-success" : "bg-muted-foreground",
          )}
        />
        {optimistic ? onLabel : offLabel}
      </button>
      <SaveBadge state={state} error={error} />
    </div>
  );
}
