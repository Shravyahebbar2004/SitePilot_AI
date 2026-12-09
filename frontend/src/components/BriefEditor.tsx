import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Edit3,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ApprovalStatus,
  BriefContent,
  BriefUpdatePayload,
  ProjectBriefStateResponse,
} from '../types/project';

interface BriefEditorProps {
  briefState: ProjectBriefStateResponse | null;
  loading: boolean;
  generating: boolean;
  saving: boolean;
  exporting: boolean;
  onGenerateBrief: () => Promise<void>;
  onSaveBrief: (payload: BriefUpdatePayload) => Promise<void>;
  onExportBrief: (format: 'pdf' | 'markdown') => Promise<void>;
}

const APPROVAL_META: Record<
  ApprovalStatus,
  { label: string; description: string; badgeClass: string; bannerClass: string }
> = {
  draft: {
    label: 'Draft — Requires Human Review',
    description:
      'AI-assisted output is a draft, not a contract or approved scope. Review all pending fields before estimation.',
    badgeClass: 'border-rose-200 bg-rose-100 text-rose-800',
    bannerClass: 'border-rose-200 bg-rose-50 text-rose-900',
  },
  in_review: {
    label: 'In Review — Right Click Team Reviewing',
    description:
      'Team review in progress. Confirm open decisions with the client before approving for development.',
    badgeClass: 'border-amber-200 bg-amber-100 text-amber-800',
    bannerClass: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  approved: {
    label: 'Approved for Estimation & Development',
    description:
      'Explicitly reviewed and approved by a Right Click team member for handoff.',
    badgeClass: 'border-emerald-200 bg-emerald-100 text-emerald-800',
    bannerClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  },
};

export function BriefEditor({
  briefState,
  loading,
  generating,
  saving,
  exporting,
  onGenerateBrief,
  onSaveBrief,
  onExportBrief,
}: BriefEditorProps) {
  const latest = briefState?.latest_brief ?? null;
  const versions = briefState?.versions ?? [];

  const [editing, setEditing] = useState(false);
  const [draftContent, setDraftContent] = useState<BriefContent | null>(null);
  const [newDeliverable, setNewDeliverable] = useState('');
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (latest) {
      setDraftContent(structuredClone(latest.content));
    } else {
      setDraftContent(null);
    }
    setEditing(false);
    setLocalError(null);
  }, [latest?.brief_id, latest?.updated_at]);

  const activeContent = draftContent ?? latest?.content ?? null;

  const handleSaveEdits = async () => {
    if (!draftContent) return;
    setLocalError(null);
    try {
      await onSaveBrief({ content: draftContent });
      setEditing(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save brief edits.');
    }
  };

  const handleApprovalChange = async (nextStatus: ApprovalStatus) => {
    setLocalError(null);
    try {
      await onSaveBrief({ approval_status: nextStatus });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to update approval status.');
    }
  };

  const handleToggleDeliverable = async (index: number) => {
    if (!activeContent) return;
    const nextDeliverables = activeContent.deliverables_checklist.map((item, idx) =>
      idx === index ? { ...item, checked: !item.checked } : item
    );
    const updatedContent: BriefContent = {
      ...activeContent,
      deliverables_checklist: nextDeliverables,
    };
    setDraftContent(updatedContent);
    if (!editing) {
      try {
        await onSaveBrief({ content: updatedContent });
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to update checklist.');
      }
    }
  };

  const handleAddDeliverable = () => {
    if (!draftContent || !newDeliverable.trim()) return;
    setDraftContent({
      ...draftContent,
      deliverables_checklist: [
        ...draftContent.deliverables_checklist,
        { label: newDeliverable.trim(), checked: false, source: 'team_added' },
      ],
    });
    setNewDeliverable('');
  };

  const handleRemoveDeliverable = (index: number) => {
    if (!draftContent) return;
    setDraftContent({
      ...draftContent,
      deliverables_checklist: draftContent.deliverables_checklist.filter((_, i) => i !== index),
    });
  };

  const handleCopyBrief = async () => {
    if (!latest || !activeContent) return;
    const lines = [
      `${activeContent.title} (v${latest.version} — ${latest.approval_status.toUpperCase()})`,
      '',
      'OVERVIEW',
      activeContent.overview,
      '',
      'CONFIRMED SCOPE',
      ...(activeContent.confirmed_scope.length > 0
        ? activeContent.confirmed_scope.map(
            (s) => `- ${s.item} [${s.category}] (${s.evidence_summary})`
          )
        : ['- None confirmed yet']),
      '',
      'TO BE CONFIRMED',
      ...(activeContent.to_be_confirmed.length > 0
        ? activeContent.to_be_confirmed.map(
            (p) => `- ${p.item} [${p.status.toUpperCase()} / ${p.priority.toUpperCase()}]: ${p.reason}`
          )
        : ['- No pending items']),
      '',
      'DELIVERABLES CHECKLIST',
      ...activeContent.deliverables_checklist.map(
        (d) => `[${d.checked ? 'x' : ' '}] ${d.label}`
      ),
      ...(activeContent.team_notes.trim()
        ? ['', 'RIGHT CLICK NOTES', activeContent.team_notes.trim()]
        : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading project brief...
      </div>
    );
  }

  if (!latest || !activeContent) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
        <FileText className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
        <h4 className="mt-2.5 text-sm font-semibold text-slate-900">
          No project brief generated yet
        </h4>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
          Compile a structured, editable Website Project Brief from your validated requirements and
          recorded client answers. Confirmed items stay clearly separated from To Be Confirmed
          decisions.
        </p>
        <button
          type="button"
          onClick={() => void onGenerateBrief()}
          disabled={generating}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
        >
          {generating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Compiling brief...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Generate Website Project Brief
            </>
          )}
        </button>
      </div>
    );
  }

  const approvalInfo = APPROVAL_META[latest.approval_status];
  const confirmedCount = activeContent.confirmed_scope.length;
  const pendingCount = activeContent.to_be_confirmed.length;
  const highBlockers = activeContent.to_be_confirmed.filter((p) => p.priority === 'high').length;
  const totalScopeItems = confirmedCount + pendingCount;
  const readinessPct =
    totalScopeItems > 0 ? Math.round((confirmedCount / totalScopeItems) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Scope Readiness Meter */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-900">
            Scope Readiness Score: {readinessPct}%
          </span>
          <span className="text-slate-600">
            {confirmedCount} confirmed • {pendingCount} open decision
            {pendingCount === 1 ? '' : 's'}
            {highBlockers > 0 ? ` (${highBlockers} high-priority blocker${highBlockers === 1 ? '' : 's'})` : ''}
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all ${
              readinessPct >= 80
                ? 'bg-emerald-500'
                : readinessPct >= 45
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
            }`}
            style={{ width: `${readinessPct}%` }}
          />
        </div>
      </div>
      {/* Header & Version Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
              Screen 4 • Website Project Brief &amp; Deliverables Checklist
            </span>
            <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
              v{latest.version} ({versions.length} revision{versions.length === 1 ? '' : 's'})
            </span>
          </div>
          {editing ? (
            <input
              type="text"
              aria-label="Brief title"
              value={activeContent.title}
              onChange={(e) =>
                setDraftContent((prev) => (prev ? { ...prev, title: e.target.value } : prev))
              }
              className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-base font-bold text-slate-900"
            />
          ) : (
            <h4 className="mt-1.5 text-base font-bold text-slate-900">{activeContent.title}</h4>
          )}
        </div>

        <button
          type="button"
          onClick={() => void onGenerateBrief()}
          disabled={generating || saving}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} aria-hidden="true" />
          Generate new version (v{latest.version + 1})
        </button>
      </div>

      {/* Explicit Human Review & Approval Status Banner (Section 12.1) */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${approvalInfo.bannerClass}`}
      >
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">{approvalInfo.label}</p>
            <p className="mt-0.5 opacity-90">{approvalInfo.description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="brief-approval-select" className="text-[11px] font-semibold">
            Review status:
          </label>
          <select
            id="brief-approval-select"
            value={latest.approval_status}
            disabled={saving}
            onChange={(e) => void handleApprovalChange(e.target.value as ApprovalStatus)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
          >
            <option value="draft">Draft</option>
            <option value="in_review">In Review</option>
            <option value="approved">Approved for Estimation</option>
          </select>
        </div>
      </div>

      {localError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{localError}</span>
        </div>
      )}

      {/* Overview Box (Wireframe 10.4) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label
          htmlFor="brief-overview"
          className="block text-xs font-bold uppercase tracking-wide text-slate-600"
        >
          Overview
        </label>
        {editing ? (
          <textarea
            id="brief-overview"
            rows={3}
            value={activeContent.overview}
            onChange={(e) =>
              setDraftContent((prev) => (prev ? { ...prev, overview: e.target.value } : prev))
            }
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800">{activeContent.overview}</p>
        )}
      </div>

      {/* Unresolved Conflicts Alert */}
      {activeContent.unresolved_conflicts.length > 0 && (
        <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 text-xs text-purple-950">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-purple-900">
            <AlertTriangle className="h-4 w-4 text-purple-700" aria-hidden="true" />
            Unresolved Conflicts Before Handoff ({activeContent.unresolved_conflicts.length})
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {activeContent.unresolved_conflicts.map((conflict, idx) => (
              <li key={idx}>{conflict}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Side-by-Side Split Matching Wireframe 10.4: CONFIRMED SCOPE | TO BE CONFIRMED */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Confirmed Scope
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              {activeContent.confirmed_scope.length}
            </span>
          </div>
          {activeContent.confirmed_scope.length === 0 ? (
            <p className="text-xs text-slate-500">No requirements confirmed yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {activeContent.confirmed_scope.map((item, idx) => (
                <li
                  key={`${item.item}-${idx}`}
                  className="rounded-lg border border-emerald-200/80 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.item}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {item.category}
                    </span>
                  </div>
                  {item.evidence_summary && (
                    <p className="mt-1 text-[11px] text-slate-600">{item.evidence_summary}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              To Be Confirmed
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              {activeContent.to_be_confirmed.length}
            </span>
          </div>
          {activeContent.to_be_confirmed.length === 0 ? (
            <p className="text-xs text-emerald-700">
              All identified scoping decisions are resolved.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {activeContent.to_be_confirmed.map((pending, idx) => (
                <li
                  key={`${pending.item}-${idx}`}
                  className="rounded-lg border border-amber-200/80 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{pending.item}</span>
                    <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-900">
                      {pending.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">{pending.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Deliverables Checklist (Wireframe 10.4) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Deliverables Checklist
          </h5>
          <span className="text-[11px] text-slate-500">
            {activeContent.deliverables_checklist.filter((d) => d.checked).length} /{' '}
            {activeContent.deliverables_checklist.length} checked
          </span>
        </div>

        <ul className="mt-3 space-y-2">
          {activeContent.deliverables_checklist.map((item, idx) => (
            <li
              key={`${item.label}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
            >
              <label className="flex flex-1 cursor-pointer items-center gap-2.5 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => void handleToggleDeliverable(idx)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className={item.checked ? 'line-through text-slate-500' : 'font-medium'}>
                  {item.label}
                </span>
              </label>
              {editing && (
                <button
                  type="button"
                  aria-label={`Remove ${item.label}`}
                  onClick={() => handleRemoveDeliverable(idx)}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>

        {editing && (
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={newDeliverable}
              onChange={(e) => setNewDeliverable(e.target.value)}
              placeholder="Add custom deliverable (e.g., WhatsApp chat button)..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={handleAddDeliverable}
              disabled={!newDeliverable.trim()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
        )}
      </div>

      {/* Team Estimation & Handoff Notes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <label
          htmlFor="brief-team-notes"
          className="block text-xs font-bold uppercase tracking-wide text-slate-700"
        >
          Right Click Team &amp; Estimation Notes
        </label>
        {editing ? (
          <textarea
            id="brief-team-notes"
            rows={3}
            value={activeContent.team_notes}
            onChange={(e) =>
              setDraftContent((prev) => (prev ? { ...prev, team_notes: e.target.value } : prev))
            }
            placeholder="Add internal scoping notes, dependencies, or estimation assumptions..."
            className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        ) : (
          <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-600">
            {activeContent.team_notes.trim() ||
              'No team notes added yet. Click "Edit brief" to add estimation or handoff notes.'}
          </p>
        )}
      </div>

      {/* Bottom Action Bar matching Wireframe 10.4: Edit brief | Copy brief | Export PDF */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-[11px] text-slate-500">
          Last updated: {new Date(latest.updated_at).toLocaleString()} • Human review required
          before handoff.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraftContent(structuredClone(latest.content));
                  setEditing(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdits()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Save edits
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit brief
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyBrief()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy brief
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void onExportBrief('markdown')}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Export Markdown
          </button>

          <button
            type="button"
            onClick={() => void onExportBrief('pdf')}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E3A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export PDF
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
