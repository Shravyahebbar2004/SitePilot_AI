import type {
  AnalysisResponse,
  AnswerRecord,
  BriefRecord,
  BriefUpdatePayload,
  HealthResponse,
  ProjectBriefStateResponse,
  ProjectCreatePayload,
  ProjectListResponse,
  ProjectRecord,
  QuestionListResponse,
  QuestionRecord,
  QuestionUpdatePayload,
  ReanalyzeResponse,
  RequirementCreatePayload,
  RequirementRecord,
  RequirementUpdatePayload,
} from '../types/project';

function resolveApiBaseUrl(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return 'http://localhost:8001';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (cleaned.startsWith('localhost') || cleaned.startsWith('127.0.0.1')) {
    return `http://${cleaned}`;
  }
  return `https://${cleaned}`;
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL as string | undefined);

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    if (contentType.includes('application/json')) {
      try {
        const errBody = await response.json();
        if (typeof errBody?.detail === 'string') {
          detail = errBody.detail;
        } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
          detail = errBody.detail[0].msg;
        }
      } catch {
        // Keep fallback message
      }
    }
    throw new Error(detail);
  }

  if (!contentType.includes('application/json')) {
    throw new Error(
      `Backend API at ${API_BASE_URL} returned HTML instead of JSON. Verify VITE_API_BASE_URL points to your Backend Vercel URL and disable Deployment Protection on the backend project.`
    );
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/v1/health'),

  listProjects: (accessToken: string) =>
    requestJson<ProjectListResponse>('/api/v1/projects', { method: 'GET' }, accessToken),

  getProject: (projectId: string, accessToken: string) =>
    requestJson<ProjectRecord>(`/api/v1/projects/${projectId}`, { method: 'GET' }, accessToken),

  createProject: (payload: ProjectCreatePayload, accessToken: string) =>
    requestJson<ProjectRecord>(
      '/api/v1/projects',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      accessToken
    ),

  deleteProject: async (projectId: string, accessToken: string): Promise<void> => {
    const response = await fetch(`${API_BASE_URL}/api/v1/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(`Failed to delete project (status ${response.status})`);
    }
  },

  analyzeProject: (projectId: string, accessToken: string) =>
    requestJson<AnalysisResponse>(
      `/api/v1/projects/${projectId}/analyze`,
      { method: 'POST' },
      accessToken
    ),

  getProjectRequirements: (projectId: string, accessToken: string) =>
    requestJson<AnalysisResponse>(
      `/api/v1/projects/${projectId}/requirements`,
      { method: 'GET' },
      accessToken
    ),

  createRequirement: (
    projectId: string,
    payload: RequirementCreatePayload,
    accessToken: string
  ) =>
    requestJson<RequirementRecord>(
      `/api/v1/projects/${projectId}/requirements`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      accessToken
    ),

  updateRequirement: (
    projectId: string,
    requirementId: string,
    payload: RequirementUpdatePayload,
    accessToken: string
  ) =>
    requestJson<RequirementRecord>(
      `/api/v1/projects/${projectId}/requirements/${requirementId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      accessToken
    ),

  getProjectQuestions: (projectId: string, accessToken: string) =>
    requestJson<QuestionListResponse>(
      `/api/v1/projects/${projectId}/questions`,
      { method: 'GET' },
      accessToken
    ),

  regenerateQuestions: (projectId: string, accessToken: string) =>
    requestJson<QuestionListResponse>(
      `/api/v1/projects/${projectId}/questions/generate`,
      { method: 'POST' },
      accessToken
    ),

  updateQuestion: (
    questionId: string,
    payload: QuestionUpdatePayload,
    accessToken: string
  ) =>
    requestJson<QuestionRecord>(
      `/api/v1/questions/${questionId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      accessToken
    ),

  submitQuestionAnswer: (
    questionId: string,
    answerText: string,
    accessToken: string
  ) =>
    requestJson<AnswerRecord>(
      `/api/v1/questions/${questionId}/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ answer_text: answerText }),
      },
      accessToken
    ),

  reanalyzeProject: (projectId: string, accessToken: string) =>
    requestJson<ReanalyzeResponse>(
      `/api/v1/projects/${projectId}/reanalyze`,
      { method: 'POST' },
      accessToken
    ),

  getProjectBrief: (projectId: string, accessToken: string) =>
    requestJson<ProjectBriefStateResponse>(
      `/api/v1/projects/${projectId}/brief`,
      { method: 'GET' },
      accessToken
    ),

  generateProjectBrief: (projectId: string, accessToken: string) =>
    requestJson<BriefRecord>(
      `/api/v1/projects/${projectId}/brief`,
      { method: 'POST' },
      accessToken
    ),

  updateProjectBrief: (
    projectId: string,
    payload: BriefUpdatePayload,
    accessToken: string
  ) =>
    requestJson<BriefRecord>(
      `/api/v1/projects/${projectId}/brief`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      accessToken
    ),

  exportBrief: async (
    projectId: string,
    format: 'pdf' | 'markdown',
    accessToken: string
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(
      `${API_BASE_URL}/api/v1/projects/${projectId}/export?format=${format}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (!response.ok) {
      throw new Error(`Export failed with status ${response.status}`);
    }
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const ext = format === 'markdown' ? 'md' : 'pdf';
    const filename = match?.[1] || `rightclick-ai-brief-${projectId.slice(0, 8)}.${ext}`;
    const blob = await response.blob();
    return { blob, filename };
  },
};
