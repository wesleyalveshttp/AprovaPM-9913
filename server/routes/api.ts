import { Router, type Response } from 'express';
import { z } from 'zod';
import { getPublicConfigStatus, serverConfig } from '../config.ts';
import { requireAuth, type AuthenticatedRequest } from '../supabase.ts';
import {
  buildQuestionGeneratorPrompt,
  buildTutorSystemInstruction,
} from '../ai/prompts.ts';
import {
  AiProviderError,
  generateStructuredQuestions,
  generateTutorReply,
} from '../ai/provider.ts';

export const apiRouter = Router();

function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: code, message });
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function checkAndGetAiUsageToday(req: AuthenticatedRequest) {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const { data } = await req.supabase!
    .from('ai_usage_logs')
    .select('total_tokens, status')
    .eq('user_id', req.user!.id)
    .gte('created_at', startOfDay.toISOString());

  const rows = data || [];
  const okCount = rows.filter((r) => r.status === 'ok').length;
  const totalTokens = rows.reduce((sum, r) => sum + (Number(r.total_tokens) || 0), 0);
  return {
    requests: okCount,
    limit: serverConfig.aiDailyLimit,
    totalTokens,
    exceeded: okCount >= serverConfig.aiDailyLimit,
  };
}

// ==============================================================================
// Public routes (no secrets returned)
// ==============================================================================

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.get('/config/status', (_req, res) => {
  res.json(getPublicConfigStatus());
});

// All routes below require verified Supabase Auth JWT + ADMIN_EMAIL match
apiRouter.use(requireAuth);

// ==============================================================================
// Profile & Settings
// ==============================================================================

apiRouter.get('/profile', async (req: AuthenticatedRequest, res) => {
  const { data, error } = await req.supabase!
    .from('profiles')
    .select('*')
    .eq('id', req.user!.id)
    .single();

  if (error) {
    console.error('[api] GET /profile:', error);
    return sendError(res, 500, 'PROFILE_LOAD_FAILED', 'Erro ao carregar perfil do aluno.');
  }
  return res.json(data);
});

const updateProfileSchema = z.object({
  full_name: z.string().min(2).max(120).optional(),
  knowledge_level: z.enum(['basico', 'intermediario', 'avancado']).optional(),
  daily_goal_minutes: z.number().int().min(15).max(720).optional(),
  daily_question_goal: z.number().int().min(5).max(200).optional(),
  priority_subject_name: z.string().min(2).max(120).optional(),
  ai_tutor_tone: z.enum(['paciente_didatico', 'direto_objetivo', 'socratico']).optional(),
  onboarding_completed: z.boolean().optional(),
});

apiRouter.patch('/profile', async (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados de perfil inválidos.');
  }

  const { data, error } = await req.supabase!
    .from('profiles')
    .update(parsed.data)
    .eq('id', req.user!.id)
    .select('*')
    .single();

  if (error) {
    console.error('[api] PATCH /profile:', error);
    return sendError(res, 500, 'PROFILE_UPDATE_FAILED', 'Não foi possível salvar suas configurações.');
  }
  return res.json(data);
});

// ==============================================================================
// Dashboard Summary (100% real DB aggregates, zero fake stats)
// ==============================================================================

apiRouter.get('/dashboard', async (req: AuthenticatedRequest, res) => {
  const sb = req.supabase!;
  const uid = req.user!.id;
  const today = new Date().toISOString().slice(0, 10);
  const weekAgoDate = new Date();
  weekAgoDate.setUTCDate(weekAgoDate.getUTCDate() - 6);
  const weekAgo = weekAgoDate.toISOString().slice(0, 10);

  const [
    profileRes,
    sessionsRes,
    attemptsRes,
    revisionsRes,
    subjectsRes,
    sourcesRes,
    aiUsage,
  ] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).single(),
    sb
      .from('study_sessions')
      .select('*, subjects(name), topics(name)')
      .eq('user_id', uid)
      .gte('planned_date', weekAgo)
      .order('planned_date', { ascending: true })
      .order('created_at', { ascending: true }),
    sb
      .from('exam_attempts')
      .select('*, subjects(name)')
      .eq('user_id', uid)
      .order('started_at', { ascending: false })
      .limit(5),
    sb
      .from('revision_queue')
      .select('id, status')
      .eq('user_id', uid)
      .in('status', ['pendente', 'em_revisao']),
    sb.from('subjects').select('id, edital_status').eq('user_id', uid),
    sb.from('official_sources').select('id').eq('user_id', uid),
    checkAndGetAiUsageToday(req),
  ]);

  if (profileRes.error) {
    console.error('[api] GET /dashboard profile:', profileRes.error);
    return sendError(res, 500, 'DASHBOARD_FAILED', 'Erro ao carregar dados do dashboard.');
  }

  const allCompletedAttemptsRes = await sb
    .from('exam_attempts')
    .select('correct_count, wrong_count, unanswered_count, answered_count')
    .eq('user_id', uid)
    .eq('status', 'finalizado');

  const completedAttempts = allCompletedAttemptsRes.data || [];
  const questionsCorrectTotal = completedAttempts.reduce(
    (s, a) => s + (a.correct_count || 0),
    0,
  );
  const questionsWrongTotal = completedAttempts.reduce(
    (s, a) => s + (a.wrong_count || 0),
    0,
  );
  const questionsUnansweredTotal = completedAttempts.reduce(
    (s, a) => s + (a.unanswered_count || 0),
    0,
  );
  const questionsAnsweredTotal = questionsCorrectTotal + questionsWrongTotal;
  const accuracyPercent =
    questionsAnsweredTotal > 0
      ? Number(((questionsCorrectTotal / questionsAnsweredTotal) * 100).toFixed(1))
      : 0;

  const sessions = (sessionsRes.data || []).map((row) => ({
    ...row,
    subject_name: (row as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (row as { topics?: { name?: string } | null }).topics?.name,
  }));

  const studiedMinutesToday = sessions
    .filter((s) => s.planned_date === today && s.completed)
    .reduce((sum, s) => sum + (s.duration_minutes || 0), 0);

  const studiedMinutesWeek = sessions
    .filter((s) => s.completed)
    .reduce((sum, s) => sum + (s.duration_minutes || 0), 0);

  const todaySessions = sessions.filter((s) => s.planned_date === today);
  const subjects = subjectsRes.data || [];

  const recentAttempts = (attemptsRes.data || []).map((a) => ({
    ...a,
    subject_name: (a as { subjects?: { name?: string } | null }).subjects?.name,
  }));

  return res.json({
    profile: profileRes.data,
    studiedMinutesToday,
    studiedMinutesWeek,
    questionsAnsweredTotal,
    questionsCorrectTotal,
    questionsWrongTotal,
    questionsUnansweredTotal,
    accuracyPercent,
    examsCompleted: completedAttempts.length,
    pendingRevisions: (revisionsRes.data || []).length,
    subjectCount: subjects.length,
    validatedSubjectCount: subjects.filter((s) => s.edital_status === 'validado_edital')
      .length,
    officialSourcesCount: (sourcesRes.data || []).length,
    recentAttempts,
    todaySessions,
    aiUsageToday: {
      requests: aiUsage.requests,
      limit: aiUsage.limit,
      totalTokens: aiUsage.totalTokens,
    },
  });
});

