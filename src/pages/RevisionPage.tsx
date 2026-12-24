import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  MessageSquareText,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { RevisionItem, RevisionStatus } from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

interface RevisionPageProps {
  onAskTutor: (prompt: string) => void;
}

const STATUS_LABELS: Record<RevisionStatus, string> = {
  pendente: 'Pendente',
  em_revisao: 'Em revisão',
  dominada: 'Dominada',
};

export function RevisionPage({ onAskTutor }: RevisionPageProps) {
  const [items, setItems] = useState<RevisionItem[]>([]);
  const [filter, setFilter] = useState<'todas' | RevisionStatus>('pendente');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const loadRevisions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = filter === 'todas' ? '' : `?status=${filter}`;
      const data = await apiRequest<RevisionItem[]>(`/api/revisions${qs}`);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar revisões.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadRevisions();
  }, [loadRevisions]);

  async function handleUpdate(
    item: RevisionItem,
    payload: { status: RevisionStatus; schedule_days?: number },
  ) {
    try {
      await apiRequest(`/api/revisions/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadRevisions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar revisão.');
    }
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadRevisions} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-5 py-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#102747]">
            Revisão de questões erradas
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Erros em simulados entram automaticamente aqui para repetição espaçada.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(['pendente', 'em_revisao', 'dominada', 'todas'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === st
                  ? 'bg-white text-[#102747] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {st === 'todas' ? 'Todas' : STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando fila de revisão..." />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nenhuma questão nesta fila"
          description="Quando você errar uma questão em um simulado, ela aparecerá aqui com gabarito comentado e botão para tirar dúvidas com o Professor IA."
          icon={<RotateCcw className="h-5 w-5" aria-hidden="true" />}
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const q = item.question;
            const revealed = Boolean(revealedIds[item.id]);
            return (
              <article
                key={item.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>
                    {item.subject_name || 'Disciplina geral'}
                    {item.topic_name ? ` · ${item.topic_name}` : ''} · Erros:{' '}
                    <span className="font-mono font-semibold text-red-700 tabular-nums">
                      {item.error_count}
                    </span>
                  </span>
                  <span>Status: {STATUS_LABELS[item.status]}</span>
                </div>

                {q && (
                  <>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#0F172A]">
                      {q.statement}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      className="text-xs font-semibold text-[#287FEA] hover:underline"
                    >
                      {revealed ? 'Ocultar gabarito e comentário' : 'Mostrar gabarito e comentário'}
                    </button>

                    {revealed && (
                      <div className="rounded-xl bg-[#F8FAFC] p-4 space-y-2 text-xs">
                        <p className="font-semibold text-[#102747]">
                          Gabarito correto: {q.correct_option}
                          {item.last_selected_option
                            ? ` · Sua última escolha: ${item.last_selected_option}`
                            : ''}
                        </p>
                        <p className="leading-relaxed text-[#334155]">{q.explanation}</p>
                      </div>
                    )}
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdate(item, { status: 'em_revisao', schedule_days: 3 })
                    }
                    className="rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#102747] hover:bg-slate-50"
                  >
                    Revisar em 3 dias
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdate(item, { status: 'dominada', schedule_days: 14 })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Marcar como dominada
                  </button>
                  {q && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskTutor(
                          `Errei esta questão (${item.error_count} vez(es)) e quero entender o motivo do meu erro em detalhes:\n\n${q.statement}\nGabarito: ${q.correct_option}${item.last_selected_option ? ` / Eu marquei: ${item.last_selected_option}` : ''}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#287FEA] hover:bg-[#EEF5FE]"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                      Pedir ajuda ao Professor IA
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
