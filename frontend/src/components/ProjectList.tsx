import { useState } from 'react';
import {
  Clock,
  FileText,
  FolderOpen,
  ListChecks,
  MessageSquareMore,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AnalysisResponse,
  BriefUpdatePayload,
  ProjectBriefStateResponse,
  ProjectRecord,
  QuestionListResponse,
  QuestionUpdatePayload,
  RequirementCreatePayload,
  RequirementRecord,
  RequirementUpdatePayload,
} from '../types/project';
import { AnalysisDashboard } from './AnalysisDashboard';
import { BriefEditor } from './BriefEditor';
import { ClarificationWorkspace } from './ClarificationWorkspace';

type WorkspaceSubTab = 'analysis' | 'clarification' | 'brief';

interface ProjectListProps {
  projects: ProjectRecord[];
  selectedProject: ProjectRecord | null;
  selectedAnalysis: AnalysisResponse | null;
  selectedQuestions: QuestionListResponse | null;
  selectedBriefState: ProjectBriefStateResponse | null;
  loading: boolean;
  loadingAnalysis: boolean;
  loadingQuestions: boolean;
  loadingBrief: boolean;
  analyzing: boolean;
  revalidating: boolean;
  regeneratingQuestions: boolean;
  generatingBrief: boolean;
  savingBrief: boolean;
  exportingPdf: boolean;
  analysisError: string | null;
  onSelectProject: (project: ProjectRecord) => void;
  onRunAnalysis: (projectId: string) => void;
  onCreateRequirement: (
    projectId: string,
    payload: RequirementCreatePayload
  ) => Promise<RequirementRecord>;
  onUpdateRequirement: (
    projectId: string,
    requirementId: string,
    payload: RequirementUpdatePayload
  ) => Promise<RequirementRecord>;
  onSaveAnswer: (projectId: string, questionId: string, answerText: string) => Promise<void>;
  onUpdateQuestion: (
    projectId: string,
    questionId: string,
    payload: QuestionUpdatePayload
  ) => Promise<void>;
  onRevalidate: (projectId: string) => Promise<void>;
  onRegenerateQuestions: (projectId: string) => Promise<void>;
  onGenerateBrief: (projectId: string) => Promise<void>;
  onSaveBrief: (projectId: string, payload: BriefUpdatePayload) => Promise<void>;
  onExportBrief: (projectId: string, format: 'pdf' | 'markdown') => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onRefresh: () => void;
}

const STATUS_LABELS: Record<ProjectRecord['status'], string> = {
  draft: 'Draft',
  analyzed: 'Analyzed',
  clarifying: 'Clarifying',
  in_review: 'In Review',
  approved: 'Approved',
};