// ==============================================================================
// Subjects & Topics (Edital administrável — sem inventar conteúdo do edital)
// ==============================================================================

apiRouter.get('/subjects', async (req: AuthenticatedRequest, res) => {
  const sb = req.supabase!;
  const uid = req.user!.id;

  const [subjectsRes, topicsRes, questionsRes] = await Promise.all([
    sb
      .from('subjects')
      .select('*')
      .eq('user_id', uid)
      .order('is_priority', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    sb.from('topics').select('id, subject_id').eq('user_id', uid),
    sb.from('questions').select('id, subject_id').eq('user_id', uid),
  ]);

  if (subjectsRes.error) {
    console.error('[api] GET /subjects:', subjectsRes.error);
    return sendError(res, 500, 'SUBJECTS_LOAD_FAILED', 'Erro ao carregar disciplinas.');
  }

  const topicsBySubject = new Map<string, number>();
  for (const t of topicsRes.data || []) {
    topicsBySubject.set(t.subject_id, (topicsBySubject.get(t.subject_id) || 0) + 1);
  }
  const questionsBySubject = new Map<string, number>();
  for (const q of questionsRes.data || []) {
    if (q.subject_id) {
      questionsBySubject.set(q.subject_id, (questionsBySubject.get(q.subject_id) || 0) + 1);
    }
  }

  const enriched = (subjectsRes.data || []).map((s) => ({
    ...s,
    topic_count: topicsBySubject.get(s.id) || 0,
    question_count: questionsBySubject.get(s.id) || 0,
  }));

  return res.json(enriched);
});

const subjectSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(600).nullable().optional(),
  edital_status: z
    .enum(['pendente_validacao', 'validado_edital', 'personalizado'])
    .optional(),
  priority_weight: z.number().int().min(1).max(5).optional(),
  is_priority: z.boolean().optional(),
});

apiRouter.post('/subjects', async (req: AuthenticatedRequest, res) => {
  const parsed = subjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Nome da disciplina inválido.');
  }

  const slug = slugify(parsed.data.name) || `disciplina-${Date.now()}`;
  const { data, error } = await req.supabase!
    .from('subjects')
    .insert({
      user_id: req.user!.id,
      name: parsed.data.name.trim(),
      slug,
      description: parsed.data.description || null,
      edital_status: parsed.data.edital_status || 'pendente_validacao',
      priority_weight: parsed.data.priority_weight || 1,
      is_priority: parsed.data.is_priority || false,
    })
    .select('*')
    .single();

  if (error) {
    console.error('[api] POST /subjects:', error);
    if (error.code === '23505') {
      return sendError(res, 409, 'DUPLICATE_SUBJECT', 'Esta disciplina já está cadastrada.');
    }
    return sendError(res, 500, 'SUBJECT_CREATE_FAILED', 'Não foi possível criar a disciplina.');
  }
  return res.status(201).json(data);
});

apiRouter.patch('/subjects/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = subjectSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  const updates: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.name) {
    updates.slug = slugify(parsed.data.name);
  }
  const { data, error } = await req.supabase!
    .from('subjects')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select('*')
    .single();

  if (error) {
    return sendError(res, 500, 'SUBJECT_UPDATE_FAILED', 'Erro ao atualizar disciplina.');
  }
  return res.json(data);
});

apiRouter.delete('/subjects/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('subjects')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'SUBJECT_DELETE_FAILED', 'Erro ao remover disciplina.');
  }
  return res.json({ deleted: true });
});

apiRouter.get('/topics', async (req: AuthenticatedRequest, res) => {
  const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : null;
  let query = req.supabase!
    .from('topics')
    .select('*')
    .eq('user_id', req.user!.id)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });

  if (subjectId) {
    query = query.eq('subject_id', subjectId);
  }

  const { data, error } = await query;
  if (error) {
    return sendError(res, 500, 'TOPICS_LOAD_FAILED', 'Erro ao carregar assuntos.');
  }
  return res.json(data || []);
});

const topicSchema = z.object({
  subject_id: z.string().uuid(),
  name: z.string().min(2).max(200),
  edital_reference: z.string().max(120).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  edital_status: z
    .enum(['pendente_validacao', 'validado_edital', 'personalizado'])
    .optional(),
  study_status: z
    .enum(['nao_iniciado', 'em_estudo', 'revisar', 'dominado'])
    .optional(),
  difficulty: z.enum(['facil', 'medio', 'dificil']).optional(),
});

apiRouter.post('/topics', async (req: AuthenticatedRequest, res) => {
  const parsed = topicSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados do assunto inválidos.');
  }
  const { data, error } = await req.supabase!
    .from('topics')
    .insert({
      user_id: req.user!.id,
      subject_id: parsed.data.subject_id,
      name: parsed.data.name.trim(),
      edital_reference: parsed.data.edital_reference || null,
      notes: parsed.data.notes || null,
      edital_status: parsed.data.edital_status || 'pendente_validacao',
      study_status: parsed.data.study_status || 'nao_iniciado',
      difficulty: parsed.data.difficulty || 'medio',
    })
    .select('*')
    .single();

  if (error) {
    return sendError(res, 500, 'TOPIC_CREATE_FAILED', 'Não foi possível criar o assunto.');
  }
  return res.status(201).json(data);
});

apiRouter.patch('/topics/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = topicSchema.partial().omit({ subject_id: true }).safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  const { data, error } = await req.supabase!
    .from('topics')
    .update(parsed.data)
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select('*')
    .single();

  if (error) {
    return sendError(res, 500, 'TOPIC_UPDATE_FAILED', 'Erro ao atualizar assunto.');
  }
  return res.json(data);
});

apiRouter.delete('/topics/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('topics')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'TOPIC_DELETE_FAILED', 'Erro ao remover assunto.');
  }
  return res.json({ deleted: true });
});

// ==============================================================================
// Official Sources (Fontes oficiais cadastradas pelo aluno)
// ==============================================================================

apiRouter.get('/sources', async (req: AuthenticatedRequest, res) => {
  const { data, error } = await req.supabase!
    .from('official_sources')
    .select('*')
    .eq('user_id', req.user!.id)
    .order('is_verified', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    return sendError(res, 500, 'SOURCES_LOAD_FAILED', 'Erro ao carregar fontes oficiais.');
  }
  return res.json(data || []);
});

