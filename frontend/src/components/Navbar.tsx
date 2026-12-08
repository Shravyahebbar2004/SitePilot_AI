import {
  Compass,
  FolderKanban,
  HelpCircle,
  LogIn,
  LogOut,
  PlusCircle,
  UserPlus,
} from 'lucide-react';

export type ActiveTab = 'intake' | 'projects' | 'help';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  userEmail: string | null;
  projectCount: number;
  onSignOut: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onLogoClick: () => void;
}

export function Navbar({
  activeTab,
  onSelectTab,
  userEmail,
  projectCount,
  onSignOut,
  onOpenAuth,
  onLogoClick,
}: NavbarProps) {
  return (
    <header className="bg-[#0F1E3A] text-white shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <button
          type="button"
          onClick={onLogoClick}
          className="flex items-center gap-3 text-left transition hover:opacity-90"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-wider uppercase">Right Click AI</span>
              <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[11px] font-medium text-blue-200">
                Team Right Click
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Intelligent Website Planning, Requirement Traceability &amp; Client Onboarding
            </p>
          </div>
        </button>

        {userEmail ? (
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
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-white/10"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Log in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Sign up
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
