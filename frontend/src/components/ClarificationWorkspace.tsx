import { useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  History,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquareMore,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  QuestionListResponse,
  QuestionRecord,
  QuestionUpdatePayload,
} from '../types/project';

interface ClarificationWorkspaceProps {
  projectTitle: string;
  clientContact?: string | null;
  questionsData: QuestionListResponse | null;
  loading: boolean;
  revalidating: boolean;
  regenerating: boolean;
  onSaveAnswer: (questionId: string, answerText: string) => Promise<void>;
  onUpdateQuestion: (questionId: string, payload: QuestionUpdatePayload) => Promise<void>;
  onRevalidate: () => Promise<void>;
  onRegenerate: () => Promise<void>;
}

const PRIORITY_STYLES: Record<QuestionRecord['priority'], string> = {
  high: 'border-rose-200 bg-rose-100 text-rose-800',
  medium: 'border-amber-200 bg-amber-100 text-amber-800',
  low: 'border-slate-200 bg-slate-100 text-slate-700',
};

function QuestionCard({
  question,
  index,
  onSaveAnswer,
  onUpdateQuestion,
}: {
  question: QuestionRecord;
  index: number;
  onSaveAnswer: (questionId: string, answerText: string) => Promise<void>;
  onUpdateQuestion: (questionId: string, payload: QuestionUpdatePayload) => Promise<void>;
}) {
  const [answerDraft, setAnswerDraft] = useState('');
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(question.question_text);
  const [editPriority, setEditPriority] = useState(question.priority);
  const [savingEdit, setSavingEdit] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleAnswerSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!answerDraft.trim()) return;
    setSavingAnswer(true);
    setLocalError(null);
    try {
      await onSaveAnswer(question.question_id, answerDraft.trim());
      setAnswerDraft('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save answer.');
    } finally {
      setSavingAnswer(false);
    }
  };

  const handleEditSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (editText.trim().length < 3) return;
    setSavingEdit(true);
    setLocalError(null);
    try {
      await onUpdateQuestion(question.question_id, {
        question_text: editText.trim(),
        priority: editPriority,
      });
      setEditing(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to update question.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <article
      className={`rounded-xl border p-4 transition ${
        question.status === 'answered'
          ? 'border-emerald-200 bg-emerald-50/30'
          : question.status === 'dismissed'
            ? 'border-slate-200 bg-slate-50 opacity-70'
            : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${PRIORITY_STYLES[question.priority]}`}
          >
            {question.priority}
          </span>
          <span className="text-xs font-semibold text-slate-500">Q{index + 1}</span>
          {question.related_requirement_item && (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              Gap: {question.related_requirement_item}
            </span>
          )}
          {question.status === 'answered' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Answered
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setEditText(question.question_text);
                setEditPriority(question.priority);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              <Edit3 className="h-3 w-3" aria-hidden="true" />
              Edit
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Cancel
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form onSubmit={handleEditSubmit} className="mt-3 space-y-2.5">
          <input
            type="text"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Question priority"
              value={editPriority}
              onChange={(e) => setEditPriority(e.target.value as QuestionRecord['priority'])}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingEdit ? 'Saving...' : 'Save question'}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm font-medium text-slate-900">{question.question_text}</p>
      )}

      {localError && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {localError}
        </p>
      )}

      {/* Recorded Client Answer History (multiple revisions retained per Section 9 & 12) */}
      {question.answers.length > 0 && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-emerald-200/80 bg-white p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Recorded Client Answer{question.answers.length > 1 ? `s (${question.answers.length} revisions)` : ''}
          </div>
          {question.answers.map((ans, ansIdx) => (
            <div
              key={ans.answer_id}
              className={`rounded px-2.5 py-1.5 text-xs ${
                ansIdx === question.answers.length - 1
                  ? 'bg-emerald-50 font-medium text-slate-900'
                  : 'bg-slate-50 text-slate-500'
              }`}
            >
              <p>{ans.answer_text}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Revision {ansIdx + 1} • {new Date(ans.answered_at).toLocaleString()}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Client Answer Input Bar (Wireframe 10.3) */}
      <form onSubmit={handleAnswerSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          aria-label={`Client answer for question ${index + 1}`}
          value={answerDraft}
          onChange={(e) => setAnswerDraft(e.target.value)}
          placeholder={
            question.answers.length > 0
              ? 'Record an updated client answer revision...'
              : 'Record client answer here...'
          }
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={savingAnswer || !answerDraft.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1E3A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {savingAnswer ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Save answer
        </button>
      </form>
    </article>
  );
}

export function ClarificationWorkspace({
  projectTitle,
  clientContact,
  questionsData,
  loading,
  revalidating,
  regenerating,
  onSaveAnswer,
  onUpdateQuestion,
  onRevalidate,
  onRegenerate,
}: ClarificationWorkspaceProps) {
  const [copied, setCopied] = useState(false);

  const questions = questionsData?.questions ?? [];
  const openQuestions = questions.filter((q) => q.status === 'open');
  const answeredCount = questionsData?.answered_count ?? 0;

  const buildShareText = () => {
    const targetList = openQuestions.length > 0 ? openQuestions : questions;
    if (targetList.length === 0) return '';
    return [
      `Hi! Here are a few quick clarification questions for ${projectTitle} so we can finalize your website brief accurately:`,
      '',
      ...targetList.map((q, idx) => `${idx + 1}. [${q.priority.toUpperCase()}] ${q.question_text}`),
      '',
      'Reply whenever convenient — Team Right Click',
    ].join('\n');
  };

  const handleCopyQuestions = async () => {
    const text = buildShareText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  };

  const handleShareEmail = () => {
    const body = buildShareText();
    if (!body) return;
    const rawContact = (clientContact || '').trim();
    const toEmail = rawContact.includes('@') ? rawContact : '';
    const subject = `Quick clarification questions — ${projectTitle}`;
    window.location.href = `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleShareWhatsApp = () => {
    const body = buildShareText();
    if (!body) return;
    const rawContact = (clientContact || '').trim();
    const phoneDigits = !rawContact.includes('@') ? rawContact.replace(/\D/g, '') : '';
    const base = phoneDigits.length >= 8 ? `https://wa.me/${phoneDigits}` : 'https://wa.me/';
    window.open(`${base}?text=${encodeURIComponent(body)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
            Screen 3 • Clarification Workspace
          </span>
          <h4 className="mt-1 text-base font-bold text-slate-900">
            Prioritised Clarification Questions
          </h4>
          <p className="text-xs text-slate-600">
            Edit questions before sharing with the client, record their answers, then revalidate to
            attach traceable client evidence to each requirement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyQuestions()}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleShareEmail}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Mail className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
            Email client
          </button>

          <button
            type="button"
            onClick={handleShareWhatsApp}
            disabled={questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            WhatsApp
          </button>

          <button
            type="button"
            onClick={() => void onRegenerate()}
            disabled={regenerating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh from gaps
          </button>

          <button
            type="button"
            onClick={() => void onRevalidate()}
            disabled={revalidating || answeredCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {revalidating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Revalidating...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Revalidate requirements ({answeredCount})
              </>
            )}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading clarification questions...
        </div>
      ) : questions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <MessageSquareMore className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            No clarification questions yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Run <strong>Analyse request</strong> on the Requirement Analysis tab first, or click{' '}
            <strong>Refresh from gaps</strong> if you edited requirements manually.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((question, idx) => (
            <QuestionCard
              key={question.question_id}
              question={question}
              index={idx}
              onSaveAnswer={onSaveAnswer}
              onUpdateQuestion={onUpdateQuestion}
            />
          ))}
        </div>
      )}
    </div>
  );
}