const sourceSchema = z.object({
  title: z.string().min(3).max(200),
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
  source_type: z
    .enum(['edital', 'lei', 'prova_oficial', 'apostila_oficial', 'sumula', 'outro'])
    .optional(),
  issuer: z.string().max(120).nullable().optional(),
  reference_year: z.number().int().min(1988).max(2100).nullable().optional(),
  source_url: z.string().max(500).nullable().optional(),
  content_excerpt: z.string().min(10).max(20000),
  is_verified: z.boolean().optional(),
});

apiRouter.post('/sources', async (req: AuthenticatedRequest, res) => {
  const parsed = sourceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Preencha título e trecho da fonte oficial.');
  }
  if (!isSafeHttpUrl(parsed.data.source_url)) {
    return sendError(res, 400, 'INVALID_URL', 'A URL da fonte deve começar com http:// ou https://.');
  }

  const { data, error } = await req.supabase!
    .from('official_sources')
    .insert({
      user_id: req.user!.id,
      title: parsed.data.title.trim(),
      subject_id: parsed.data.subject_id || null,
      topic_id: parsed.data.topic_id || null,
      source_type: parsed.data.source_type || 'edital',
      issuer: parsed.data.issuer || null,
      reference_year: parsed.data.reference_year || null,
      source_url: parsed.data.source_url || null,
      content_excerpt: parsed.data.content_excerpt.trim(),
      is_verified: parsed.data.is_verified ?? false,
    })
    .select('*')
    .single();

  if (error) {
    return sendError(res, 500, 'SOURCE_CREATE_FAILED', 'Não foi possível cadastrar a fonte.');
  }
  return res.status(201).json(data);
});

apiRouter.patch('/sources/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = sourceSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  if (!isSafeHttpUrl(parsed.data.source_url)) {
    return sendError(res, 400, 'INVALID_URL', 'URL inválida.');
  }
  const { data, error } = await req.supabase!
    .from('official_sources')
    .update(parsed.data)
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select('*')
    .single();

  if (error) {
    return sendError(res, 500, 'SOURCE_UPDATE_FAILED', 'Erro ao atualizar fonte.');
  }
  return res.json(data);
});

apiRouter.delete('/sources/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('official_sources')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'SOURCE_DELETE_FAILED', 'Erro ao remover fonte.');
  }
  return res.json({ deleted: true });
});

// ==============================================================================
// Study Sessions & Plan
// ==============================================================================

apiRouter.get('/study-sessions', async (req: AuthenticatedRequest, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : null;
  const to = typeof req.query.to === 'string' ? req.query.to : null;

  let query = req.supabase!
    .from('study_sessions')
    .select('*, subjects(name), topics(name)')
    .eq('user_id', req.user!.id)
    .order('planned_date', { ascending: true })
    .order('created_at', { ascending: true });

  if (from) query = query.gte('planned_date', from);
  if (to) query = query.lte('planned_date', to);

  const { data, error } = await query;
  if (error) {
    return sendError(res, 500, 'SESSIONS_LOAD_FAILED', 'Erro ao carregar plano de estudos.');
  }

  const mapped = (data || []).map((row) => ({
    ...row,
    subject_name: (row as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (row as { topics?: { name?: string } | null }).topics?.name,
  }));
  return res.json(mapped);
});

const studySessionSchema = z.object({
  title: z.string().min(2).max(200),
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
  session_type: z
    .enum(['teoria', 'exercicios', 'revisao', 'simulado', 'professor_ia'])
    .optional(),
  planned_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  duration_minutes: z.number().int().min(1).max(720),
  completed: z.boolean().optional(),
  notes: z.string().max(1500).nullable().optional(),
});

apiRouter.post('/study-sessions', async (req: AuthenticatedRequest, res) => {
  const parsed = studySessionSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados da sessão inválidos.');
  }
  const completed = parsed.data.completed ?? false;
  const { data, error } = await req.supabase!
    .from('study_sessions')
    .insert({
      user_id: req.user!.id,
      title: parsed.data.title.trim(),
      subject_id: parsed.data.subject_id || null,
      topic_id: parsed.data.topic_id || null,
      session_type: parsed.data.session_type || 'teoria',
      planned_date: parsed.data.planned_date || new Date().toISOString().slice(0, 10),
      duration_minutes: parsed.data.duration_minutes,
      completed,
      completed_at: completed ? new Date().toISOString() : null,
      notes: parsed.data.notes || null,
    })
    .select('*, subjects(name), topics(name)')
    .single();

  if (error) {
    return sendError(res, 500, 'SESSION_CREATE_FAILED', 'Não foi possível criar a sessão.');
  }
  return res.status(201).json({
    ...data,
    subject_name: (data as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (data as { topics?: { name?: string } | null }).topics?.name,
  });
});

apiRouter.patch('/study-sessions/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = studySessionSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }

  const updates: Record<string, unknown> = { ...parsed.data };
  if (typeof parsed.data.completed === 'boolean') {
    updates.completed_at = parsed.data.completed ? new Date().toISOString() : null;
  }

  const { data, error } = await req.supabase!
    .from('study_sessions')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select('*, subjects(name), topics(name)')
    .single();

  if (error) {
    return sendError(res, 500, 'SESSION_UPDATE_FAILED', 'Erro ao atualizar sessão.');
  }
  return res.json({
    ...data,
    subject_name: (data as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (data as { topics?: { name?: string } | null }).topics?.name,
  });
});

apiRouter.delete('/study-sessions/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('study_sessions')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'SESSION_DELETE_FAILED', 'Erro ao remover sessão.');
  }
  return res.json({ deleted: true });
});

// ==============================================================================
// Questions Bank (Oficial vs IA AOCP vs Manual)
// ==============================================================================

apiRouter.get('/questions', async (req: AuthenticatedRequest, res) => {
  const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : null;
  const topicId = typeof req.query.topicId === 'string' ? req.query.topicId : null;
  const origin = typeof req.query.origin === 'string' ? req.query.origin : null;

  let query = req.supabase!
    .from('questions')
    .select('*, subjects(name), topics(name)')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false })
    .limit(200);

  if (subjectId) query = query.eq('subject_id', subjectId);
  if (topicId) query = query.eq('topic_id', topicId);
  if (origin && ['oficial', 'ia_aocp', 'manual'].includes(origin)) {
    query = query.eq('origin', origin);
  }

  const { data, error } = await query;
  if (error) {
    return sendError(res, 500, 'QUESTIONS_LOAD_FAILED', 'Erro ao carregar questões.');
  }

  return res.json(
    (data || []).map((q) => ({
      ...q,
      subject_name: (q as { subjects?: { name?: string } | null }).subjects?.name,
      topic_name: (q as { topics?: { name?: string } | null }).topics?.name,
    })),
  );
});

