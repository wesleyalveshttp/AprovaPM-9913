export type KnowledgeLevel = 'basico' | 'intermediario' | 'avancado';
export type AiTutorTone = 'paciente_didatico' | 'direto_objetivo' | 'socratico';
export type EditalStatus = 'pendente_validacao' | 'validado_edital' | 'personalizado';
export type StudyStatus = 'nao_iniciado' | 'em_estudo' | 'revisar' | 'dominado';
export type DifficultyLevel = 'facil' | 'medio' | 'dificil';
export type SourceType =
  | 'edital'
  | 'lei'
  | 'prova_oficial'
  | 'apostila_oficial'
  | 'sumula'
  | 'outro';
export type SessionType =
  | 'teoria'
  | 'exercicios'
  | 'revisao'
  | 'simulado'
  | 'professor_ia';
export type QuestionOrigin = 'oficial' | 'ia_aocp' | 'manual';
export type ExamMode = 'disciplina' | 'assunto' | 'aleatorio' | 'completo' | 'revisao';
export type ExamStatus = 'em_andamento' | 'finalizado' | 'cancelado';
export type RevisionStatus = 'pendente' | 'em_revisao' | 'dominada';
export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: 'owner' | 'admin' | 'student';
  knowledge_level: KnowledgeLevel;
  daily_goal_minutes: number;
  daily_question_goal: number;
  priority_subject_name: string;
  target_exam: string;
  exam_board: string;
  ai_tutor_tone: AiTutorTone;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  description: string | null;
  edital_status: EditalStatus;
  priority_weight: number;
  is_priority: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  topic_count?: number;
  question_count?: number;
}

export interface Topic {
  id: string;
  user_id: string;
  subject_id: string;
  name: string;
  edital_reference: string | null;
  notes: string | null;
  edital_status: EditalStatus;
  study_status: StudyStatus;
  difficulty: DifficultyLevel;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface OfficialSource {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  source_type: SourceType;
  issuer: string | null;
  reference_year: number | null;
  source_url: string | null;
  content_excerpt: string;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  session_type: SessionType;
  planned_date: string;
  duration_minutes: number;
  completed: boolean;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  subject_name?: string;
  topic_name?: string;
}

export interface OptionsExplanation {
  A?: string;
  B?: string;
  C?: string;
  D?: string;
  E?: string;
}

export interface Question {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  official_source_id: string | null;
  origin: QuestionOrigin;
  exam_board: string;
  exam_year: number | null;
  difficulty: DifficultyLevel;
  statement: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e: string;
  correct_option: OptionLetter;
  explanation: string;
  options_explanation: OptionsExplanation;
  ai_provider: string | null;
  ai_model: string | null;
  created_at: string;
  subject_name?: string;
  topic_name?: string;
}

export interface ExamAttempt {
  id: string;
  user_id: string;
  title: string;
  mode: ExamMode;
  subject_id: string | null;
  topic_id: string | null;
  status: ExamStatus;
  time_limit_minutes: number;
  elapsed_seconds: number;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  score_percent: number;
  question_ids: string[];
  started_at: string;
  finished_at: string | null;
  subject_name?: string;
}

export interface ExamAnswer {
  id: string;
  user_id: string;
  attempt_id: string;
  question_id: string;
  selected_option: OptionLetter | null;
  is_correct: boolean;
  answered_at: string | null;
  question?: Question;
}

export interface ChatConversation {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
  subject_name?: string;
}

export interface ChatMessage {
  id: string;
  user_id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata: {
    hasSufficientSources?: boolean;
    sourceTitles?: string[];
    questionOriginNote?: string;
  };
  ai_provider: string | null;
  ai_model: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  created_at: string;
}

export interface RevisionItem {
  id: string;
  user_id: string;
  question_id: string;
  subject_id: string | null;
  topic_id: string | null;
  error_count: number;
  last_selected_option: OptionLetter | null;
  difficulty_rating: DifficultyLevel;
  status: RevisionStatus;
  next_review_at: string;
  last_reviewed_at: string | null;
  personal_notes: string | null;
  created_at: string;
  updated_at: string;
  question?: Question;
  subject_name?: string;
  topic_name?: string;
}

export interface AppConfigStatus {
  supabaseConfigured: boolean;
  adminEmailConfigured: boolean;
  aiProvider: 'gemini' | 'openai';
  aiModel: string;
  aiConfigured: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  aiDailyLimit: number;
}

export interface DashboardSummary {
  profile: Profile;
  studiedMinutesToday: number;
  studiedMinutesWeek: number;
  questionsAnsweredTotal: number;
  questionsCorrectTotal: number;
  questionsWrongTotal: number;
  questionsUnansweredTotal: number;
  accuracyPercent: number;
  examsCompleted: number;
  pendingRevisions: number;
  subjectCount: number;
  validatedSubjectCount: number;
  officialSourcesCount: number;
  recentAttempts: ExamAttempt[];
  todaySessions: StudySession[];
  aiUsageToday: {
    requests: number;
    limit: number;
    totalTokens: number;
  };
}

export interface SubjectStat {
  subject_id: string | null;
  subject_name: string;
  answered: number;
  correct: number;
  wrong: number;
  unanswered: number;
  accuracy: number;
  study_minutes: number;
  pending_revisions: number;
  topics: Array<{
    topic_id: string | null;
    topic_name: string;
    answered: number;
    correct: number;
    wrong: number;
    accuracy: number;
  }>;
}

export type AppPage =
  | 'dashboard'
  | 'tutor'
  | 'subjects'
  | 'exams'
  | 'history'
  | 'stats'
  | 'plan'
  | 'revision'
  | 'settings';
