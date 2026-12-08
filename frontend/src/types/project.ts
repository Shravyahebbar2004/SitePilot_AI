export interface ClientSummary {
  client_id: string;
  name: string;
  contact: string | null;
  business_type: string | null;
}

export interface ProjectRecord {
  project_id: string;
  client_id: string | null;
  original_request: string;
  project_type: string | null;
  status: 'draft' | 'analyzed' | 'clarifying' | 'in_review' | 'approved';
  created_at: string;
  updated_at: string;
  client: ClientSummary | null;
}

export interface ProjectCreatePayload {
  business_name?: string;
  contact?: string;
  business_type?: string;
  project_type?: string;
  original_request: string;
}

export interface ProjectListResponse {
  projects: ProjectRecord[];
  total: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  database: string;
  database_detail: string;
  auth_configured: boolean;
  ai_configured: boolean;
}

export type RequirementStatus =
  | 'confirmed'
  | 'ambiguous'
  | 'missing'
  | 'potential_conflict'
  | 'flagged_review';

export interface EvidenceRecord {
  evidence_id: string;
  requirement_id: string;
  source_type: string;
  source_text: string;
  source_reference: string | null;
  is_verified: boolean;
  created_at: string;
}

export interface RequirementRecord {
  requirement_id: string;
  project_id: string;
  item: string;
  category: string;
  status: RequirementStatus;
  explanation: string | null;
  priority: 'high' | 'medium' | 'low';
  created_at: string;
  evidence_items: EvidenceRecord[];
}

export interface ClassificationCounts {
  confirmed: number;
  ambiguous: number;
  missing: number;
  potential_conflict: number;
  flagged_review: number;
}

export interface ValidationWarning {
  requirement_id: string | null;
  item: string;
  code: string;
  message: string;
}

export interface AnalysisMetadata {
  provider: string;
  model: string;
  prompt_version: string;
  analyzed_at: string;
}

export interface AnalysisResponse {
  project_id: string;
  project_type: string | null;
  project_type_label: string | null;
  stated_objective: string | null;
  status: ProjectRecord['status'];
  counts: ClassificationCounts;
  requirements: RequirementRecord[];
  validation_warnings: ValidationWarning[];
  metadata: AnalysisMetadata | null;
}

export interface RequirementCreatePayload {
  item: string;
  category: 'functional' | 'technical' | 'design_content' | 'business_timeline';
  status: RequirementStatus;
  explanation: string;
  priority: 'high' | 'medium' | 'low';
  source_note?: string;
}

export interface RequirementUpdatePayload {
  item?: string;
  category?: string;
  status?: RequirementStatus;
  explanation?: string;
  priority?: 'high' | 'medium' | 'low';
  review_note?: string;
}

export type QuestionStatus = 'open' | 'answered' | 'dismissed';

export interface AnswerRecord {
  answer_id: string;
  question_id: string;
  answer_text: string;
  answered_at: string;
}

export interface QuestionRecord {
  question_id: string;
  project_id: string;
  related_requirement_id: string | null;
  related_requirement_item: string | null;
  related_requirement_status: string | null;
  question_text: string;
  priority: 'high' | 'medium' | 'low';
  status: QuestionStatus;
  created_at: string;
  answers: AnswerRecord[];
}

export interface QuestionListResponse {
  project_id: string;
  total: number;
  open_count: number;
  answered_count: number;
  questions: QuestionRecord[];
}

export interface QuestionUpdatePayload {
  question_text?: string;
  priority?: 'high' | 'medium' | 'low';
  status?: QuestionStatus;
}

export interface ReanalyzeResponse {
  project_id: string;
  updated_requirement_ids: string[];
  newly_attached_answers: number;
  analysis: AnalysisResponse;
  questions: QuestionListResponse;
}

export type ApprovalStatus = 'draft' | 'in_review' | 'approved';

export interface BriefScopeItem {
  item: string;
  category: string;
  evidence_summary: string;
}

export interface BriefPendingItem {
  item: string;
  status: string;
  priority: string;
  reason: string;
}

export interface DeliverableItem {
  label: string;
  checked: boolean;
  source: string;
}

export interface BriefContent {
  title: string;
  overview: string;
  project_type: string | null;
  confirmed_scope: BriefScopeItem[];
  to_be_confirmed: BriefPendingItem[];
  deliverables_checklist: DeliverableItem[];
  unresolved_conflicts: string[];
  team_notes: string;
}

export interface BriefVersionSummary {
  brief_id: string;
  version: number;
  approval_status: ApprovalStatus;
  updated_at: string;
}

export interface BriefRecord {
  brief_id: string;
  project_id: string;
  version: number;
  content: BriefContent;
  approval_status: ApprovalStatus;
  updated_at: string;
}

export interface ProjectBriefStateResponse {
  project_id: string;
  latest_brief: BriefRecord | null;
  versions: BriefVersionSummary[];
}

export interface BriefUpdatePayload {
  content?: BriefContent;
  approval_status?: ApprovalStatus;
}