const questionSchema = z.object({
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
  official_source_id: z.string().uuid().nullable().optional(),
  origin: z.enum(['oficial', 'ia_aocp', 'manual']).default('manual'),
  exam_board: z.string().max(120).optional(),
  exam_year: z.number().int().min(1980).max(2100).nullable().optional(),
  difficulty: z.enum(['facil', 'medio', 'dificil']).default('medio'),
  statement: z.string().min(10).max(5000),
  option_a: z.string().min(1).max(1500),
  option_b: z.string().min(1).max(1500),
  option_c: z.string().min(1).max(1500),
  option_d: z.string().min(1).max(1500),
  option_e: z.string().min(1).max(1500),
  correct_option: z.enum(['A', 'B', 'C', 'D', 'E']),
  explanation: z.string().min(5).max(5000),
  options_explanation: z
    .object({
      A: z.string().optional(),
      B: z.string().optional(),
      C: z.string().optional(),
      D: z.string().optional(),
      E: z.string().optional(),
    })
    .optional(),
});

apiRouter.post('/questions', async (req: AuthenticatedRequest, res) => {
  const parsed = questionSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Verifique todos os campos da questão (A a E e gabarito).');
  }
  const { data, error } = await req.supabase!
    .from('questions')
    .insert({
      user_id: req.user!.id,
      ...parsed.data,
      exam_board: parsed.data.exam_board || 'Instituto AOCP',
      options_explanation: parsed.data.options_explanation || {},
    })
    .select('*, subjects(name), topics(name)')
    .single();

  if (error) {
    return sendError(res, 500, 'QUESTION_CREATE_FAILED', 'Não foi possível salvar a questão.');
  }
  return res.status(201).json({
    ...data,
    subject_name: (data as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (data as { topics?: { name?: string } | null }).topics?.name,
  });
});

apiRouter.delete('/questions/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('questions')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'QUESTION_DELETE_FAILED', 'Erro ao remover questão.');
  }
  return res.json({ deleted: true });
});

// ==============================================================================
// AI Question Generator (Original estilo AOCP, claramente identificada como IA)
// ==============================================================================

const generateQuestionsSchema = z.object({
  subject_id: z.string().uuid(),
  topic_id: z.string().uuid().nullable().optional(),
  difficulty: z.enum(['facil', 'medio', 'dificil']).default('medio'),
  count: z.number().int().min(1).max(10).default(3),
});

apiRouter.post('/ai/generate-questions', async (req: AuthenticatedRequest, res) => {
  const parsed = generateQuestionsSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Parâmetros inválidos para geração de questões.');
  }

  const sb = req.supabase!;
  const uid = req.user!.id;

  const usage = await checkAndGetAiUsageToday(req);
  if (usage.exceeded) {
    await sb.from('ai_usage_logs').insert({
      user_id: uid,
      feature: 'generate_questions',
      provider: serverConfig.aiProvider,
      model:
        serverConfig.aiProvider === 'openai'
          ? serverConfig.openaiModel
          : serverConfig.geminiModel,
      status: 'rate_limited',
      error_code: 'DAILY_LIMIT_EXCEEDED',
    });
    return sendError(
      res,
      429,
      'AI_DAILY_LIMIT',
      `Limite diário de ${usage.limit} requisições ao Professor IA atingido.`,
    );
  }

  const [profileRes, subjectRes, topicRes, sourcesRes] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).single(),
    sb.from('subjects').select('*').eq('id', parsed.data.subject_id).eq('user_id', uid).single(),
    parsed.data.topic_id
      ? sb.from('topics').select('*').eq('id', parsed.data.topic_id).eq('user_id', uid).maybeSingle()
      : Promise.resolve({ data: null }),
    sb
      .from('official_sources')
      .select('title, source_type, issuer, reference_year, content_excerpt, is_verified')
      .eq('user_id', uid)
      .eq('subject_id', parsed.data.subject_id)
      .limit(5),
  ]);

  if (subjectRes.error || !subjectRes.data) {
    return sendError(res, 404, 'SUBJECT_NOT_FOUND', 'Disciplina não encontrada.');
  }

  const profile = profileRes.data;
  const officialSources = sourcesRes.data || [];

  const systemInstruction = buildTutorSystemInstruction({
    fullName: profile?.full_name || 'Aluno',
    knowledgeLevel: profile?.knowledge_level || 'basico',
    dailyGoalMinutes: profile?.daily_goal_minutes || 120,
    prioritySubjectName: profile?.priority_subject_name || 'Língua Portuguesa',
    aiTutorTone: profile?.ai_tutor_tone || 'paciente_didatico',
    subjectName: subjectRes.data.name,
    topicName: topicRes.data?.name,
    officialSources,
  });

  const prompt = buildQuestionGeneratorPrompt({
    subjectName: subjectRes.data.name,
    topicName: topicRes.data?.name,
    difficulty: parsed.data.difficulty,
    count: parsed.data.count,
    knowledgeLevel: profile?.knowledge_level || 'basico',
    officialSources,
  });

  try {
    const { questions, meta } = await generateStructuredQuestions({
      systemInstruction,
      prompt,
    });

    const rowsToInsert = questions.slice(0, parsed.data.count).map((q) => ({
      user_id: uid,
      subject_id: parsed.data.subject_id,
      topic_id: parsed.data.topic_id || null,
      origin: 'ia_aocp' as const,
      exam_board: 'Instituto AOCP (Estilo IA)',
      difficulty: q.difficulty || parsed.data.difficulty,
      statement: q.statement,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      option_e: q.option_e,
      correct_option: q.correct_option,
      explanation: q.explanation,
      options_explanation: q.options_explanation || {},
      ai_provider: meta.provider,
      ai_model: meta.model,
    }));

    const { data: inserted, error: insertError } = await sb
      .from('questions')
      .insert(rowsToInsert)
      .select('*, subjects(name), topics(name)');

    await sb.from('ai_usage_logs').insert({
      user_id: uid,
      feature: 'generate_questions',
      provider: meta.provider,
      model: meta.model,
      prompt_tokens: meta.promptTokens,
      completion_tokens: meta.completionTokens,
      total_tokens: meta.totalTokens,
      status: 'ok',
    });

    if (insertError) {
      console.error('[api] Falha ao salvar questões geradas:', insertError);
      return sendError(res, 500, 'QUESTION_SAVE_FAILED', 'Questões geradas, mas falhou ao salvar no banco.');
    }

    return res.status(201).json({
      questions: (inserted || []).map((q) => ({
        ...q,
        subject_name: (q as { subjects?: { name?: string } | null }).subjects?.name,
        topic_name: (q as { topics?: { name?: string } | null }).topics?.name,
      })),
      usedOfficialSources: officialSources.length > 0,
      sourceCount: officialSources.length,
      usage: meta,
    });
  } catch (err) {
    const aiErr =
      err instanceof AiProviderError
        ? err
        : new AiProviderError('AI_ERROR', 'Erro ao gerar questões com IA.', 502);
    await sb.from('ai_usage_logs').insert({
      user_id: uid,
      feature: 'generate_questions',
      provider: serverConfig.aiProvider,
      model:
        serverConfig.aiProvider === 'openai'
          ? serverConfig.openaiModel
          : serverConfig.geminiModel,
      status: 'error',
      error_code: aiErr.code,
    });
    return sendError(res, aiErr.statusCode, aiErr.code, aiErr.message);
  }
});

