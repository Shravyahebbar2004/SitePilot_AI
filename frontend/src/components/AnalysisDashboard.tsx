import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  Quote,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AnalysisResponse,
  RequirementCreatePayload,
  RequirementRecord,
  RequirementStatus,
  RequirementUpdatePayload,
} from '../types/project';

interface AnalysisDashboardProps {
  originalRequest: string;
  analysis: AnalysisResponse | null;
  loading: boolean;
  analyzing: boolean;
  error: string | null;
  onRunAnalysis: () => void;
  onCreateRequirement: (payload: RequirementCreatePayload) => Promise<RequirementRecord>;
  onUpdateRequirement: (
    requirementId: string,
    payload: RequirementUpdatePayload
  ) => Promise<RequirementRecord>;
}

type DomainFilter = 'all' | 'functional' | 'technical' | 'design_content' | 'business_timeline';

const STATUS_LABELS: Record<RequirementStatus, string> = {
  confirmed: 'Confirmed',
  ambiguous: 'Ambiguous',
  missing: 'Missing',
  potential_conflict: 'Potential conflict',
  flagged_review: 'Flagged for review',
};

const DOMAIN_OPTIONS: { key: DomainFilter; label: string }[] = [
  { key: 'all', label: 'All Domains' },
  { key: 'functional', label: 'Functional Deliverables' },
  { key: 'technical', label: 'Technical Constraints' },
  { key: 'design_content', label: 'Design & Content' },
  { key: 'business_timeline', label: 'Business & Timeline' },
];

function formatDomainLabel(category: string): string {
  switch (category) {
    case 'functional':
    case 'feature':
    case 'page':
      return 'Functional';
    case 'technical':
    case 'constraint':
      return 'Technical';
    case 'design_content':
    case 'content':
      return 'Design & Content';
    case 'business_timeline':
    case 'objective':
    case 'audience':
    case 'date':
    case 'responsibility':
    case 'decision':
      return 'Business & Timeline';
    default:
      return category;
  }
}

function matchesDomain(category: string, filter: DomainFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'functional') return ['functional', 'feature', 'page'].includes(category);
  if (filter === 'technical') return ['technical', 'constraint'].includes(category);
  if (filter === 'design_content') return ['design_content', 'content'].includes(category);
  if (filter === 'business_timeline') {
    return ['business_timeline', 'objective', 'audience', 'date', 'responsibility', 'decision'].includes(
      category
    );
  }
  return true;
}

function HighlightedSourceText({ text, quotes }: { text: string; quotes: string[] }) {
  const segments = useMemo(() => {
    const validQuotes = quotes
      .map((q) => q.trim())
      .filter((q) => q.length >= 2)
      .sort((a, b) => b.length - a.length);

    if (validQuotes.length === 0) {
      return [{ text, highlighted: false }];
    }

    const escaped = validQuotes.map((q) => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
    const parts = text.split(regex);
    return parts
      .filter((part) => part.length > 0)
      .map((part) => ({
        text: part,
        highlighted: validQuotes.some((q) => q.toLowerCase() === part.toLowerCase()),
      }));
  }, [text, quotes]);

  return (
    <blockquote className="mt-2 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
      {segments.map((seg, index) =>
        seg.highlighted ? (
          <mark
            key={index}
            className="rounded bg-amber-200/90 px-1 py-0.5 font-medium text-slate-950 ring-1 ring-amber-400"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={index}>{seg.text}</span>
        )
      )}
    </blockquote>
  );
}

function PriorityPill({ priority }: { priority: RequirementRecord['priority'] }) {
  const classes =
    priority === 'high'
      ? 'bg-rose-100 text-rose-800 border-rose-200'
      : priority === 'medium'
        ? 'bg-amber-100 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${classes}`}>
      {priority}
    </span>
  );
}

