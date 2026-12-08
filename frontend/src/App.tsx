import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Cpu, Database, Server } from 'lucide-react';
import { AuthPanel } from './components/AuthPanel';
import { IntakeForm } from './components/IntakeForm';
import { Navbar, type ActiveTab } from './components/Navbar';
import { ProjectList } from './components/ProjectList';
import { api } from './lib/api';
import { supabase } from './lib/supabase';
import type {
  AnalysisResponse,
  BriefUpdatePayload,
  HealthResponse,
  ProjectBriefStateResponse,
  ProjectCreatePayload,
  ProjectRecord,
  QuestionListResponse,
  QuestionUpdatePayload,
  RequirementRecord,
  RequirementUpdatePayload,
} from './types/project';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('intake');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedProject, setSelectedProject] = useState<ProjectRecord | null>(null);
  const [selectedAnalysis, setSelectedAnalysis] = useState<AnalysisResponse | null>(null);
  const [selectedQuestions, setSelectedQuestions] = useState<QuestionListResponse | null>(null);
  const [selectedBriefState, setSelectedBriefState] =
    useState<ProjectBriefStateResponse | null>(null);

  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [regeneratingQuestions, setRegeneratingQuestions] = useState(false);
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    try {
      const result = await api.getHealth();
      setHealth(result);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Backend API unreachable');
    }
  }, []);

  const loadProjectRequirements = useCallback(
    async (projectId: string, accessToken: string) => {
      setLoadingAnalysis(true);
      setAnalysisError(null);
      try {
        const result = await api.getProjectRequirements(projectId, accessToken);
        setSelectedAnalysis(result);
      } catch (err) {
        setSelectedAnalysis(null);
        setAnalysisError(err instanceof Error ? err.message : 'Failed to load requirements.');
      } finally {
        setLoadingAnalysis(false);
      }
    },
    []
  );

  const loadProjectQuestions = useCallback(async (projectId: string, accessToken: string) => {
    setLoadingQuestions(true);
    try {
      const result = await api.getProjectQuestions(projectId, accessToken);
      setSelectedQuestions(result);
    } catch {
      setSelectedQuestions(null);
    } finally {
      setLoadingQuestions(false);
    }
  }, []);

  const loadProjectBrief = useCallback(async (projectId: string, accessToken: string) => {
    setLoadingBrief(true);
    try {
      const result = await api.getProjectBrief(projectId, accessToken);
      setSelectedBriefState(result);
    } catch {
      setSelectedBriefState(null);
    } finally {
      setLoadingBrief(false);
    }
  }, []);

  const fetchProjects = useCallback(async (accessToken: string) => {
    setLoadingProjects(true);
    setBannerError(null);
    try {
      const response = await api.listProjects(accessToken);
      setProjects(response.projects);
      setSelectedProject((current) => {
        if (!current) return response.projects[0] ?? null;
        return (
          response.projects.find((item) => item.project_id === current.project_id) ??
          response.projects[0] ??
          null
        );
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load projects.');
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.access_token) {
      void fetchProjects(session.access_token);
    } else {
      setProjects([]);
      setSelectedProject(null);
      setSelectedAnalysis(null);
      setSelectedQuestions(null);
      setSelectedBriefState(null);
    }
  }, [session?.access_token, fetchProjects]);

  useEffect(() => {
    if (session?.access_token && selectedProject) {
      void loadProjectRequirements(selectedProject.project_id, session.access_token);
      void loadProjectQuestions(selectedProject.project_id, session.access_token);
      void loadProjectBrief(selectedProject.project_id, session.access_token);
    } else {
      setSelectedAnalysis(null);
      setSelectedQuestions(null);
      setSelectedBriefState(null);
    }
  }, [
    selectedProject?.project_id,
    session?.access_token,
    loadProjectRequirements,
    loadProjectQuestions,
    loadProjectBrief,
  ]);

  const syncProjectStatus = (
    projectId: string,
    status: ProjectRecord['status'],
    projectType?: string | null
  ) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.project_id === projectId
          ? { ...p, status, project_type: projectType ?? p.project_type }
          : p
      )
    );
    setSelectedProject((prev) =>
      prev && prev.project_id === projectId
        ? { ...prev, status, project_type: projectType ?? prev.project_type }
        : prev
    );
  };

  const handleRunAnalysis = async (projectId: string) => {
    if (!session?.access_token) return;
    setAnalyzing(true);
    setAnalysisError(null);
    setBannerMessage(null);
    try {
      const result = await api.analyzeProject(projectId, session.access_token);
      setSelectedAnalysis(result);
      syncProjectStatus(projectId, result.status, result.project_type);
      await loadProjectQuestions(projectId, session.access_token);
      setBannerMessage(
        `Analysis complete: ${result.requirements.length} requirements validated and clarification questions generated.`
      );
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCreateProject = async (
    payload: ProjectCreatePayload,
    runAnalysisImmediately: boolean
  ): Promise<void> => {
    if (!session?.access_token) {
      throw new Error('You must be signed in to create a project.');
    }
    setBannerMessage(null);
    setBannerError(null);
    setAnalysisError(null);

    const created = await api.createProject(payload, session.access_token);
    setProjects((prev) => [created, ...prev]);
    setSelectedProject(created);
    setSelectedAnalysis(null);
    setSelectedQuestions(null);
    setSelectedBriefState(null);
    setActiveTab('projects');

    if (!runAnalysisImmediately) {
      setBannerMessage(
        `Project draft saved (${created.client?.name || 'Untitled'}). Original request preserved.`
      );
      return;
    }

    setAnalyzing(true);
    try {
      const analysis = await api.analyzeProject(created.project_id, session.access_token);
      setSelectedAnalysis(analysis);
      syncProjectStatus(created.project_id, analysis.status, analysis.project_type);
      await loadProjectQuestions(created.project_id, session.access_token);
      setBannerMessage(
        `Project analysed: ${analysis.requirements.length} requirements validated with Assumption Guard.`
      );
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'AI analysis failed, but your original request was safely saved.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateRequirement = async (
    projectId: string,
    requirementId: string,
    payload: RequirementUpdatePayload
  ): Promise<RequirementRecord> => {
    if (!session?.access_token) {
      throw new Error('You must be signed in to save a review.');
    }
    const updated = await api.updateRequirement(
      projectId,
      requirementId,
      payload,
      session.access_token
    );
    await loadProjectRequirements(projectId, session.access_token);
    setBannerMessage(`Human review saved for "${updated.item}".`);
    return updated;
  };

  const handleSaveAnswer = async (
    projectId: string,
    questionId: string,
    answerText: string
  ): Promise<void> => {
    if (!session?.access_token) return;
    setBannerError(null);
    await api.submitQuestionAnswer(questionId, answerText, session.access_token);
    await loadProjectQuestions(projectId, session.access_token);
    setBannerMessage(
      'Client answer saved to revision history. Click "Revalidate requirements" to attach it as verified evidence.'
    );
  };

  const handleUpdateQuestion = async (
    projectId: string,
    questionId: string,
    payload: QuestionUpdatePayload
  ): Promise<void> => {
    if (!session?.access_token) return;
    await api.updateQuestion(questionId, payload, session.access_token);
    await loadProjectQuestions(projectId, session.access_token);
  };

  const handleRevalidate = async (projectId: string): Promise<void> => {
    if (!session?.access_token) return;
    setRevalidating(true);
    setBannerError(null);
    try {
      const result = await api.reanalyzeProject(projectId, session.access_token);
      setSelectedAnalysis(result.analysis);
      setSelectedQuestions(result.questions);
      syncProjectStatus(projectId, result.analysis.status, result.analysis.project_type);
      setBannerMessage(
        `Revalidation complete: ${result.updated_requirement_ids.length} requirement(s) updated with ${result.newly_attached_answers} new verified client answer(s).`
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Revalidation failed.');
    } finally {
      setRevalidating(false);
    }
  };

  const handleRegenerateQuestions = async (projectId: string): Promise<void> => {
    if (!session?.access_token) return;
    setRegeneratingQuestions(true);
    setBannerError(null);
    try {
      const result = await api.regenerateQuestions(projectId, session.access_token);
      setSelectedQuestions(result);
      setBannerMessage(`Clarification questions refreshed (${result.open_count} open).`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to regenerate questions.');
    } finally {
      setRegeneratingQuestions(false);
    }
  };

  const handleGenerateBrief = async (projectId: string): Promise<void> => {
    if (!session?.access_token) return;
    setGeneratingBrief(true);
    setBannerError(null);
    try {
      const generated = await api.generateProjectBrief(projectId, session.access_token);
      await loadProjectBrief(projectId, session.access_token);
      setBannerMessage(`Project brief v${generated.version} compiled as a reviewable draft.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to generate project brief.');
    } finally {
      setGeneratingBrief(false);
    }
  };

  const handleSaveBrief = async (
    projectId: string,
    payload: BriefUpdatePayload
  ): Promise<void> => {
    if (!session?.access_token) return;
    setSavingBrief(true);
    setBannerError(null);
    try {
      const saved = await api.updateProjectBrief(projectId, payload, session.access_token);
      await loadProjectBrief(projectId, session.access_token);
      if (payload.approval_status === 'approved') {
        syncProjectStatus(projectId, 'approved');
        setBannerMessage(`Brief v${saved.version} explicitly approved for estimation.`);
      } else if (payload.approval_status === 'in_review') {
        syncProjectStatus(projectId, 'in_review');
        setBannerMessage(`Brief v${saved.version} marked In Review.`);
      } else {
        setBannerMessage(`Saved edits to brief v${saved.version}.`);
      }
    } finally {
      setSavingBrief(false);
    }
  };

  const handleExportPdf = async (projectId: string): Promise<void> => {
    if (!session?.access_token) return;
    setExportingPdf(true);
    setBannerError(null);
    try {
      const { blob, filename } = await api.exportBriefPdf(projectId, session.access_token);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBannerMessage(`Exported PDF: ${filename}`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteProject = async (projectId: string): Promise<void> => {
    if (!session?.access_token) return;
    setBannerError(null);
    try {
      await api.deleteProject(projectId, session.access_token);
      setProjects((prev) => {
        const remaining = prev.filter((p) => p.project_id !== projectId);
        setSelectedProject((current) =>
          current?.project_id === projectId ? (remaining[0] ?? null) : current
        );
        return remaining;
      });
      setBannerMessage('Project and all linked discovery records permanently deleted.');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setBannerMessage(null);
    setBannerError(null);
    setAnalysisError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        userEmail={session?.user?.email ?? null}
        projectCount={projects.length}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Live System Status Strip */}
        <div
          aria-label="System connection status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-xs"
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Server className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Backend API:{' '}
              {health ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red-700">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {healthError || 'Offline'}
                </span>
              )}
            </span>

            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Database className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Supabase DB:{' '}
              {health?.database === 'connected' ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {health?.database_detail || 'Not connected'}
                </span>
              )}
            </span>

            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <Cpu className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Gemini AI:{' '}
              {health?.ai_configured ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Key not set
                </span>
              )}
            </span>
          </div>

          <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
            MVP Ready • Right Click
          </span>
        </div>

        {bannerMessage && (
          <div
            role="status"
            className="mb-5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{bannerMessage}</span>
          </div>
        )}

        {bannerError && (
          <div
            role="alert"
            className="mb-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        )}

        {!authReady ? (
          <div className="py-16 text-center text-sm text-slate-500">Checking session...</div>
        ) : !session ? (
          <AuthPanel />
        ) : activeTab === 'intake' ? (
          <IntakeForm onCreateProject={handleCreateProject} />
        ) : activeTab === 'projects' ? (
          <ProjectList
            projects={projects}
            selectedProject={selectedProject}
            selectedAnalysis={selectedAnalysis}
            selectedQuestions={selectedQuestions}
            selectedBriefState={selectedBriefState}
            loading={loadingProjects}
            loadingAnalysis={loadingAnalysis}
            loadingQuestions={loadingQuestions}
            loadingBrief={loadingBrief}
            analyzing={analyzing}
            revalidating={revalidating}
            regeneratingQuestions={regeneratingQuestions}
            generatingBrief={generatingBrief}
            savingBrief={savingBrief}
            exportingPdf={exportingPdf}
            analysisError={analysisError}
            onSelectProject={setSelectedProject}
            onRunAnalysis={(projectId) => void handleRunAnalysis(projectId)}
            onUpdateRequirement={handleUpdateRequirement}
            onSaveAnswer={handleSaveAnswer}
            onUpdateQuestion={handleUpdateQuestion}
            onRevalidate={handleRevalidate}
            onRegenerateQuestions={handleRegenerateQuestions}
            onGenerateBrief={handleGenerateBrief}
            onSaveBrief={handleSaveBrief}
            onExportPdf={handleExportPdf}
            onDeleteProject={handleDeleteProject}
            onRefresh={() => session.access_token && void fetchProjects(session.access_token)}
          />
        ) : (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">About SitePilot AI</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              SitePilot AI is Right Click&apos;s structured discovery assistant. It turns informal
              client website requests into clear, auditable, development-ready project briefs by
              separating what the client explicitly stated from what remains ambiguous, missing, or
              potentially conflicting.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Data Integrity</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Every client&apos;s original request is stored immutably. AI analysis, client
                  clarification answers, and human-edited briefs are tracked separately.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Human Oversight</h3>
                <p className="mt-1 text-xs text-slate-600">
                  AI output is always a draft. Right Click team members verify evidence, resolve
                  open decisions with the client, and explicitly approve briefs before estimation.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