// ==============================================================================
// AI Tutor Conversations & Messages
// ==============================================================================

apiRouter.get('/conversations', async (req: AuthenticatedRequest, res) => {
  const { data, error } = await req.supabase!
    .from('chat_conversations')
    .select('*, subjects(name)')
    .eq('user_id', req.user!.id)
    .order('updated_at', { ascending: false });

  if (error) {
    return sendError(res, 500, 'CONVERSATIONS_LOAD_FAILED', 'Erro ao carregar conversas.');
  }
  return res.json(
    (data || []).map((c) => ({
      ...c,
      subject_name: (c as { subjects?: { name?: string } | null }).subjects?.name,
    })),
  );
});

const createConversationSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
});

apiRouter.post('/conversations', async (req: AuthenticatedRequest, res) => {
  const parsed = createConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados inválidos.');
  }
  const { data, error } = await req.supabase!
    .from('chat_conversations')
    .insert({
      user_id: req.user!.id,
      title: parsed.data.title || 'Nova aula com o Professor IA',
      subject_id: parsed.data.subject_id || null,
      topic_id: parsed.data.topic_id || null,
    })
    .select('*, subjects(name)')
    .single();

  if (error) {
    return sendError(res, 500, 'CONVERSATION_CREATE_FAILED', 'Erro ao criar conversa.');
  }
  return res.status(201).json({
    ...data,
    subject_name: (data as { subjects?: { name?: string } | null }).subjects?.name,
  });
});

apiRouter.delete('/conversations/:id', async (req: AuthenticatedRequest, res) => {
  const { error } = await req.supabase!
    .from('chat_conversations')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id);

  if (error) {
    return sendError(res, 500, 'CONVERSATION_DELETE_FAILED', 'Erro ao remover conversa.');
  }
  return res.json({ deleted: true });
});

apiRouter.get('/conversations/:id/messages', async (req: AuthenticatedRequest, res) => {
  const { data, error } = await req.supabase!
    .from('chat_messages')
    .select('*')
    .eq('conversation_id', req.params.id)
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: true });

  if (error) {
    return sendError(res, 500, 'MESSAGES_LOAD_FAILED', 'Erro ao carregar mensagens.');
  }
  return res.json(data || []);
});

const sendMessageSchema = z.object({
  content: z.string().min(1).max(6000),
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
});

apiRouter.post('/conversations/:id/messages', async (req: AuthenticatedRequest, res) => {
  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Escreva uma mensagem válida.');
  }

  const sb = req.supabase!;
  const uid = req.user!.id;
  const conversationId = req.params.id;

  const usage = await checkAndGetAiUsageToday(req);
  if (usage.exceeded) {
    return sendError(
      res,
      429,
      'AI_DAILY_LIMIT',
      `Limite diário de ${usage.limit} requisições ao Professor IA atingido.`,
    );
  }

  const convRes = await sb
    .from('chat_conversations')
    .select('*, subjects(name), topics(name)')
    .eq('id', conversationId)
    .eq('user_id', uid)
    .single();

  if (convRes.error || !convRes.data) {
    return sendError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
  }

  const activeSubjectId = parsed.data.subject_id ?? convRes.data.subject_id;
  const activeTopicId = parsed.data.topic_id ?? convRes.data.topic_id;

  // Save user message first
  const userMsgRes = await sb
    .from('chat_messages')
    .insert({
      user_id: uid,
      conversation_id: conversationId,
      role: 'user',
      content: parsed.data.content.trim(),
    })
    .select('*')
    .single();

  if (userMsgRes.error) {
    return sendError(res, 500, 'MESSAGE_SAVE_FAILED', 'Não foi possível salvar sua mensagem.');
  }

  const [profileRes, historyRes, sourcesRes, mistakesRes, subjectLookup] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).single(),
    sb
      .from('chat_messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .eq('user_id', uid)
      .order('created_at', { ascending: true })
      .limit(16),
    (() => {
      let q = sb
        .from('official_sources')
        .select('title, source_type, issuer, reference_year, content_excerpt, is_verified')
        .eq('user_id', uid)
        .limit(6);
      if (activeSubjectId) q = q.eq('subject_id', activeSubjectId);
      return q;
    })(),
    sb
      .from('revision_queue')
      .select('error_count, difficulty_rating, questions(statement)')
      .eq('user_id', uid)
      .in('status', ['pendente', 'em_revisao'])
      .limit(5),
    activeSubjectId
      ? sb.from('subjects').select('name').eq('id', activeSubjectId).eq('user_id', uid).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const officialSources = sourcesRes.data || [];
  const mistakes = (mistakesRes.data || []).map((m) => {
    const stmt = (m as { questions?: { statement?: string } | null }).questions?.statement || 'Questão';
    return `${stmt.slice(0, 120)} (erros: ${m.error_count}, dificuldade: ${m.difficulty_rating})`;
  });

  const systemInstruction = buildTutorSystemInstruction({
    fullName: profileRes.data?.full_name || 'Aluno',
    knowledgeLevel: profileRes.data?.knowledge_level || 'basico',
    dailyGoalMinutes: profileRes.data?.daily_goal_minutes || 120,
    prioritySubjectName: profileRes.data?.priority_subject_name || 'Língua Portuguesa',
    aiTutorTone: profileRes.data?.ai_tutor_tone || 'paciente_didatico',
    subjectName:
      subjectLookup.data?.name ||
      (convRes.data as { subjects?: { name?: string } | null }).subjects?.name,
    topicName: (convRes.data as { topics?: { name?: string } | null }).topics?.name,
    officialSources,
    recentMistakesSummary: mistakes,
  });

  const history = (historyRes.data || [])
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

  try {
    const reply = await generateTutorReply({ systemInstruction, history });

    const assistantMsgRes = await sb
      .from('chat_messages')
      .insert({
        user_id: uid,
        conversation_id: conversationId,
        role: 'assistant',
        content: reply.text,
        metadata: {
          hasSufficientSources: officialSources.length > 0,
          sourceTitles: officialSources.map((s) => s.title),
        },
        ai_provider: reply.provider,
        ai_model: reply.model,
        prompt_tokens: reply.promptTokens,
        completion_tokens: reply.completionTokens,
        total_tokens: reply.totalTokens,
      })
      .select('*')
      .single();

    // Update conversation title on first turn
    if (history.length <= 1) {
      const nextTitle = parsed.data.content.trim().slice(0, 64);
      await sb
        .from('chat_conversations')
        .update({ title: nextTitle, subject_id: activeSubjectId, topic_id: activeTopicId })
        .eq('id', conversationId)
        .eq('user_id', uid);
    } else {
      await sb
        .from('chat_conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', conversationId)
        .eq('user_id', uid);
    }

    await sb.from('ai_usage_logs').insert({
      user_id: uid,
      feature: 'chat',
      provider: reply.provider,
      model: reply.model,
      prompt_tokens: reply.promptTokens,
      completion_tokens: reply.completionTokens,
      total_tokens: reply.totalTokens,
      status: 'ok',
    });

    return res.status(201).json({
      userMessage: userMsgRes.data,
      assistantMessage: assistantMsgRes.data,
    });
  } catch (err) {
    const aiErr =
      err instanceof AiProviderError
        ? err
        : new AiProviderError('AI_ERROR', 'Erro ao consultar o Professor IA.', 502);

    await sb.from('ai_usage_logs').insert({
      user_id: uid,
      feature: 'chat',
      provider: serverConfig.aiProvider,
      model:
        serverConfig.aiProvider === 'openai'
          ? serverConfig.openaiModel
          : serverConfig.geminiModel,
      status: 'error',
      error_code: aiErr.code,
    });

    return sendError(res, aiErr.statusCode, aiErr.code, aiErr.message);
  }
});