export function AnalysisDashboard({
  originalRequest,
  analysis,
  loading,
  analyzing,
  error,
  onRunAnalysis,
  onCreateRequirement,
  onUpdateRequirement,
}: AnalysisDashboardProps) {
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editStatus, setEditStatus] = useState<RequirementStatus>('confirmed');
  const [editPriority, setEditPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [editExplanation, setEditExplanation] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Manual requirement addition state (Section 15 risk mitigation)
  const [addingManual, setAddingManual] = useState(false);
  const [manualItem, setManualItem] = useState('');
  const [manualDomain, setManualDomain] = useState<RequirementCreatePayload['category']>('functional');
  const [manualStatus, setManualStatus] = useState<RequirementStatus>('missing');
  const [manualPriority, setManualPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [manualExplanation, setManualExplanation] = useState('');
  const [manualSourceNote, setManualSourceNote] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const allRequirements = analysis?.requirements ?? [];
  const requirements = useMemo(
    () => allRequirements.filter((r) => matchesDomain(r.category, domainFilter)),
    [allRequirements, domainFilter]
  );
  const warnings = analysis?.validation_warnings ?? [];

  const selectedReq = useMemo(
    () => requirements.find((r) => r.requirement_id === selectedReqId) ?? requirements[0] ?? null,
    [requirements, selectedReqId]
  );

  useEffect(() => {
    setEditing(false);
    setEditError(null);
    setReviewNote('');
  }, [selectedReq?.requirement_id]);

  const highlightedQuotes = useMemo(() => {
    if (!selectedReq) return [];
    return selectedReq.evidence_items
      .filter((ev) => ev.source_type === 'original_request' && ev.is_verified)
      .map((ev) => ev.source_text);
  }, [selectedReq]);

  const confirmedItems = requirements.filter((r) => r.status === 'confirmed');
  const ambiguousItems = requirements.filter((r) => r.status === 'ambiguous');
  const missingItems = requirements.filter((r) => r.status === 'missing');
  const conflictItems = requirements.filter((r) => r.status === 'potential_conflict');
  const flaggedItems = requirements.filter((r) => r.status === 'flagged_review');

  const startEditing = (req: RequirementRecord) => {
    setSelectedReqId(req.requirement_id);
    setEditStatus(req.status);
    setEditPriority(req.priority);
    setEditExplanation(req.explanation ?? '');
    setReviewNote('');
    setEditError(null);
    setEditing(true);
  };

  const handleQuickOverride = async (req: RequirementRecord, nextStatus: RequirementStatus) => {
    if (req.status === nextStatus) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      await onUpdateRequirement(req.requirement_id, {
        status: nextStatus,
        review_note: `One-click human override: changed status from ${req.status} to ${nextStatus}.`,
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to apply override.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedReq) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      await onUpdateRequirement(selectedReq.requirement_id, {
        status: editStatus,
        priority: editPriority,
        explanation: editExplanation.trim() || undefined,
        review_note: reviewNote.trim() || undefined,
      });
      setEditing(false);
      setReviewNote('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save human review.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateManual = async (event: FormEvent) => {
    event.preventDefault();
    if (manualItem.trim().length < 2 || manualExplanation.trim().length < 2) return;
    setSavingManual(true);
    setEditError(null);
    try {
      const created = await onCreateRequirement({
        item: manualItem.trim(),
        category: manualDomain,
        status: manualStatus,
        priority: manualPriority,
        explanation: manualExplanation.trim(),
        source_note: manualSourceNote.trim() || undefined,
      });
      setSelectedReqId(created.requirement_id);
      setAddingManual(false);
      setManualItem('');
      setManualExplanation('');
      setManualSourceNote('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to add manual requirement.');
    } finally {
      setSavingManual(false);
    }
  };

  const renderCompactCard = (req: RequirementRecord, accentClass: string) => {
    const isSelected = selectedReq?.requirement_id === req.requirement_id;
    const verifiedCount = req.evidence_items.filter((e) => e.is_verified).length;
    const unverifiedCount = req.evidence_items.filter((e) => !e.is_verified).length;

    return (
      <button
        key={req.requirement_id}
        type="button"
        onClick={() => setSelectedReqId(req.requirement_id)}
        className={`w-full rounded-lg border p-3 text-left transition ${
          isSelected
            ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
            : `${accentClass} hover:border-slate-300`
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-900">{req.item}</p>
          <PriorityPill priority={req.priority} />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="rounded border border-slate-200 bg-white/80 px-1.5 py-0.5 font-medium text-slate-600">
            {formatDomainLabel(req.category)}
          </span>
          {verifiedCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100/80 px-1.5 py-0.5 font-medium text-emerald-800">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified
            </span>
          )}
          {unverifiedCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-orange-100 px-1.5 py-0.5 font-medium text-orange-800">
              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              Quarantined
            </span>
          )}
          {req.status === 'missing' && (
            <span className="text-slate-500">No source quote</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Preserved Original Request with Live Source Phrase Highlighting */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Preserved Original Request (Immutable Source Record)
          </div>
          {highlightedQuotes.length > 0 && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
              Highlighting verified phrase for: {selectedReq?.item}
            </span>
          )}
        </div>
        <HighlightedSourceText text={originalRequest} quotes={highlightedQuotes} />
      </div>

      {/* Screen 2 Header + Actions */}
      <div className="border-t border-slate-200 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
              Screen 2 • Requirement Analysis &amp; Assumption Guard Workspace
            </span>
            <h4 className="mt-1 text-base font-bold text-slate-900">
              Four-Way Classification &amp; Domain Breakdown
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddingManual((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add requirement
            </button>

            <button
              type="button"
              onClick={onRunAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Running AI + Assumption Guard...
                </>
              ) : allRequirements.length > 0 ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-run analysis
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Analyse request
                </>
              )}
            </button>
          </div>
        </div>

        {/* Manual Requirement Addition Form (Section 15: allow manual requirement additions) */}
        {addingManual && (
          <form
            onSubmit={handleCreateManual}
            className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">
                Add Manual Requirement (logged as human_review)
              </p>
              <button
                type="button"
                onClick={() => setAddingManual(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                minLength={2}
                value={manualItem}
                onChange={(e) => setManualItem(e.target.value)}
                placeholder="Requirement title (e.g., WhatsApp enquiry button)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              <select
                aria-label="Requirement domain"
                value={manualDomain}
                onChange={(e) =>
                  setManualDomain(e.target.value as RequirementCreatePayload['category'])
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="functional">Functional Deliverables</option>
                <option value="technical">Non-Functional &amp; Technical Constraints</option>
                <option value="design_content">Design &amp; Content Preferences</option>
                <option value="business_timeline">Business Context &amp; Timeline</option>
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <select
                aria-label="Initial classification status"
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as RequirementStatus)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="missing">Missing</option>
                <option value="ambiguous">Ambiguous</option>
                <option value="confirmed">Confirmed (human verified)</option>
                <option value="potential_conflict">Potential conflict</option>
              </select>
              <select
                aria-label="Requirement priority"
                value={manualPriority}
                onChange={(e) => setManualPriority(e.target.value as 'high' | 'medium' | 'low')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
            </div>

            <textarea
              required
              rows={2}
              value={manualExplanation}
              onChange={(e) => setManualExplanation(e.target.value)}
              placeholder="Explanation / scoping rationale..."
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            />

            <input
              type="text"
              value={manualSourceNote}
              onChange={(e) => setManualSourceNote(e.target.value)}
              placeholder="Optional evidence note (e.g., Mentioned during discovery call)"
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingManual(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingManual ? 'Adding...' : 'Save manual requirement'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">Analysis could not be completed</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRunAnalysis}
              disabled={analyzing}
              className="shrink-0 rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading validated requirements...
          </div>
        ) : allRequirements.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
            <Sparkles className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-800">No analysis run yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Click <strong>Analyse request</strong> to extract requirements across all 4 domains,
              verify every quote with Assumption Guard, and surface context-aware missing decisions.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Four Requirement Domains Filter Bar */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by requirement domain">
              {DOMAIN_OPTIONS.map((opt) => {
                const count = allRequirements.filter((r) => matchesDomain(r.category, opt.key)).length;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDomainFilter(opt.key)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      domainFilter === opt.key
                        ? 'bg-[#0F1E3A] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label} ({count})
                  </button>
                );
              })}
            </div>

            {/* Assumption Guard Banner */}
            {warnings.length > 0 ? (
              <div
                role="alert"
                className="rounded-lg border border-orange-300 bg-orange-50 p-3.5 text-xs text-orange-950"
              >
                <div className="flex items-center gap-2 font-semibold text-orange-900">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-orange-600" aria-hidden="true" />
                  Assumption Guard quarantined {warnings.length} unsupported item
                  {warnings.length === 1 ? '' : 's'} (blocked from Confirmed scope)
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-orange-900">
                  {warnings.map((w, idx) => (
                    <li key={`${w.code}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setDomainFilter('all');
                          if (w.requirement_id) setSelectedReqId(w.requirement_id);
                        }}
                        className="text-left underline decoration-orange-400 underline-offset-2 hover:text-orange-950"
                      >
                        {w.message}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Assumption Guard passed: all Confirmed &amp; Ambiguous quotes verified verbatim in
                  source text.
                </span>
                {analysis?.metadata && (
                  <span className="text-[11px] text-emerald-800">
                    {analysis.metadata.provider} • {analysis.metadata.model} •{' '}
                    {analysis.metadata.prompt_version}
                  </span>
                )}
              </div>
            )}

            {/* Separate Flagged List for Potential Conflicts */}
            {conflictItems.length > 0 && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4">
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-purple-900">
                  <AlertTriangle className="h-4 w-4 text-purple-700" aria-hidden="true" />
                  Potential Conflicts Requiring Human Reconciliation ({conflictItems.length})
                </div>
                <div className="space-y-2">
                  {conflictItems.map((req) =>
                    renderCompactCard(req, 'border-purple-200 bg-white')
                  )}
                </div>
              </div>
            )}

            {/* Quarantined by Assumption Guard Section */}
            {flaggedItems.length > 0 && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-4">
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-orange-900">
                  <ShieldAlert className="h-4 w-4 text-orange-700" aria-hidden="true" />
                  Quarantined by Assumption Guard ({flaggedItems.length})
                </div>
                <div className="space-y-2">
                  {flaggedItems.map((req) =>
                    renderCompactCard(req, 'border-orange-200 bg-white')
                  )}
                </div>
              </div>
            )}

            {/* Three-Column Board: CONFIRMED | AMBIGUOUS | MISSING */}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    Confirmed
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    {confirmedItems.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {confirmedItems.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500">
                      No verified confirmed items in this filter.
                    </p>
                  ) : (
                    confirmedItems.map((req) =>
                      renderCompactCard(req, 'border-emerald-200/80 bg-white')
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900">
                    <HelpCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    Ambiguous
                  </span>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    {ambiguousItems.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {ambiguousItems.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500">
                      No ambiguous wording in this filter.
                    </p>
                  ) : (
                    ambiguousItems.map((req) =>
                      renderCompactCard(req, 'border-amber-200/80 bg-white')
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-900">
                    <AlertCircle className="h-4 w-4 text-rose-600" aria-hidden="true" />
                    Missing
                  </span>
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                    {missingItems.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {missingItems.length === 0 ? (
                    <p className="py-3 text-center text-xs text-slate-500">
                      No missing decisions in this filter.
                    </p>
                  ) : (
                    missingItems.map((req) =>
                      renderCompactCard(req, 'border-rose-200/80 bg-white')
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Evidence & Guard Inspector + One-Click Human Override Controls */}
            {selectedReq && (
              <div className="rounded-xl border border-slate-300 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Evidence &amp; Guard Inspector
                      </span>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                        {STATUS_LABELS[selectedReq.status]}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
                        {formatDomainLabel(selectedReq.category)}
                      </span>
                      <PriorityPill priority={selectedReq.priority} />
                    </div>
                    <h5 className="mt-1 text-sm font-bold text-slate-900">{selectedReq.item}</h5>
                  </div>

                  {!editing ? (
                    <button
                      type="button"
                      onClick={() => startEditing(selectedReq)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit details
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel
                    </button>
                  )}
                </div>

                {/* One-click human override controls (Section 15) */}
                {!editing && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
                    <span className="text-[11px] font-semibold text-slate-500">
                      One-click override:
                    </span>
                    {(
                      [
                        ['confirmed', 'Confirm'],
                        ['ambiguous', 'Mark Ambiguous'],
                        ['missing', 'Mark Missing'],
                        ['potential_conflict', 'Flag Conflict'],
                      ] as [RequirementStatus, string][]
                    ).map(([statusKey, btnLabel]) => (
                      <button
                        key={statusKey}
                        type="button"
                        disabled={savingEdit || selectedReq.status === statusKey}
                        onClick={() => void handleQuickOverride(selectedReq, statusKey)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                          selectedReq.status === statusKey
                            ? 'border-blue-300 bg-blue-100 text-blue-900'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50'
                        }`}
                      >
                        {btnLabel}
                      </button>
                    ))}
                  </div>
                )}

                {selectedReq.explanation && !editing && (
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                    <strong className="text-slate-900">Explanation:</strong>{' '}
                    {selectedReq.explanation}
                  </p>
                )}

                <div className="mt-3 space-y-1.5">
                  {selectedReq.evidence_items.length > 0 ? (
                    selectedReq.evidence_items.map((ev) => (
                      <div
                        key={ev.evidence_id}
                        className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                          ev.is_verified
                            ? 'border-emerald-200 bg-white text-slate-800'
                            : 'border-orange-300 bg-orange-50 text-orange-950'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <Quote
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                          <div>
                            <span className="font-semibold">&ldquo;{ev.source_text}&rdquo;</span>
                            <span className="ml-1.5 text-[11px] text-slate-500">
                              • {ev.source_reference || ev.source_type}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            ev.is_verified
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-orange-200 text-orange-900'
                          }`}
                        >
                          {ev.is_verified ? 'Verified in source' : 'Quarantined'}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs italic text-slate-600">
                      No source quote — relevant scoping decision was not supplied in the client&apos;s
                      original request.
                    </p>
                  )}
                </div>

                {editing && (
                  <form
                    onSubmit={handleSaveEdit}
                    className="mt-4 space-y-3 rounded-lg border border-blue-200 bg-white p-3.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      Team Right Click Human Review (logged in evidence history)
                    </p>

                    {editError && (
                      <p role="alert" className="text-xs text-red-700">
                        {editError}
                      </p>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="review-status"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          Classification label
                        </label>
                        <select
                          id="review-status"
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as RequirementStatus)}
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="ambiguous">Ambiguous</option>
                          <option value="missing">Missing</option>
                          <option value="potential_conflict">Potential conflict</option>
                          <option value="flagged_review">Flagged for review</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="review-priority"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          Priority
                        </label>
                        <select
                          id="review-priority"
                          value={editPriority}
                          onChange={(e) =>
                            setEditPriority(e.target.value as 'high' | 'medium' | 'low')
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="review-explanation"
                        className="block text-[11px] font-medium text-slate-700"
                      >
                        Explanation
                      </label>
                      <textarea
                        id="review-explanation"
                        rows={2}
                        value={editExplanation}
                        onChange={(e) => setEditExplanation(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="review-note"
                        className="block text-[11px] font-medium text-slate-700"
                      >
                        Reviewer audit note{' '}
                        <span className="font-normal text-slate-400">
                          (recorded as human_review evidence)
                        </span>
                      </label>
                      <input
                        id="review-note"
                        type="text"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="e.g., Confirmed with client on discovery call"
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {savingEdit ? 'Saving...' : 'Save human review'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
