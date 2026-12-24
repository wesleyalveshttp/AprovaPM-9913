import { Fragment, useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { apiRequest, formatMinutes } from '../lib/api.ts';
import type { SubjectStat } from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

export function StatsPage() {
  const [stats, setStats] = useState<SubjectStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<SubjectStat[]>('/api/stats');
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar estatísticas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  if (loading) return <LoadingState label="Calculando estatísticas..." />;

  const hasAnyData = stats.some((s) => s.answered > 0 || s.study_minutes > 0);

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadStats} />}

      {!hasAnyData ? (
        <EmptyState
          title="Ainda não há dados suficientes para estatísticas"
          description="Conclua sessões de estudo e simulados para visualizar seu aproveitamento real por disciplina e assunto."
          icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
        />
      ) : (
        <>
          {/* Performance Bars */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-bold text-[#102747]">
                Aproveitamento por disciplina
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Calculado apenas sobre questões efetivamente respondidas em simulados finalizados.
              </p>
            </div>
            <div className="space-y-4">
              {stats.map((s) => (
                <div key={s.subject_id || s.subject_name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0F172A]">
                      {s.subject_name}
                    </span>
                    <span className="font-mono text-[#64748B] tabular-nums">
                      {s.answered > 0 ? `${s.accuracy}% (${s.correct}/${s.answered})` : 'Sem questões'} ·{' '}
                      {formatMinutes(s.study_minutes)} estudados
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        s.accuracy >= 70
                          ? 'bg-emerald-600'
                          : s.accuracy >= 50
                            ? 'bg-[#287FEA]'
                            : s.answered > 0
                              ? 'bg-amber-500'
                              : 'bg-slate-200'
                      }`}
                      style={{ width: `${s.answered > 0 ? s.accuracy : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Detailed Table */}
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="px-5 py-3">Disciplina / Assunto</th>
                  <th className="px-4 py-3 text-right">Respondidas</th>
                  <th className="px-4 py-3 text-right">Acertos</th>
                  <th className="px-4 py-3 text-right">Erros</th>
                  <th className="px-4 py-3 text-right">Taxa</th>
                  <th className="px-5 py-3 text-right">Tempo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {stats.map((s) => (
                  <Fragment key={s.subject_id || s.subject_name}>
                    <tr className="bg-white">
                      <td className="px-5 py-3 font-semibold text-[#102747]">
                        {s.subject_name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {s.answered}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700 tabular-nums">
                        {s.correct}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-red-700 tabular-nums">
                        {s.wrong}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums">
                        {s.answered > 0 ? `${s.accuracy}%` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-[#64748B] tabular-nums">
                        {formatMinutes(s.study_minutes)}
                      </td>
                    </tr>
                    {s.topics.map((t) => (
                      <tr key={t.topic_id || t.topic_name} className="bg-[#F8FAFC]/60">
                        <td className="py-2.5 pl-10 pr-5 text-xs text-[#475569]">
                          {t.topic_name}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-[#64748B] tabular-nums">
                          {t.answered}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-700 tabular-nums">
                          {t.correct}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-red-700 tabular-nums">
                          {t.wrong}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-[#0F172A] tabular-nums">
                          {t.answered > 0 ? `${t.accuracy}%` : '—'}
                        </td>
                        <td className="px-5 py-2.5 text-right text-xs text-[#64748B]">
                          —
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
