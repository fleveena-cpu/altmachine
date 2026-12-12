import "./components.css";

export type StatusTone = "ok" | "warning" | "danger" | "neutral";

const SYMBOL: Record<StatusTone, string> = { ok: "✓", warning: "!", danger: "✕", neutral: "•" };

/** Status never relies on colour alone: it always shows a symbol and a text label. */
export function StatusBadge({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className={`am-badge am-badge--${tone}`}>
      <span aria-hidden="true">{SYMBOL[tone]}</span> {label}
    </span>
  );
}
