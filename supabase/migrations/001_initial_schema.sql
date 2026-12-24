-- ==============================================================================
-- Aprova PMPE IA — Migration Inicial (PostgreSQL / Supabase)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- Todas as tabelas privadas possuem Row Level Security (RLS) ativado.
-- Arquitetura pronta para uso individual inicial e expansão multi-aluno futura.
-- ==============================================================================

-- Extensão necessária para geração de UUID
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------------------------
-- Função auxiliar: atualiza automaticamente updated_at
-- ------------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 1. profiles (Perfil e metas do aluno)
-- ------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default 'Aluno PMPE',
  role text not null default 'student' check (role in ('owner', 'admin', 'student')),
  knowledge_level text not null default 'basico' check (knowledge_level in ('basico', 'intermediario', 'avancado')),
  daily_goal_minutes integer not null default 120 check (daily_goal_minutes between 15 and 720),
  daily_question_goal integer not null default 20 check (daily_question_goal between 5 and 200),
  priority_subject_name text not null default 'Língua Portuguesa',
  target_exam text not null default 'PMPE — Soldado',
  exam_board text not null default 'Instituto AOCP',
  ai_tutor_tone text not null default 'paciente_didatico' check (ai_tutor_tone in ('paciente_didatico', 'direto_objetivo', 'socratico')),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Cria perfil automaticamente ao cadastrar usuário autorizado no Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, knowledge_level, daily_goal_minutes, priority_subject_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'basico',
    120,
    'Língua Portuguesa'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 2. subjects (Disciplinas administráveis — aguardando validação do edital oficial)
-- ------------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  edital_status text not null default 'pendente_validacao' check (edital_status in ('pendente_validacao', 'validado_edital', 'personalizado')),
  priority_weight integer not null default 1 check (priority_weight between 1 and 5),
  is_priority boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, slug)
);

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.handle_updated_at();

create index if not exists idx_subjects_user_id on public.subjects (user_id);

-- ------------------------------------------------------------------------------
-- 3. topics (Assuntos / tópicos de cada disciplina conforme edital)
-- ------------------------------------------------------------------------------
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null,
  edital_reference text,
  notes text,
  edital_status text not null default 'pendente_validacao' check (edital_status in ('pendente_validacao', 'validado_edital', 'personalizado')),
  study_status text not null default 'nao_iniciado' check (study_status in ('nao_iniciado', 'em_estudo', 'revisar', 'dominado')),
  difficulty text not null default 'medio' check (difficulty in ('facil', 'medio', 'dificil')),
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_topics_updated_at on public.topics;
create trigger trg_topics_updated_at
  before update on public.topics
  for each row execute function public.handle_updated_at();

create index if not exists idx_topics_user_subject on public.topics (user_id, subject_id);

-- ------------------------------------------------------------------------------
-- 4. official_sources (Fontes oficiais cadastradas pelo aluno — edital, leis, provas)
-- ------------------------------------------------------------------------------
create table if not exists public.official_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null,
  source_type text not null default 'edital' check (source_type in ('edital', 'lei', 'prova_oficial', 'apostila_oficial', 'sumula', 'outro')),
  issuer text,
  reference_year integer,
  source_url text,
  content_excerpt text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_official_sources_updated_at on public.official_sources;
create trigger trg_official_sources_updated_at
  before update on public.official_sources
  for each row execute function public.handle_updated_at();

create index if not exists idx_official_sources_user_id on public.official_sources (user_id);

-- ------------------------------------------------------------------------------
-- 5. study_sessions (Sessões de estudo diárias / semanais e tempo estudado)
-- ------------------------------------------------------------------------------
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null,
  session_type text not null default 'teoria' check (session_type in ('teoria', 'exercicios', 'revisao', 'simulado', 'professor_ia')),
  planned_date date not null default current_date,
  duration_minutes integer not null default 30 check (duration_minutes between 1 and 720),
  completed boolean not null default false,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_study_sessions_updated_at on public.study_sessions;
create trigger trg_study_sessions_updated_at
  before update on public.study_sessions
  for each row execute function public.handle_updated_at();

create index if not exists idx_study_sessions_user_date on public.study_sessions (user_id, planned_date desc);

-- ------------------------------------------------------------------------------
-- 6. questions (Banco de questões: diferencia oficial vs gerada pela IA)
-- ------------------------------------------------------------------------------
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  official_source_id uuid references public.official_sources (id) on delete set null,
  origin text not null default 'ia_aocp' check (origin in ('oficial', 'ia_aocp', 'manual')),
  exam_board text not null default 'Instituto AOCP',
  exam_year integer,
  difficulty text not null default 'medio' check (difficulty in ('facil', 'medio', 'dificil')),
  statement text not null,
  option_a text not null,
  option_b text not null,
  option_c text not null,
  option_d text not null,
  option_e text not null,
  correct_option char(1) not null check (correct_option in ('A', 'B', 'C', 'D', 'E')),
  explanation text not null,
  options_explanation jsonb not null default '{}'::jsonb,
  ai_provider text,
  ai_model text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_questions_user_subject on public.questions (user_id, subject_id, topic_id);

-- ------------------------------------------------------------------------------
-- 7. exam_attempts (Simulados realizados / em andamento)
-- ------------------------------------------------------------------------------
create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  mode text not null default 'disciplina' check (mode in ('disciplina', 'assunto', 'aleatorio', 'completo', 'revisao')),
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'finalizado', 'cancelado')),
  time_limit_minutes integer not null default 60 check (time_limit_minutes between 1 and 360),
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  total_questions integer not null default 0 check (total_questions >= 0),
  answered_count integer not null default 0 check (answered_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  unanswered_count integer not null default 0 check (unanswered_count >= 0),
  score_percent numeric(5,2) not null default 0,
  question_ids uuid[] not null default '{}'::uuid[],
  started_at timestamptz not null default timezone('utc'::text, now()),
  finished_at timestamptz
);

