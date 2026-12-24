import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatMinutes } from '../lib/api.ts';
import type {
  Profile,
  SessionType,
  StudySession,
  Subject,
} from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  teoria: 'Teoria',
  exercicios: 'Exercícios',
  revisao: 'Revisão',
  simulado: 'Simulado',
  professor_ia: 'Professor IA',
};

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function StudyPlanPage({ profile }: { profile: Profile | null }) {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [viewMode, setViewMode] = useState<'diario' | 'semanal'>('diario');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = isoDateOffset(0);
  const weekEnd = isoDateOffset(6);

  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [sessionType, setSessionType] = useState<SessionType>('teoria');
  const [plannedDate, setPlannedDate] = useState(today);
  const [durationMinutes, setDurationMinutes] = useState(60);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sesData, subjData] = await Promise.all([
        apiRequest<StudySession[]>(`/api/study-sessions?from=${today}&to=${weekEnd}`),
        apiRequest<Subject[]>('/api/subjects'),
      ]);
      setSessions(sesData);
      setSubjects(subjData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar plano de estudos.');
    } finally {
      setLoading(false);
    }
  }, [today, weekEnd]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddSession(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      const created = await apiRequest<StudySession>('/api/study-sessions', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          subject_id: subjectId || null,
          session_type: sessionType,
          planned_date: plannedDate,
          duration_minutes: durationMinutes,
        }),
      });
      setSessions((prev) =>
        [...prev, created].sort((a, b) => a.planned_date.localeCompare(b.planned_date)),
      );
      setTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar sessão.');
    }
  }

  async function handleToggle(session: StudySession) {
    try {
      const updated = await apiRequest<StudySession>(`/api/study-sessions/${session.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !session.completed }),
      });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? updated : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar sessão.');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiRequest(`/api/study-sessions/${id}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover sessão.');
    }
  }

  if (loading) return <LoadingState label="Carregando plano de estudos..." />;

  const dailyGoal = profile?.daily_goal_minutes || 120;
  const visibleSessions =
    viewMode === 'diario'
      ? sessions.filter((s) => s.planned_date === today)
      : sessions;

  const totalPlannedMinutes = visibleSessions.reduce(
    (sum, s) => sum + s.duration_minutes,
    0,
  );
  const totalCompletedMinutes = visibleSessions
    .filter((s) => s.completed)
    .reduce((sum, s) => sum + s.duration_minutes, 0);

  const groupedByDate = visibleSessions.reduce<Record<string, StudySession[]>>(
    (acc, ses) => {
      acc[ses.planned_date] = acc[ses.planned_date] || [];
      acc[ses.planned_date].push(ses);
      return acc;
    },
    {},
  );

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* Header & Mode Switch */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#102747]">
            Meta diária: {formatMinutes(dailyGoal)} · Prioridade:{' '}
            {profile?.priority_subject_name || 'Língua Portuguesa'}
          </h2>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {viewMode === 'diario' ? 'Hoje' : 'Próximos 7 dias'}:{' '}
            {formatMinutes(totalCompletedMinutes)} concluídos de{' '}
            {formatMinutes(totalPlannedMinutes)} planejados
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode('diario')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'diario'
                ? 'bg-white text-[#102747] shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Diário
          </button>
          <button
            type="button"
            onClick={() => setViewMode('semanal')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'semanal'
                ? 'bg-white text-[#102747] shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Semanal (7 dias)
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create Session Form */}
        <form
          onSubmit={handleAddSession}
          className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-4"
        >
          <h3 className="font-display text-sm font-bold text-[#102747]">
            Nova sessão de estudo
          </h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Título da tarefa
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Leitura e exercícios de Português"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Disciplina (opcional)
            </label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            >
              <option value="">Geral</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">
                Tipo
              </label>
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as SessionType)}
                className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-2 text-xs"
              >
                {Object.entries(SESSION_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">
                Duração (min)
              </label>
              <input
                type="number"
                min={5}
                max={360}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#64748B]">
              Data
            </label>
            <input
              type="date"
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs"
            />
          </div>
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#287FEA] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D6FD4]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar ao plano
          </button>
        </form>

        {/* Session List */}
        <div className="space-y-4 lg:col-span-8">
          {Object.keys(groupedByDate).length === 0 ? (
            <EmptyState
              title="Nenhuma sessão agendada neste período"
              description="Adicione blocos de estudo respeitando sua disponibilidade de 2 horas diárias, reservando tempo extra para sua disciplina prioritária."
              icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
            />
          ) : (
            Object.entries(groupedByDate).map(([dateKey, items]) => {
              const formattedDate = new Date(`${dateKey}T12:00:00`).toLocaleDateString(
                'pt-BR',
                { weekday: 'long', day: '2-digit', month: 'long' },
              );
              return (
                <div
                  key={dateKey}
                  className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                    <p className="text-xs font-semibold capitalize text-[#102747]">
                      {dateKey === today ? `Hoje · ${formattedDate}` : formattedDate}
                    </p>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">
                      {formatMinutes(
                        items.reduce((s, x) => s + x.duration_minutes, 0),
                      )}
                    </span>
                  </div>
                  <div className="divide-y divide-[#E2E8F0]">
                    {items.map((session) => (
                      <div
                        key={session.id}
                        className="flex items-center justify-between gap-3 px-5 py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggle(session)}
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
                              className={`text-sm font-semibold ${
                                session.completed
                                  ? 'text-[#64748B] line-through'
                                  : 'text-[#0F172A]'
                              }`}
                            >
                              {session.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[#64748B]">
                              {session.subject_name || 'Geral'} ·{' '}
                              {SESSION_TYPE_LABELS[session.session_type]} ·{' '}
                              <span className="font-mono tabular-nums">
                                {session.duration_minutes} min
                              </span>
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(session.id)}
                          aria-label={`Remover ${session.title}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