// ==============================================================================
// Exams (Simulados) — correção rigorosa sem contar não respondidas como acerto
// ==============================================================================

apiRouter.get('/exams', async (req: AuthenticatedRequest, res) => {
  const { data, error } = await req.supabase!
    .from('exam_attempts')
    .select('*, subjects(name)')
    .eq('user_id', req.user!.id)
    .order('started_at', { ascending: false })
    .limit(50);

  if (error) {
    return sendError(res, 500, 'EXAMS_LOAD_FAILED', 'Erro ao carregar histórico de simulados.');
  }

  return res.json(
    (data || []).map((a) => ({
      ...a,
      subject_name: (a as { subjects?: { name?: string } | null }).subjects?.name,
    })),
  );
});

const startExamSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  mode: z.enum(['disciplina', 'assunto', 'aleatorio', 'completo', 'revisao']),
  subject_id: z.string().uuid().nullable().optional(),
  topic_id: z.string().uuid().nullable().optional(),
  question_count: z.number().int().min(1).max(60).default(10),
  time_limit_minutes: z.number().int().min(5).max(240).default(30),
});

apiRouter.post('/exams/start', async (req: AuthenticatedRequest, res) => {
  const parsed = startExamSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Configuração do simulado inválida.');
  }

  const sb = req.supabase!;
  const uid = req.user!.id;

  let candidateIds: string[] = [];

  if (parsed.data.mode === 'revisao') {
    const revRes = await sb
      .from('revision_queue')
      .select('question_id')
      .eq('user_id', uid)
      .in('status', ['pendente', 'em_revisao'])
      .limit(parsed.data.question_count);
    candidateIds = (revRes.data || []).map((r) => r.question_id);
  } else {
    let q = sb.from('questions').select('id').eq('user_id', uid);
    if (parsed.data.mode === 'disciplina' && parsed.data.subject_id) {
      q = q.eq('subject_id', parsed.data.subject_id);
    } else if (parsed.data.mode === 'assunto' && parsed.data.topic_id) {
      q = q.eq('topic_id', parsed.data.topic_id);
    }
    const qRes = await q.limit(120);
    const pool = (qRes.data || []).map((r) => r.id);
    // Shuffle deterministically with Fisher-Yates
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    candidateIds = pool.slice(0, parsed.data.question_count);
  }

  if (candidateIds.length === 0) {
    return sendError(
      res,
      400,
      'NO_QUESTIONS_AVAILABLE',
      'Não há questões suficientes para este filtro. Cadastre questões oficiais ou gere questões de treino com o Professor IA.',
    );
  }

  const defaultTitle =
    parsed.data.title ||
    (parsed.data.mode === 'completo'
      ? `Simulado Completo PMPE (${candidateIds.length} questões)`
      : parsed.data.mode === 'revisao'
        ? `Simulado de Revisão (${candidateIds.length} questões)`
        : `Simulado ${parsed.data.mode} (${candidateIds.length} questões)`);

  const { data: attempt, error } = await sb
    .from('exam_attempts')
    .insert({
      user_id: uid,
      title: defaultTitle,
      mode: parsed.data.mode,
      subject_id: parsed.data.subject_id || null,
      topic_id: parsed.data.topic_id || null,
      status: 'em_andamento',
      time_limit_minutes: parsed.data.time_limit_minutes,
      total_questions: candidateIds.length,
      unanswered_count: candidateIds.length,
      question_ids: candidateIds,
    })
    .select('*')
    .single();

  if (error || !attempt) {
    return sendError(res, 500, 'EXAM_START_FAILED', 'Não foi possível iniciar o simulado.');
  }

  const { data: questions } = await sb
    .from('questions')
    .select(
      'id, subject_id, topic_id, origin, exam_board, exam_year, difficulty, statement, option_a, option_b, option_c, option_d, option_e, subjects(name), topics(name)',
    )
    .eq('user_id', uid)
    .in('id', candidateIds);

  const byId = new Map((questions || []).map((q) => [q.id, q]));
  const orderedQuestions = candidateIds
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((q) => ({
      ...q,
      subject_name: (q as { subjects?: { name?: string } | null }).subjects?.name,
      topic_name: (q as { topics?: { name?: string } | null }).topics?.name,
    }));

  return res.status(201).json({ attempt, questions: orderedQuestions });
});

