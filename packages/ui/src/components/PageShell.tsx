import type { ReactNode } from "react";
import "./components.css";

export interface PageShellProps {
  title: string;
  toolbar?: ReactNode;
  sidebar?: ReactNode;
  /** When `sidebar` is given but has nothing to show right now, set this to `false` to collapse
   * the column to zero width and take it out of the accessibility tree — without unmounting
   * `sidebar`'s contents. A caller whose sidebar content holds state that must survive being
   * hidden (a live connection, an in-progress job) relies on this: unmounting on every close
   * would lose that state. Defaults to `true` so existing callers are unaffected. */
  sidebarVisible?: boolean;
  children: ReactNode;
  statusBar?: ReactNode;
}

/** The single-window layout: header with toolbar, main canvas area, side panel, status bar. */
export function PageShell({
  title,
  toolbar,
  sidebar,
  sidebarVisible = true,
  children,
  statusBar,
}: PageShellProps) {
  return (
    <div className={`am-shell${sidebarVisible ? "" : " am-shell--sidebar-collapsed"}`}>
      <header className="am-shell__header">
        <h1 className="am-shell__title">{title}</h1>
        {toolbar ? <div className="am-shell__toolbar">{toolbar}</div> : null}
      </header>
      <main className="am-shell__main">{children}</main>
      {sidebar ? (
        <aside className="am-shell__sidebar" aria-label="Panels" inert={!sidebarVisible}>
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
