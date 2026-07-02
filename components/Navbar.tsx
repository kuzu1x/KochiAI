import type { ViewMode } from "@/app/lib/chatTypes";

interface NavbarProps {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
}

export default function Navbar({ viewMode, setViewMode }: NavbarProps) {
  return (
    <header className="app-header">
      <nav className="brand-navbar" aria-label="Ask Kochi">
        <a className="brand-logo" href="/" aria-label="Ask Kochi home">
          <img alt="Ask Kochi" src="/askkochilogo.png?v=ko19-logo-mask" />
        </a>
        <div className="brand-nav-links">
          <a className="brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
            Blog
          </a>
          <a className="brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
            Dashboard
          </a>
        </div>
      </nav>

      <div className="dev-toolbar" aria-label="Developer view controls">
        <div className="view-toggle" role="group" aria-label="View mode">
          <button
            aria-pressed={viewMode === "consumer"}
            className={viewMode === "consumer" ? "active" : ""}
            onClick={() => setViewMode("consumer")}
            type="button"
          >
            Consumer
          </button>
          <button
            aria-pressed={viewMode === "dev"}
            className={viewMode === "dev" ? "active" : ""}
            onClick={() => setViewMode("dev")}
            type="button"
          >
            Dev
          </button>
        </div>
      </div>
    </header>
  );
}
