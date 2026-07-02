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
          <a className="text-action brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
            Blog
          </a>
          <a className="text-action brand-nav-link" href="#" onClick={(e) => e.preventDefault()}>
            Dashboard
          </a>
        </div>
      </nav>

      <div className="dev-toolbar" aria-label="Developer view controls">
        <button
          aria-pressed={viewMode === "consumer"}
          className={`text-action view-toggle-btn${viewMode === "consumer" ? " active" : ""}`}
          onClick={() => setViewMode("consumer")}
          type="button"
        >
          consumer
        </button>
        <span className="view-toggle-sep" aria-hidden="true">·</span>
        <button
          aria-pressed={viewMode === "dev"}
          className={`text-action view-toggle-btn${viewMode === "dev" ? " active" : ""}`}
          onClick={() => setViewMode("dev")}
          type="button"
        >
          dev
        </button>
      </div>
    </header>
  );
}
