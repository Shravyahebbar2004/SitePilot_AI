import { Compass, FolderKanban, HelpCircle, LogOut, PlusCircle } from 'lucide-react';

export type ActiveTab = 'intake' | 'projects' | 'help';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  userEmail: string | null;
  projectCount: number;
  onSignOut: () => void;
}

export function Navbar({
  activeTab,
  onSelectTab,
  userEmail,
  projectCount,
  onSignOut,
}: NavbarProps) {
  return (
    <header className="bg-[#0F1E3A] text-white shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-wider uppercase">SitePilot AI</span>
              <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[11px] font-medium text-blue-200">
                Right Click
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Intelligent Website Planning &amp; Client Onboarding
            </p>
          </div>
        </div>

        {userEmail && (
          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('intake')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === 'intake'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              New Intake
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('projects')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === 'projects'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              Projects
              <span className="ml-0.5 rounded-full bg-white/15 px-1.5 py-0.2 text-xs">
                {projectCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('help')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === 'help'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              Help
            </button>

            <div className="mx-1 hidden h-5 w-px bg-white/20 sm:block" aria-hidden="true" />

            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-slate-300 md:inline" title={userEmail}>
                {userEmail}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