export function ProjectList({
  projects,
  selectedProject,
  selectedAnalysis,
  selectedQuestions,
  selectedBriefState,
  loading,
  loadingAnalysis,
  loadingQuestions,
  loadingBrief,
  analyzing,
  revalidating,
  regeneratingQuestions,
  generatingBrief,
  savingBrief,
  exportingPdf,
  analysisError,
  onSelectProject,
  onRunAnalysis,
  onCreateRequirement,
  onUpdateRequirement,
  onSaveAnswer,
  onUpdateQuestion,
  onRevalidate,
  onRegenerateQuestions,
  onGenerateBrief,
  onSaveBrief,
  onExportBrief,
  onDeleteProject,
  onRefresh,
}: ProjectListProps) {
  const [subTab, setSubTab] = useState<WorkspaceSubTab>('analysis');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const openQuestionsCount = selectedQuestions?.open_count ?? 0;
  const latestBriefVersion = selectedBriefState?.latest_brief?.version ?? null;

  return (
    <section aria-labelledby="projects-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="projects-heading" className="text-xl font-bold text-slate-900">
            Saved Projects &amp; Discovery Workspace
          </h2>
          <p className="text-sm text-slate-600">
            End-to-end request-to-brief workflow: analyse with Assumption Guard, clarify open
            decisions, then edit and export the brief.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">No projects saved yet</h3>
          <p className="mt-1 text-sm text-slate-500">
            Submit a client request in New Intake to save and analyse your first website project.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            {projects.map((project) => {
              const isSelected = selectedProject?.project_id === project.project_id;
              return (
                <button
                  key={project.project_id}
                  type="button"
                  onClick={() => onSelectProject(project)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {project.client?.name || 'Untitled Client Request'}
                    </p>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        project.status === 'approved'
                          ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                          : 'border-slate-300 bg-slate-100 text-slate-700'
                      }`}
                    >
                      {STATUS_LABELS[project.status]}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                    {project.original_request}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {new Date(project.created_at).toLocaleString()}
                    </span>
                    {project.project_type && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                        {project.project_type.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8">
            {selectedProject ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedProject.client?.name || 'Untitled Client Request'}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      ID: {selectedProject.project_id}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        selectedProject.status === 'approved'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-blue-200 bg-blue-50 text-blue-800'
                      }`}
                    >
                      Status: {STATUS_LABELS[selectedProject.status]}
                    </span>
                    {!confirmingDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        title="Delete project record (Section 12.2 data retention)"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
                        <span className="font-medium text-red-800">Delete permanently?</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProject(selectedProject.project_id);
                            setConfirmingDelete(false);
                          }}
                          className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white hover:bg-red-700"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDelete(false)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                        >
                          No
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <dl className="my-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Website Context
                    </dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selectedAnalysis?.project_type_label ||
                        (selectedProject.project_type
                          ? selectedProject.project_type.replace(/_/g, ' ')
                          : 'Will be detected on analysis')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Client Contact
                    </dt>
                    <dd className="mt-0.5 text-slate-800">
                      {selectedProject.client?.contact || 'Not provided'}
                    </dd>
                  </div>
                </dl>

                {/* Workflow Sub-Tabs: Screen 2 (Analysis) | Screen 3 (Clarification) | Screen 4 (Brief) */}
                <div
                  role="tablist"
                  aria-label="Project discovery steps"
                  className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === 'analysis'}
                    onClick={() => setSubTab('analysis')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      subTab === 'analysis'
                        ? 'bg-[#0F1E3A] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ListChecks className="h-4 w-4" aria-hidden="true" />
                    1. Requirement Analysis
                    {selectedAnalysis && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                        {selectedAnalysis.requirements.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === 'clarification'}
                    onClick={() => setSubTab('clarification')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      subTab === 'clarification'
                        ? 'bg-[#0F1E3A] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <MessageSquareMore className="h-4 w-4" aria-hidden="true" />
                    2. Clarification
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        subTab === 'clarification'
                          ? 'bg-white/20 text-white'
                          : openQuestionsCount > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {openQuestionsCount} open
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={subTab === 'brief'}
                    onClick={() => setSubTab('brief')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      subTab === 'brief'
                        ? 'bg-[#0F1E3A] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    3. Project Brief &amp; PDF
                    {latestBriefVersion !== null && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]">
                        v{latestBriefVersion}
                      </span>
                    )}
                  </button>
                </div>

                {subTab === 'analysis' ? (
                  <AnalysisDashboard
                    originalRequest={selectedProject.original_request}
                    analysis={selectedAnalysis}
                    loading={loadingAnalysis}
                    analyzing={analyzing}
                    error={analysisError}
                    onRunAnalysis={() => onRunAnalysis(selectedProject.project_id)}
                    onCreateRequirement={(payload) =>
                      onCreateRequirement(selectedProject.project_id, payload)
                    }
                    onUpdateRequirement={(reqId, payload) =>
                      onUpdateRequirement(selectedProject.project_id, reqId, payload)
                    }
                  />
                ) : subTab === 'clarification' ? (
                  <ClarificationWorkspace
                    projectTitle={selectedProject.client?.name || 'Website Project'}
                    clientContact={selectedProject.client?.contact}
                    questionsData={selectedQuestions}
                    loading={loadingQuestions}
                    revalidating={revalidating}
                    regenerating={regeneratingQuestions}
                    onSaveAnswer={(qId, text) =>
                      onSaveAnswer(selectedProject.project_id, qId, text)
                    }
                    onUpdateQuestion={(qId, payload) =>
                      onUpdateQuestion(selectedProject.project_id, qId, payload)
                    }
                    onRevalidate={() => onRevalidate(selectedProject.project_id)}
                    onRegenerate={() => onRegenerateQuestions(selectedProject.project_id)}
                  />
                ) : (
                  <BriefEditor
                    briefState={selectedBriefState}
                    loading={loadingBrief}
                    generating={generatingBrief}
                    saving={savingBrief}
                    exporting={exportingPdf}
                    onGenerateBrief={() => onGenerateBrief(selectedProject.project_id)}
                    onSaveBrief={(payload) => onSaveBrief(selectedProject.project_id, payload)}
                    onExportBrief={(format) => onExportBrief(selectedProject.project_id, format)}
                  />
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Select a project on the left to inspect its preserved request and discovery
                workspace.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
