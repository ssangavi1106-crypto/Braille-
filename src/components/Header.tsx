interface HeaderProps {
  onNewScan: () => void;
}

export function Header({ onNewScan }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#064E3B]/40 bg-gradient-to-r from-[#065F46] via-[#047857] to-[#B45309] animate-gradient-flow text-white shadow-md shadow-emerald-950/15">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        <a
          href="#scanner"
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 transition-transform duration-200 hover:scale-[1.01] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          Braille Speech Recognition
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-white/85"
        >
          <a
            href="#scanner"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Scanner
          </a>
          <a
            href="#history"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Recent Scans
          </a>
          <a
            href="#guide"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            How It Works
          </a>
        </nav>

        <button
          type="button"
          onClick={onNewScan}
          className="min-h-[40px] rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[#047857] shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ECFDF5] active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          New Scan
        </button>
      </div>
    </header>
  );
}
