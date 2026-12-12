import type { ReactNode } from "react";
import "./components.css";

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="am-panel" aria-label={title}>
      <h2 className="am-panel__title">{title}</h2>
      {children}
    </section>
  );
}