create index if not exists idx_exam_attempts_user_started on public.exam_attempts (user_id, started_at desc);

-- ------------------------------------------------------------------------------
-- 8. exam_answers (Respostas individuais — questões não respondidas NÃO são acertos)
-- ------------------------------------------------------------------------------
create table if not exists public.exam_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempt_id uuid not null references public.exam_attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  selected_option char(1) check (selected_option in ('A', 'B', 'C', 'D', 'E')),
  is_correct boolean not null default false,
  answered_at timestamptz,
  unique (attempt_id, question_id)
);

create index if not exists idx_exam_answers_attempt on public.exam_answers (attempt_id);
create index if not exists idx_exam_answers_user_question on public.exam_answers (user_id, question_id);

-- ------------------------------------------------------------------------------
-- 9. chat_conversations (Conversas com o Professor IA)
-- ------------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null default 'Nova conversa',
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

drop trigger if exists trg_chat_conversations_updated_at on public.chat_conversations;
create trigger trg_chat_conversations_updated_at
  before update on public.chat_conversations
  for each row execute function public.handle_updated_at();

create index if not exists idx_chat_conversations_user on public.chat_conversations (user_id, updated_at desc);

-- ------------------------------------------------------------------------------
-- 10. chat_messages (Mensagens do Professor IA com registro de modelo/tokens)
-- ------------------------------------------------------------------------------
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  ai_provider text,
  ai_model text,
  prompt_tokens integer,
  completion_tokens integer,
  total_tokens integer,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_chat_messages_conversation on public.chat_messages (conversation_id, created_at asc);

-- ------------------------------------------------------------------------------
-- 11. revision_queue (Revisão espaçada de questões erradas)
-- ------------------------------------------------------------------------------
create table if not exists public.revision_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  error_count integer not null default 1 check (error_count >= 1),
  last_selected_option char(1) check (last_selected_option in ('A', 'B', 'C', 'D', 'E')),
  difficulty_rating text not null default 'medio' check (difficulty_rating in ('facil', 'medio', 'dificil')),
  status text not null default 'pendente' check (status in ('pendente', 'em_revisao', 'dominada')),
  next_review_at timestamptz not null default timezone('utc'::text, now()),
  last_reviewed_at timestamptz,
  personal_notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, question_id)
);

drop trigger if exists trg_revision_queue_updated_at on public.revision_queue;
create trigger trg_revision_queue_updated_at
  before update on public.revision_queue
  for each row execute function public.handle_updated_at();

create index if not exists idx_revision_queue_user_due on public.revision_queue (user_id, status, next_review_at asc);

-- ------------------------------------------------------------------------------
-- 12. ai_usage_logs (Controle de limites e consumo de tokens no servidor)
-- ------------------------------------------------------------------------------
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  feature text not null check (feature in ('chat', 'generate_questions', 'explain_error', 'study_plan')),
  provider text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  total_tokens integer not null default 0,
  status text not null default 'ok' check (status in ('ok', 'error', 'rate_limited')),
  error_code text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_ai_usage_logs_user_date on public.ai_usage_logs (user_id, created_at desc);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Garante isolamento total por usuário autenticado (auth.uid()).
-- ==============================================================================

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.official_sources enable row level security;
alter table public.study_sessions enable row level security;
alter table public.questions enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.exam_answers enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.revision_queue enable row level security;
alter table public.ai_usage_logs enable row level security;

-- profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- subjects
drop policy if exists "subjects_all_own" on public.subjects;
create policy "subjects_all_own" on public.subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- topics
drop policy if exists "topics_all_own" on public.topics;
create policy "topics_all_own" on public.topics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- official_sources
drop policy if exists "official_sources_all_own" on public.official_sources;
create policy "official_sources_all_own" on public.official_sources
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- study_sessions
drop policy if exists "study_sessions_all_own" on public.study_sessions;
create policy "study_sessions_all_own" on public.study_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- questions
drop policy if exists "questions_all_own" on public.questions;
create policy "questions_all_own" on public.questions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- exam_attempts
drop policy if exists "exam_attempts_all_own" on public.exam_attempts;
create policy "exam_attempts_all_own" on public.exam_attempts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- exam_answers
drop policy if exists "exam_answers_all_own" on public.exam_answers;
create policy "exam_answers_all_own" on public.exam_answers
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- chat_conversations
drop policy if exists "chat_conversations_all_own" on public.chat_conversations;
create policy "chat_conversations_all_own" on public.chat_conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- chat_messages
drop policy if exists "chat_messages_all_own" on public.chat_messages;
create policy "chat_messages_all_own" on public.chat_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- revision_queue
drop policy if exists "revision_queue_all_own" on public.revision_queue;
create policy "revision_queue_all_own" on public.revision_queue
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ai_usage_logs
drop policy if exists "ai_usage_logs_select_own" on public.ai_usage_logs;
create policy "ai_usage_logs_select_own" on public.ai_usage_logs
  for select using (auth.uid() = user_id);
drop policy if exists "ai_usage_logs_insert_own" on public.ai_usage_logs;
create policy "ai_usage_logs_insert_own" on public.ai_usage_logs
  for insert with check (auth.uid() = user_id);