apiRouter.get('/exams/:id', async (req: AuthenticatedRequest, res) => {
  const sb = req.supabase!;
  const uid = req.user!.id;

  const { data: attempt, error } = await sb
    .from('exam_attempts')
    .select('*, subjects(name)')
    .eq('id', req.params.id)
    .eq('user_id', uid)
    .single();

  if (error || !attempt) {
    return sendError(res, 404, 'EXAM_NOT_FOUND', 'Simulado não encontrado.');
  }

  const [questionsRes, answersRes] = await Promise.all([
    sb
      .from('questions')
      .select('*, subjects(name), topics(name)')
      .eq('user_id', uid)
      .in('id', attempt.question_ids || []),
    sb
      .from('exam_answers')
      .select('*')
      .eq('attempt_id', attempt.id)
      .eq('user_id', uid),
  ]);

  const byId = new Map((questionsRes.data || []).map((q) => [q.id, q]));
  const isFinished = attempt.status === 'finalizado';

  const orderedIds = Array.isArray(attempt.question_ids)
    ? (attempt.question_ids as string[])
    : [];
  const questions = orderedIds
    .map((id) => byId.get(id) as Record<string, unknown> | undefined)
    .filter((q): q is Record<string, unknown> => Boolean(q))
    .map((q) => {
      const base: Record<string, unknown> = {
        ...q,
        subject_name: (q as { subjects?: { name?: string } | null }).subjects?.name,
        topic_name: (q as { topics?: { name?: string } | null }).topics?.name,
      };
      if (!isFinished) {
        const {
          correct_option: _c,
          explanation: _e,
          options_explanation: _oe,
          ...safe
        } = base;
        return safe;
      }
      return base;
    });

  return res.json({
    attempt: {
      ...attempt,
      subject_name: (attempt as { subjects?: { name?: string } | null }).subjects?.name,
    },
    questions,
    answers: answersRes.data || [],
  });
});

const submitExamSchema = z.object({
  elapsed_seconds: z.number().int().min(0).max(86400),
  answers: z.array(
    z.object({
      question_id: z.string().uuid(),
      selected_option: z.enum(['A', 'B', 'C', 'D', 'E']).nullable(),
    }),
  ),
});

apiRouter.post('/exams/:id/submit', async (req: AuthenticatedRequest, res) => {
  const parsed = submitExamSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Respostas do simulado inválidas.');
  }

  const sb = req.supabase!;
  const uid = req.user!.id;

  const { data: attempt, error: attemptErr } = await sb
    .from('exam_attempts')
    .select('*')
    .eq('id', req.params.id)
    .eq('user_id', uid)
    .single();

  if (attemptErr || !attempt) {
    return sendError(res, 404, 'EXAM_NOT_FOUND', 'Simulado não encontrado.');
  }

  if (attempt.status === 'finalizado') {
    return sendError(res, 400, 'EXAM_ALREADY_SUBMITTED', 'Este simulado já foi corrigido.');
  }

  const qIds: string[] = attempt.question_ids || [];
  const { data: questions } = await sb
    .from('questions')
    .select('*')
    .eq('user_id', uid)
    .in('id', qIds);

  const qMap = new Map((questions || []).map((q) => [q.id, q]));
  const answerMap = new Map(
    parsed.data.answers.map((a) => [a.question_id, a.selected_option]),
  );

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const answerRows = [];
  const nowIso = new Date().toISOString();

  for (const qId of qIds) {
    const q = qMap.get(qId);
    if (!q) continue;
    const selected = answerMap.get(qId) ?? null;

    // Regra obrigatória: questões não respondidas NÃO contam como acerto.
    if (!selected) {
      unansweredCount += 1;
      answerRows.push({
        user_id: uid,
        attempt_id: attempt.id,
        question_id: qId,
        selected_option: null,
        is_correct: false,
        answered_at: null,
      });
    } else if (selected === q.correct_option) {
      correctCount += 1;
      answerRows.push({
        user_id: uid,
        attempt_id: attempt.id,
        question_id: qId,
        selected_option: selected,
        is_correct: true,
        answered_at: nowIso,
      });
    } else {
      wrongCount += 1;
      answerRows.push({
        user_id: uid,
        attempt_id: attempt.id,
        question_id: qId,
        selected_option: selected,
        is_correct: false,
        answered_at: nowIso,
      });

      // Envia erro para fila de revisão espaçada
      const { data: existingRev } = await sb
        .from('revision_queue')
        .select('id, error_count')
        .eq('user_id', uid)
        .eq('question_id', qId)
        .maybeSingle();

      if (existingRev) {
        await sb
          .from('revision_queue')
          .update({
            error_count: existingRev.error_count + 1,
            last_selected_option: selected,
            status: 'pendente',
            next_review_at: nowIso,
          })
          .eq('id', existingRev.id)
          .eq('user_id', uid);
      } else {
        await sb.from('revision_queue').insert({
          user_id: uid,
          question_id: qId,
          subject_id: q.subject_id,
          topic_id: q.topic_id,
          error_count: 1,
          last_selected_option: selected,
          difficulty_rating: q.difficulty || 'medio',
          status: 'pendente',
          next_review_at: nowIso,
        });
      }
    }
  }

  const totalQuestions = answerRows.length;
  const answeredCount = correctCount + wrongCount;
  // Percentual sobre total de questões da prova (não respondidas contam contra aproveitamento)
  const scorePercent =
    totalQuestions > 0
      ? Number(((correctCount / totalQuestions) * 100).toFixed(2))
      : 0;

  await sb.from('exam_answers').upsert(answerRows, {
    onConflict: 'attempt_id,question_id',
  });

  const { data: updatedAttempt, error: updateErr } = await sb
    .from('exam_attempts')
    .update({
      status: 'finalizado',
      elapsed_seconds: parsed.data.elapsed_seconds,
      total_questions: totalQuestions,
      answered_count: answeredCount,
      correct_count: correctCount,
      wrong_count: wrongCount,
      unanswered_count: unansweredCount,
      score_percent: scorePercent,
      finished_at: nowIso,
    })
    .eq('id', attempt.id)
    .eq('user_id', uid)
    .select('*')
    .single();

  if (updateErr) {
    return sendError(res, 500, 'EXAM_SUBMIT_FAILED', 'Erro ao finalizar correção do simulado.');
  }

  // Registra também o tempo estudado como sessão concluída
  const minutesSpent = Math.max(1, Math.round(parsed.data.elapsed_seconds / 60));
  await sb.from('study_sessions').insert({
    user_id: uid,
    subject_id: attempt.subject_id,
    topic_id: attempt.topic_id,
    title: attempt.title,
    session_type: 'simulado',
    planned_date: nowIso.slice(0, 10),
    duration_minutes: minutesSpent,
    completed: true,
    completed_at: nowIso,
    notes: `${correctCount} acertos, ${wrongCount} erros, ${unansweredCount} em branco.`,
  });

  return res.json({
    attempt: updatedAttempt,
    answers: answerRows,
    questions: qIds.map((id) => qMap.get(id)).filter(Boolean),
  });
});

// ==============================================================================
// Revision Queue (Revisão de questões erradas)
// ==============================================================================

