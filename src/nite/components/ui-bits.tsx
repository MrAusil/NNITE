import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ribbon / panel controls must never steal focus from the canvas: an object
 * stays selected and a text caret keeps its position while the user clicks
 * commands. Suppressing the default mousedown keeps DOM focus where it is.
 */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/**
 * Container-level variant: only buttons keep focus on the canvas, so inputs
 * inside the same chrome can still be focused normally.
 */
export const keepFocusOnButtons = (e: React.MouseEvent) => {
  if ((e.target as HTMLElement)?.closest("button")) e.preventDefault();
};

export function RibbonGroup({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-full min-w-0 flex-col justify-between border-r border-chrome-border px-2 pt-1", className)}>
      <div className="flex flex-1 items-start gap-0.5">{children}</div>
      <div className="pt-0.5 pb-1 text-center text-[10px] leading-none text-ribbon-group-label">
        {label}
      </div>
    </div>
  );
}

export function RBtn({
  icon,
  label,
  onClick,
  big,
  active,
  disabled,
  title,
}: {
  icon?: ReactNode;
  label: string;
  onClick?: () => void;
  big?: boolean;
  active?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={onClick}

      className={cn(
        "flex select-none items-center rounded-[3px] text-[11px] transition-colors",
        "hover:bg-chrome-hover active:bg-chrome-active disabled:pointer-events-none disabled:opacity-40",
        active && "bg-brand-subtle text-brand",
        big
          ? "h-[52px] w-[58px] flex-col justify-center gap-1 px-1 text-center leading-tight"
          : "h-[22px] gap-1.5 px-1.5",
      )}
    >
      {icon}
      <span className={cn(big && "line-clamp-2")}>{label}</span>
    </button>
  );
}

export function IconBtn({
  icon,
  onClick,
  active,
  title,
  disabled,
}: {
  icon: ReactNode;
  onClick?: () => void;
  active?: boolean;
  title: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={onClick}
      className={cn(
        "flex h-[26px] w-[26px] items-center justify-center rounded-[3px] transition-colors",
        "hover:bg-chrome-hover active:bg-chrome-active disabled:pointer-events-none disabled:opacity-40",
        active && "bg-brand-subtle text-brand",
      )}
    >
      {icon}
    </button>
  );
}

export function VStack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-0.5">{children}</div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-2 py-[3px]">
      <span className="w-[74px] shrink-0 truncate text-[11px] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

/**
 * Keeps a local draft while the field has focus so that live canvas updates
 * (which flow straight back into `value`) can never reset the caret, reorder
 * digits, or drop a keystroke mid-typing.
 */
function useDraft(value: string | number) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);
  return {
    draft,
    setDraft,
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      setDraft(String(value));
    },
  };
}

export function TextInput({
  value,
  onChange,
  type = "text",
  className,
  min,
  max,
  step,
}: {
  value: string | number;
  onChange: (v: string) => void;
  type?: string;
  className?: string;
  min?: number;
  max?: number;
  step?: number;
}) {
  const { draft, setDraft, onFocus, onBlur } = useDraft(value);
  return (
    <input
      type={type}
      value={draft}
      min={min}
      max={max}
      step={step}
      onFocus={onFocus}
      onBlur={onBlur}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value.trim() !== "") onChange(e.target.value);
      }}
      className={cn(
        "h-[24px] w-full min-w-0 rounded-[3px] border border-chrome-border bg-background px-1.5 text-[11px]",
        "outline-none focus:border-brand focus:ring-1 focus:ring-brand/30",
        className,
      )}
    />
  );
}

export function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { draft, setDraft, onFocus, onBlur } = useDraft(value);
  return (
    <div className="flex h-[24px] w-full items-center gap-1 rounded-[3px] border border-chrome-border bg-background px-1">
      <input
        type="color"
        value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="h-[16px] w-[22px] cursor-pointer border-0 bg-transparent p-0"
      />
      <input
        value={draft}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(e) => {
          setDraft(e.target.value);
          if (/^#[0-9a-f]{3,8}$/i.test(e.target.value)) onChange(e.target.value);
        }}
        className="w-full min-w-0 bg-transparent text-[11px] outline-none"
      />
    </div>
  );
}


export function Select({
  value,
  onChange,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-[24px] w-full min-w-0 rounded-[3px] border border-chrome-border bg-background px-1 text-[11px]",
        "outline-none focus:border-brand",
        className,
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-b border-chrome-border px-2.5 py-2">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-ribbon-group-label">
        {title}
      </div>
      {children}
    </div>
  );
}
