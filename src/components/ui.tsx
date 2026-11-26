import { useEffect, type ReactNode } from "react";
import { X, Loader2, Inbox } from "lucide-react";
import { avatarGradient, levelFromXp } from "../../shared/constants";

export function Avatar({
  avatar,
  name,
  size = 40,
  online,
  className = "",
}: {
  avatar: string;
  name: string;
  size?: number;
  online?: boolean;
  className?: string;
}) {
  const [from, to] = avatarGradient(avatar);
  const initials = (name || "?").replace(/^PV-/, "").slice(0, 2).toUpperCase();
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      <div
        className="flex h-full w-full items-center justify-center rounded-full font-display font-bold text-white"
        style={{
          background: `linear-gradient(140deg, ${from}, ${to})`,
          fontSize: size * 0.36,
          boxShadow: `0 6px 18px -8px ${from}`,
        }}
      >
        {initials}
      </div>
      {online != null && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-2 ${online ? "pulse-dot" : ""}`}
          style={{
            width: Math.max(9, size * 0.26),
            height: Math.max(9, size * 0.26),
            background: online ? "var(--success)" : "var(--muted)",
            borderColor: "var(--bg)",
          }}
        />
      )}
    </div>
  );
}

export function Spinner({ size = 18, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 muted text-sm">
      <Spinner /> {label}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div
        className={`animate-pop relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border p-5 sm:rounded-3xl ${
          wide ? "sm:max-w-2xl" : "sm:max-w-md"
        }`}
        style={{ background: "var(--surface-strong)", borderColor: "var(--border-strong)" }}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="btn btn-ghost !p-2" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Progress({ value, max = 100, accent = "var(--accent)" }: { value: number; max?: number; accent?: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${accent}, var(--accent-2))` }}
      />
    </div>
  );
}

export function XpBar({ xp, level }: { xp: number; level: number }) {
  const current = Math.pow(level - 1, 2) * 100;
  const next = Math.pow(level, 2) * 100;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] muted">
        <span>Level {level}</span>
        <span>
          {xp - current}/{next - current} XP
        </span>
      </div>
      <Progress value={xp - current} max={next - current} />
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl p-1" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className="rounded-lg px-3 py-1.5 text-xs font-semibold transition"
          style={
            value === opt.value
              ? { background: "var(--accent)", color: "#fff" }
              : { color: "var(--muted)" }
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="mb-1 opacity-40">{icon ?? <Inbox size={28} />}</div>
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-xs text-sm muted">{hint}</p>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: ReactNode;
  note?: string;
  accent?: string;
}) {
  return (
    <div className="card card-pad">
      <p className="stat-label">{label}</p>
      <p className="stat-value mt-1.5" style={accent ? { color: accent } : undefined}>
        {value}
      </p>
      {note && <p className="mt-1 text-xs muted">{note}</p>}
    </div>
  );
}

export function LevelBadge({ xp }: { xp: number }) {
  return (
    <span className="chip" style={{ color: "var(--accent-2)", borderColor: "var(--accent-soft)" }}>
      LV {levelFromXp(xp)}
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-3 text-sm"
      aria-pressed={checked}
    >
      <span
        className="relative h-6 w-11 rounded-full transition"
        style={{ background: checked ? "var(--accent)" : "var(--border-strong)" }}
      >
        <span
          className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all"
          style={{ left: checked ? 22 : 2 }}
        />
      </span>
      {label}
    </button>
  );
}