apiRouter.get('/revisions', async (req: AuthenticatedRequest, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : null;

  let query = req.supabase!
    .from('revision_queue')
    .select('*, questions(*), subjects(name), topics(name)')
    .eq('user_id', req.user!.id)
    .order('next_review_at', { ascending: true });

  if (status && ['pendente', 'em_revisao', 'dominada'].includes(status)) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) {
    return sendError(res, 500, 'REVISIONS_LOAD_FAILED', 'Erro ao carregar fila de revisão.');
  }

  return res.json(
    (data || []).map((r) => ({
      ...r,
      question: (r as { questions?: unknown }).questions,
      subject_name: (r as { subjects?: { name?: string } | null }).subjects?.name,
      topic_name: (r as { topics?: { name?: string } | null }).topics?.name,
    })),
  );
});

const updateRevisionSchema = z.object({
  status: z.enum(['pendente', 'em_revisao', 'dominada']).optional(),
  difficulty_rating: z.enum(['facil', 'medio', 'dificil']).optional(),
  personal_notes: z.string().max(2000).nullable().optional(),
  schedule_days: z.number().int().min(0).max(90).optional(),
});

apiRouter.patch('/revisions/:id', async (req: AuthenticatedRequest, res) => {
  const parsed = updateRevisionSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dados de revisão inválidos.');
  }

  const updates: Record<string, unknown> = {
    last_reviewed_at: new Date().toISOString(),
  };
  if (parsed.data.status) updates.status = parsed.data.status;
  if (parsed.data.difficulty_rating) updates.difficulty_rating = parsed.data.difficulty_rating;
  if (parsed.data.personal_notes !== undefined) {
    updates.personal_notes = parsed.data.personal_notes;
  }
  if (typeof parsed.data.schedule_days === 'number') {
    const nextDate = new Date();
    nextDate.setUTCDate(nextDate.getUTCDate() + parsed.data.schedule_days);
    updates.next_review_at = nextDate.toISOString();
  }

  const { data, error } = await req.supabase!
    .from('revision_queue')
    .update(updates)
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select('*, questions(*), subjects(name), topics(name)')
    .single();

  if (error) {
    return sendError(res, 500, 'REVISION_UPDATE_FAILED', 'Erro ao atualizar item de revisão.');
  }

  return res.json({
    ...data,
    question: (data as { questions?: unknown }).questions,
    subject_name: (data as { subjects?: { name?: string } | null }).subjects?.name,
    topic_name: (data as { topics?: { name?: string } | null }).topics?.name,
  });
});

// ==============================================================================
// Statistics by Subject & Topic
// ==============================================================================

apiRouter.get('/stats', async (req: AuthenticatedRequest, res) => {
  const sb = req.supabase!;
  const uid = req.user!.id;

  const [subjectsRes, topicsRes, answersRes, sessionsRes, revisionsRes] = await Promise.all([
    sb.from('subjects').select('id, name').eq('user_id', uid),
    sb.from('topics').select('id, subject_id, name').eq('user_id', uid),
    sb
      .from('exam_answers')
      .select('selected_option, is_correct, questions(subject_id, topic_id)')
      .eq('user_id', uid),
    sb
      .from('study_sessions')
      .select('subject_id, duration_minutes, completed')
      .eq('user_id', uid)
      .eq('completed', true),
    sb
      .from('revision_queue')
      .select('subject_id, status')
      .eq('user_id', uid)
      .in('status', ['pendente', 'em_revisao']),
  ]);

  const subjectNames = new Map<string, string>(
    (subjectsRes.data || []).map((s) => [s.id, s.name]),
  );
  const topicNames = new Map<string, string>(
    (topicsRes.data || []).map((t) => [t.id, t.name]),
  );

  interface Bucket {
    subject_id: string | null;
    subject_name: string;
    answered: number;
    correct: number;
    wrong: number;
    unanswered: number;
    study_minutes: number;
    pending_revisions: number;
    topics: Map<
      string,
      { topic_id: string | null; topic_name: string; answered: number; correct: number; wrong: number }
    >;
  }

  const buckets = new Map<string, Bucket>();

  function getBucket(subjectId: string | null): Bucket {
    const key = subjectId || '__sem_disciplina__';
    let b = buckets.get(key);
    if (!b) {
      b = {
        subject_id: subjectId,
        subject_name: subjectId ? subjectNames.get(subjectId) || 'Disciplina' : 'Sem disciplina',
        answered: 0,
        correct: 0,
        wrong: 0,
        unanswered: 0,
        study_minutes: 0,
        pending_revisions: 0,
        topics: new Map(),
      };
      buckets.set(key, b);
    }
    return b;
  }

  for (const s of subjectsRes.data || []) {
    getBucket(s.id);
  }

  for (const ans of answersRes.data || []) {
    const q = (ans as { questions?: { subject_id?: string | null; topic_id?: string | null } | null })
      .questions;
    const sid = q?.subject_id || null;
    const tid = q?.topic_id || null;
    const b = getBucket(sid);

    if (!ans.selected_option) {
      b.unanswered += 1;
    } else if (ans.is_correct) {
      b.answered += 1;
      b.correct += 1;
    } else {
      b.answered += 1;
      b.wrong += 1;
    }

    if (tid && ans.selected_option) {
      let tb = b.topics.get(tid);
      if (!tb) {
        tb = {
          topic_id: tid,
          topic_name: topicNames.get(tid) || 'Assunto',
          answered: 0,
          correct: 0,
          wrong: 0,
        };
        b.topics.set(tid, tb);
      }
      tb.answered += 1;
      if (ans.is_correct) tb.correct += 1;
      else tb.wrong += 1;
    }
  }

  for (const ses of sessionsRes.data || []) {
    const b = getBucket(ses.subject_id || null);
    b.study_minutes += ses.duration_minutes || 0;
  }

  for (const rev of revisionsRes.data || []) {
    const b = getBucket(rev.subject_id || null);
    b.pending_revisions += 1;
  }

  const stats = Array.from(buckets.values())
    .map((b) => ({
      subject_id: b.subject_id,
      subject_name: b.subject_name,
      answered: b.answered,
      correct: b.correct,
      wrong: b.wrong,
      unanswered: b.unanswered,
      accuracy: b.answered > 0 ? Number(((b.correct / b.answered) * 100).toFixed(1)) : 0,
      study_minutes: b.study_minutes,
      pending_revisions: b.pending_revisions,
      topics: Array.from(b.topics.values()).map((t) => ({
        ...t,
        accuracy: t.answered > 0 ? Number(((t.correct / t.answered) * 100).toFixed(1)) : 0,
      })),
    }))
    .sort((a, b) => b.answered - a.answered || b.study_minutes - a.study_minutes);

  return res.json(stats);
});
