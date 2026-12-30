import React from "react";

export type AppNavTab = "overview" | "bloggers" | "search";

interface Props {
  active: AppNavTab;
  onSelect: (tab: AppNavTab) => void;
}

export const BottomNav: React.FC<Props> = ({ active, onSelect }) => {
  return (
    <nav className="jg-bottom-nav" aria-label="主导航" data-testid="bottom-nav">
      <button
        type="button"
        className={`jg-nav-btn${active === "overview" ? " active" : ""}`}
        aria-current={active === "overview" ? "page" : undefined}
        data-testid="nav-overview"
        onClick={() => onSelect("overview")}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" />
        </svg>
        <span>总览</span>
      </button>

      <button
        type="button"
        className={`jg-nav-btn${active === "bloggers" ? " active" : ""}`}
        aria-current={active === "bloggers" ? "page" : undefined}
        data-testid="nav-bloggers"
        onClick={() => onSelect("bloggers")}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <span>博主</span>
      </button>

      <button
        type="button"
        className={`jg-nav-btn${active === "search" ? " active" : ""}`}
        aria-label="搜索"
        aria-current={active === "search" ? "page" : undefined}
        data-testid="nav-search"
        onClick={() => onSelect("search")}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7.5" />
          <line x1="20" y1="20" x2="16.4" y2="16.4" />
        </svg>
        <span>搜索</span>
      </button>
    </nav>
  );
};
