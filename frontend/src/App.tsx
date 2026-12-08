import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { AuthPanel } from './components/AuthPanel';
import { IntakeForm } from './components/IntakeForm';
import { LandingPage } from './components/LandingPage';
import { Navbar, type ActiveTab } from './components/Navbar';
import { ProjectList } from './components/ProjectList';
import { api } from './lib/api';
import { supabase } from './lib/supabase';
import type {
  AnalysisResponse,
  BriefUpdatePayload,
  ProjectBriefStateResponse,
  ProjectCreatePayload,
  ProjectRecord,
  QuestionListResponse,
  QuestionUpdatePayload,
  RequirementCreatePayload,
  RequirementRecord,
  RequirementUpdatePayload,
} from './types/project';

type PublicView = 'landing' | 'signin' | 'signup';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [publicView, setPublicView] = useState<PublicView>('landing');
  const [activeTab, setActiveTab] = useState<ActiveTab>('intake');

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

  const handleCreateRequirement = async (
    projectId: string,
    payload: RequirementCreatePayload
  ): Promise<RequirementRecord> => {
    if (!session?.access_token) {
      throw new Error('You must be signed in to add a requirement.');
    }
    const created = await api.createRequirement(projectId, payload, session.access_token);
    await loadProjectRequirements(projectId, session.access_token);
    setBannerMessage(`Manual requirement added: "${created.item}".`);
    return created;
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
    // Automatically attach client answer as verified evidence and revalidate (Screen 3 wireframe)
    const result = await api.reanalyzeProject(projectId, session.access_token);
    setSelectedAnalysis(result.analysis);
    setSelectedQuestions(result.questions);
    syncProjectStatus(projectId, result.analysis.status, result.analysis.project_type);
    setBannerMessage(
      `Client answer saved and revalidated (${result.updated_requirement_ids.length} requirement updated with traceable evidence).`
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

  const handleExportBrief = async (
    projectId: string,
    format: 'pdf' | 'markdown'
  ): Promise<void> => {
    if (!session?.access_token) return;
    setExportingPdf(true);
    setBannerError(null);
    try {
      const { blob, filename } = await api.exportBrief(projectId, format, session.access_token);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBannerMessage(`Exported ${format.toUpperCase()}: ${filename}`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Export failed.');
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
    setPublicView('landing');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        userEmail={session?.user?.email ?? null}
        projectCount={projects.length}
        onSignOut={handleSignOut}
        onOpenAuth={(mode) => setPublicView(mode)}
        onLogoClick={() => {
          if (session) {
            setActiveTab('intake');
          } else {
            setPublicView('landing');
          }
        }}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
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
          <div className="py-16 text-center text-sm text-slate-500">Loading workspace...</div>
        ) : !session ? (
          publicView === 'landing' ? (
            <LandingPage onOpenAuth={(mode) => setPublicView(mode)} />
          ) : (
            <AuthPanel
              initialMode={publicView}
              onBack={() => setPublicView('landing')}
            />
          )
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
            onCreateRequirement={handleCreateRequirement}
            onUpdateRequirement={handleUpdateRequirement}
            onSaveAnswer={handleSaveAnswer}
            onUpdateQuestion={handleUpdateQuestion}
            onRevalidate={handleRevalidate}
            onRegenerateQuestions={handleRegenerateQuestions}
            onGenerateBrief={handleGenerateBrief}
            onSaveBrief={handleSaveBrief}
            onExportBrief={handleExportBrief}
            onDeleteProject={handleDeleteProject}
            onRefresh={() => session.access_token && void fetchProjects(session.access_token)}
          />
        ) : (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">About Right Click AI</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Right Click AI is Team Right Click&apos;s structured discovery copilot. It turns
              informal website inquiries into clear, auditable, development-ready project briefs
              across four requirement domains — Functional Deliverables, Technical Constraints,
              Design &amp; Content Preferences, and Business Context &amp; Timeline.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Assumption Guard &amp; Data Integrity</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Every client&apos;s original request is stored immutably. Quoted phrases are
                  verified verbatim against source text, and ungrounded inferences are quarantined
                  from Confirmed scope.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-900">Mandatory Human Oversight</h3>
                <p className="mt-1 text-xs text-slate-600">
                  AI output is always a provisional draft. Team Right Click reviews evidence,
                  resolves open decisions with the client, and explicitly approves briefs prior to
                  estimation or development.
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
