import type { ReactNode } from "react";
import "./components.css";

export interface PageShellProps {
  title: string;
  toolbar?: ReactNode;
  sidebar?: ReactNode;
  children: ReactNode;
  statusBar?: ReactNode;
}

/** The single-window layout: header with toolbar, main canvas area, side panel, status bar. */
export function PageShell({ title, toolbar, sidebar, children, statusBar }: PageShellProps) {
  return (
    <div className="am-shell">
      <header className="am-shell__header">
        <h1 className="am-shell__title">{title}</h1>
        {toolbar ? <div className="am-shell__toolbar">{toolbar}</div> : null}
      </header>
      <main className="am-shell__main">{children}</main>
      {sidebar ? (
        <aside className="am-shell__sidebar" aria-label="Panels">
          {sidebar}
        </aside>
      ) : null}
      {statusBar ? (
        <footer className="am-shell__status" role="status">
          {statusBar}
        </footer>
      ) : null}
    </div>
  );
}
