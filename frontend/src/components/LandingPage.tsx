import {
  ArrowRight,
  CheckCircle2,
  FileText,
  HelpCircle,
  AlertCircle,
  AlertTriangle,
  ListChecks,
  LogIn,
  MessageSquareMore,
  Quote,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';

interface LandingPageProps {
  onOpenAuth: (mode: 'signin' | 'signup') => void;
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Capture Original Request',
    description:
      'Paste an informal client email or message as-is. The original wording is stored immutably as your source record.',
    icon: FileText,
  },
  {
    step: '02',
    title: 'Audit with Assumption Guard',
    description:
      'Every requirement is classified as Confirmed, Ambiguous, Missing, or Potential Conflict — with deterministic quote verification.',
    icon: ShieldCheck,
  },
  {
    step: '03',
    title: 'Clarify Open Decisions',
    description:
      'Generate priority-ranked client questions, record answers with revision history, and attach client answers as verified evidence.',
    icon: MessageSquareMore,
  },
  {
    step: '04',
    title: 'Review & Export PDF Brief',
    description:
      'Edit the structured brief, separate Confirmed Scope from To Be Confirmed items, approve explicitly, and export a clean PDF.',
    icon: ListChecks,
  },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  return (
    <div className="space-y-16 pb-10">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-6 py-12 shadow-sm sm:px-10 sm:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Team Right Click • Website Discovery &amp; Requirement Traceability Platform
            </div>

            <h1 className="mt-5 text-3xl font-bold tracking-tight text-[#0F1E3A] sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
              Turn vague website requests into clear, traceable project briefs.
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
              Right Click AI bridges the gap between informal client inquiries and development-ready
              website specifications. It organizes requirements across{' '}
              <strong className="font-semibold text-slate-800">four structured domains</strong>{' '}
              (Functional, Technical, Design &amp; Content, and Business &amp; Timeline) and
              separates what the client{' '}
              <strong className="font-semibold text-slate-800">explicitly stated</strong> from what
              remains <strong className="font-semibold text-slate-800">ambiguous</strong>,{' '}
              <strong className="font-semibold text-slate-800">missing</strong>, or{' '}
              <strong className="font-semibold text-slate-800">potentially conflicting</strong>.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Log in to Workspace
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Sign up
              </button>
            </div>

            <p className="mt-4 text-xs text-slate-500">
              AI output is always a draft for human review — never an automatic contract or
              unverified scope.
            </p>
          </div>

          {/* Live Illustrative Preview Card (Section 5 Clothing Store Example) */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                  How Right Click AI Audits a Request
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Assumption Guard
                </span>
              </div>

              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Original Client Request
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-800">
                  &ldquo;I own a clothing store and want a website to{' '}
                  <mark className="rounded bg-amber-200/80 px-1 font-medium text-slate-950">
                    display my products
                  </mark>
                  .&rdquo;
                </p>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-bold text-emerald-900">Confirmed:</span>{' '}
                    <span className="text-slate-800">Product display</span>
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-800">
                      <Quote className="h-3 w-3" aria-hidden="true" />
                      Verified quote: &ldquo;display my products&rdquo;
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs">
                  <HelpCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-bold text-amber-900">Ambiguous:</span>{' '}
                    <span className="text-slate-800">
                      Catalogue-only display or online checkout?
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-xs">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-bold text-rose-900">Missing:</span>{' '}
                    <span className="text-slate-800">
                      Payment method, delivery options, inventory updates
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-purple-200 bg-purple-50/70 p-2.5 text-xs">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-purple-600"
                    aria-hidden="true"
                  />
                  <div>
                    <span className="font-bold text-purple-900">Potential Conflicts:</span>{' '}
                    <span className="text-slate-800">
                      Surfaces both source statements for human reconciliation
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Workflow Section */}
      <section aria-labelledby="workflow-heading">
        <div className="text-center">
          <h2 id="workflow-heading" className="text-2xl font-bold tracking-tight text-[#0F1E3A]">
            One structured workflow from informal idea to approved brief
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
            Designed for small business owners, freelancers, and agencies like Right Click to avoid
            scope misunderstandings and avoidable rework.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-blue-200"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400">{item.step}</span>
                </div>
                <h3 className="mt-4 text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Call-to-Action Strip */}
      <section className="rounded-2xl bg-[#0F1E3A] px-6 py-10 text-center text-white sm:px-10">
        <h2 className="text-xl font-bold sm:text-2xl">
          Ready to scope your next website project with clarity?
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-300">
          Sign in to your Right Click workspace or create a team account to start analysing client
          requests and exporting structured project briefs.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth('signin')}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Log in
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('signup')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Sign up
          </button>
        </div>
      </section>
    </div>
  );
}
