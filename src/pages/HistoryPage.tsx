import { useCallback, useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import { apiRequest, formatSecondsClock } from '../lib/api.ts';
import type { ExamAnswer, ExamAttempt, Question } from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

export function HistoryPage() {
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    attempt: ExamAttempt;
    questions: Question[];
    answers: ExamAnswer[];
  } | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<ExamAttempt[]>('/api/exams');
      setAttempts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar histórico.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function openDetail(attemptId: string) {
    setError(null);
    try {
      const data = await apiRequest<{
        attempt: ExamAttempt;
        questions: Question[];
        answers: ExamAnswer[];
      }>(`/api/exams/${attemptId}`);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir detalhes.');
    }
  }

  if (loading) return <LoadingState label="Carregando histórico..." />;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadHistory} />}

      {attempts.length === 0 ? (
        <EmptyState
          title="Nenhum simulado no histórico"
          description="Todos os simulados iniciados e finalizados serão registrados aqui com tempo, acertos, erros e questões em branco."
          icon={<History className="h-5 w-5" aria-hidden="true" />}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                <th className="px-5 py-3">Simulado</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3 text-right">Duração</th>
                <th className="px-4 py-3 text-right">Acertos</th>
                <th className="px-4 py-3 text-right">Erros</th>
                <th className="px-4 py-3 text-right">Branco</th>
                <th className="px-4 py-3 text-right">Nota</th>
                <th className="px-5 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {attempts.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-[#102747]">{a.title}</p>
                    <p className="text-xs text-[#64748B]">
                      {a.subject_name || 'Misto'} ·{' '}
                      {a.status === 'finalizado' ? 'Finalizado' : 'Em andamento'}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[#64748B] tabular-nums">
                    {new Date(a.started_at).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-[#0F172A] tabular-nums">
                    {formatSecondsClock(a.elapsed_seconds)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    {a.correct_count}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                    {a.wrong_count}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-[#64748B] tabular-nums">
                    {a.unanswered_count}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs font-bold text-[#102747] tabular-nums">
                    {a.status === 'finalizado'
                      ? `${Number(a.score_percent).toFixed(1)}%`
                      : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => openDetail(a.id)}
                      className="text-xs font-semibold text-[#287FEA] hover:underline whitespace-nowrap"
                    >
                      Ver detalhes
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1B33]/65 p-4"
        >
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#102747]">
                  {detail.attempt.title}
                </h3>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {detail.attempt.correct_count} acertos ·{' '}
                  {detail.attempt.wrong_count} erros ·{' '}
                  {detail.attempt.unanswered_count} em branco
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Fechar detalhes"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto p-6">
              {detail.questions.map((q, idx) => {
                const ans = detail.answers.find((a) => a.question_id === q.id);
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-[#E2E8F0] p-4 space-y-2 text-xs"
                  >
                    <p className="font-semibold text-[#102747]">
                      Questão {idx + 1} ·{' '}
                      {ans?.selected_option
                        ? ans.is_correct
                          ? `Acertou (${ans.selected_option})`
                          : `Errou (Marcou ${ans.selected_option} / Gabarito ${q.correct_option || '?'})`
                        : 'Não respondida'}
                    </p>
                    <p className="leading-relaxed text-[#0F172A]">{q.statement}</p>
                    {q.explanation && (
                      <p className="rounded-lg bg-[#F8FAFC] p-3 leading-relaxed text-[#475569]">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
