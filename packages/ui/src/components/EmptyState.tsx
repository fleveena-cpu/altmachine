import type { ReactNode } from "react";
import "./components.css";

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <section className="am-empty" aria-label={title}>
      <h2 className="am-empty__title">{title}</h2>
      {body ? <p className="am-empty__body">{body}</p> : null}
      {action}
    </section>
  );
}
