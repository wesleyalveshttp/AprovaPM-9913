import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  MessageSquareText,
  RotateCcw,
} from 'lucide-react';
import { apiRequest, formatMinutes } from '../lib/api.ts';
import type {
  AppConfigStatus,
  AppPage,
  DashboardSummary,
  StudySession,
} from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

interface DashboardPageProps {
  configStatus: AppConfigStatus | null;
  onNavigate: (page: AppPage) => void;
  onProfileLoaded?: (profile: DashboardSummary['profile']) => void;
}

const LEVEL_LABELS = {
  basico: 'Básico',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
};

const SESSION_TYPE_LABELS: Record<StudySession['session_type'], string> = {
  teoria: 'Teoria',
  exercicios: 'Exercícios',
  revisao: 'Revisão',
  simulado: 'Simulado',
  professor_ia: 'Professor IA',
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function DashboardPage({
  configStatus,
  onNavigate,
  onProfileLoaded,
}: DashboardPageProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardSummary>('/api/dashboard');
      setData(res);
      onProfileLoaded?.(res.profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar seu painel de estudos.',
      );
    } finally {
      setLoading(false);
    }
  }, [onProfileLoaded]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function toggleSession(session: StudySession) {
    setTogglingId(session.id);
    try {
      const updated = await apiRequest<StudySession>(`/api/study-sessions/${session.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !session.completed }),
      });
      setData((prev) => {
        if (!prev) return prev;
        const nextSessions = prev.todaySessions.map((s) =>
          s.id === session.id ? updated : s,
        );
        const delta = updated.completed
          ? updated.duration_minutes
          : -updated.duration_minutes;
        return {
          ...prev,
          todaySessions: nextSessions,
          studiedMinutesToday: Math.max(0, prev.studiedMinutesToday + delta),
          studiedMinutesWeek: Math.max(0, prev.studiedMinutesWeek + delta),
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar sessão.');
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) return <LoadingState label="Carregando painel..." />;
  if (error && !data) return <ErrorBanner message={error} onRetry={loadDashboard} />;
  if (!data) return null;

  const firstName = data.profile.full_name.split(' ')[0] || 'Aluno';
  const dailyGoal = data.profile.daily_goal_minutes || 120;
  const dailyProgressPct = Math.min(
    100,
    Math.round((data.studiedMinutesToday / dailyGoal) * 100),
  );
  const needsEditalSetup = data.subjectCount === 0;

  return (
    <div className="space-y-8">
      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      {/* Hero Greeting Band */}
      <section className="rounded-2xl bg-[#102747] px-6 py-7 text-white sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#93C5FD]">
              {data.profile.target_exam} · Banca {data.profile.exam_board} · Nível{' '}
              {LEVEL_LABELS[data.profile.knowledge_level]}
            </p>
            <h2
              className="font-display text-2xl font-bold tracking-tight sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              {getGreeting()}, {firstName}.
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-slate-200">
              Foco prioritário atual em{' '}
              <span className="font-semibold text-white">
                {data.profile.priority_subject_name}
              </span>{' '}
              com meta diária de{' '}
              <span className="font-mono font-semibold text-white tabular-nums">
                {formatMinutes(dailyGoal)}
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('tutor')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#287FEA] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D6FD4] whitespace-nowrap"
            >
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              Falar com Professor IA
            </button>
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Gerenciar edital
            </button>
          </div>
        </div>

        {/* Daily Study Progress Bar */}
        <div className="mt-7 border-t border-white/15 pt-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-slate-200">Progresso da meta diária</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {formatMinutes(data.studiedMinutesToday)} / {formatMinutes(dailyGoal)} ({dailyProgressPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-[#287FEA] transition-all duration-300"
              style={{ width: `${dailyProgressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Honest Edital Validation Notice */}
      {needsEditalSetup && (
        <section className="flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="font-display text-sm font-semibold text-amber-950">
              Edital oficial ainda não cadastrado
            </h3>
            <p className="text-xs leading-relaxed text-amber-900">
              Nenhuma disciplina ou conteúdo do edital foi inventado. Cadastre as
              disciplinas oficiais e anexe trechos de fontes confiáveis para
              liberar simulados e respostas fundamentadas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subjects')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#102747] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#17355E] whitespace-nowrap"
          >
            Cadastrar disciplinas
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* 4 Key Metrics (real DB values only) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Tempo estudado (semana)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#102747] tabular-nums">
            {formatMinutes(data.studiedMinutesWeek)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Hoje: {formatMinutes(data.studiedMinutesToday)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Aproveitamento em simulados</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#102747] tabular-nums">
            {data.questionsAnsweredTotal > 0 ? `${data.accuracyPercent}%` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {data.questionsCorrectTotal} acertos · {data.questionsWrongTotal} erros
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Simulados concluídos</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#102747] tabular-nums">
            {data.examsCompleted}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {data.questionsUnansweredTotal} em branco registradas
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Revisões pendentes</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#102747] tabular-nums">
            {data.pendingRevisions}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {data.officialSourcesCount} fonte(s) oficial(is)
          </p>
        </div>
      </section>

      {/* Main Split: Today's Study Plan & Recent Exams */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#102747]">
              Metas de hoje
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="text-xs font-semibold text-[#287FEA] hover:text-[#1D6FD4] hover:underline"
            >
              Ver plano completo
            </button>
          </div>

          {data.todaySessions.length === 0 ? (
            <EmptyState
              title="Nenhuma sessão planejada para hoje"
              description="Monte suas metas diárias de estudo com foco nas disciplinas cadastradas para acompanhar seu tempo estudado com precisão."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('plan')}
                  className="rounded-lg bg-[#287FEA] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D6FD4]"
                >
                  Planejar estudos de hoje
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
              {data.todaySessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50"
                >
                  <button
                    type="button"
                    disabled={togglingId === session.id}
                    onClick={() => toggleSession(session)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    {session.completed ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="mt-0.5 h-5 w-5 shrink-0 text-slate-300"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-semibold ${
                          session.completed
                            ? 'text-[#64748B] line-through'
                            : 'text-[#0F172A]'
                        }`}
                      >
                        {session.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {session.subject_name || 'Estudo geral'} ·{' '}
                        {SESSION_TYPE_LABELS[session.session_type]} ·{' '}
                        <span className="font-mono tabular-nums">
                          {session.duration_minutes} min
                        </span>
                      </p>
                    </div>
                  </button>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      session.completed ? 'text-emerald-700' : 'text-[#64748B]'
                    }`}
                  >
                    {session.completed ? 'Concluída' : 'Pendente'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#102747]">
              Últimos simulados
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#287FEA] hover:text-[#1D6FD4] hover:underline"
            >
              Ver histórico
            </button>
          </div>

          {data.recentAttempts.length === 0 ? (
            <EmptyState
              title="Nenhum simulado realizado ainda"
              description="Ao finalizar seu primeiro simulado, o resultado real e as questões para revisão aparecerão aqui."
              icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="rounded-lg bg-[#102747] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#17355E]"
                >
                  Ir para simulados
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
              {data.recentAttempts.map((attempt) => (
                <div
                  key={attempt.id}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">
                      {attempt.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                      {attempt.correct_count}/{attempt.total_questions} acertos ·{' '}
                      {attempt.unanswered_count} em branco
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold text-[#102747] tabular-nums">
                      {attempt.status === 'finalizado'
                        ? `${Number(attempt.score_percent).toFixed(0)}%`
                        : 'Em aberto'}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      {new Date(attempt.started_at).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quick Revision & AI Usage Info */}
          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF5FE] text-[#287FEA]">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Fila de revisão
                </p>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {data.pendingRevisions} questão(ões) aguardando revisão
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('revision')}
              className="rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#102747] hover:bg-slate-50 whitespace-nowrap"
            >
              Revisar
            </button>
          </div>

          {configStatus && (
            <p className="px-1 text-xs text-[#64748B] tabular-nums">
              Uso do Professor IA hoje: {data.aiUsageToday.requests}/
              {data.aiUsageToday.limit} consultas ·{' '}
              {data.aiUsageToday.totalTokens.toLocaleString('pt-BR')} tokens ·{' '}
              Provedor {configStatus.aiProvider.toUpperCase()}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
