import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookMarked,
  MessageSquarePlus,
  Send,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  AppConfigStatus,
  ChatConversation,
  ChatMessage,
  DifficultyLevel,
  Question,
  Subject,
} from '../types/database.ts';
import { EmptyState, ErrorBanner } from '../components/ui/StateViews.tsx';

interface TutorPageProps {
  configStatus: AppConfigStatus | null;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

const SUGGESTED_PROMPTS = [
  'Explique passo a passo crase para quem está no nível básico, com exemplos simples.',
  'Qual a diferença entre compreensão e interpretação de texto no estilo AOCP?',
  'Monte uma revisão rápida de concordância verbal destacando pegadinhas comuns.',
];

export function TutorPage({
  configStatus,
  initialPrompt,
  onClearInitialPrompt,
}: TutorPageProps) {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [input, setInput] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Exercise generator state
  const [genOpen, setGenOpen] = useState(false);
  const [genSubjectId, setGenSubjectId] = useState('');
  const [genDifficulty, setGenDifficulty] = useState<DifficultyLevel>('facil');
  const [genCount, setGenCount] = useState(3);
  const [generating, setGenerating] = useState(false);
  const [genFeedback, setGenFeedback] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadInitial = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const [convData, subjData] = await Promise.all([
        apiRequest<ChatConversation[]>('/api/conversations'),
        apiRequest<Subject[]>('/api/subjects'),
      ]);
      setConversations(convData);
      setSubjects(subjData);
      if (subjData.length > 0 && !genSubjectId) {
        setGenSubjectId(subjData[0].id);
      }
      if (convData.length > 0 && !activeConvId) {
        setActiveConvId(convData[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar Professor IA.');
    } finally {
      setLoadingList(false);
    }
  }, [activeConvId, genSubjectId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    apiRequest<ChatMessage[]>(`/api/conversations/${activeConvId}/messages`)
      .then((data) => {
        if (!cancelled) setMessages(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar mensagens.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeConvId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function handleNewConversation(): Promise<string | null> {
    setError(null);
    try {
      const created = await apiRequest<ChatConversation>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Nova conversa',
          subject_id: selectedSubjectId || null,
        }),
      });
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      setMessages([]);
      return created.id;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar conversa.');
      return null;
    }
  }

  async function handleDeleteConversation(id: string) {
    try {
      await apiRequest(`/api/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir conversa.');
    }
  }

  async function handleSend(e?: FormEvent) {
    if (e) e.preventDefault();
    const content = input.trim();
    if (!content || sending) return;

    setError(null);
    setSending(true);
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        targetConvId = await handleNewConversation();
      }
      if (!targetConvId) return;

      const res = await apiRequest<{
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      }>(`/api/conversations/${targetConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content,
          subject_id: selectedSubjectId || null,
        }),
      });

      setInput('');
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      const refreshedConvs = await apiRequest<ChatConversation[]>('/api/conversations');
      setConversations(refreshedConvs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar pergunta.');
    } finally {
      setSending(false);
    }
  }

  async function handleGenerateExercises(e: FormEvent) {
    e.preventDefault();
    if (!genSubjectId) {
      setError('Selecione uma disciplina antes de gerar questões.');
      return;
    }
    setGenerating(true);
    setError(null);
    setGenFeedback(null);
    try {
      const res = await apiRequest<{
        questions: Question[];
        usedOfficialSources: boolean;
        sourceCount: number;
      }>('/api/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: genSubjectId,
          difficulty: genDifficulty,
          count: genCount,
        }),
      });
      setGenFeedback(
        `${res.questions.length} questão(ões) original(is) gerada(s) no estilo AOCP e salva(s) no seu banco de simulados. ` +
          (res.usedOfficialSources
            ? `Baseada(s) em ${res.sourceCount} fonte(s) oficial(is) cadastrada(s).`
            : 'Nenhuma fonte oficial encontrada para a disciplina: geradas como treino conceitual geral.'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar exercícios.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-5">
      {configStatus && !configStatus.aiConfigured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            O provedor de IA ativo ({configStatus.aiProvider.toUpperCase()}) ainda
            não possui chave configurada no servidor. Defina{' '}
            {configStatus.aiProvider === 'openai'
              ? 'OPENAI_API_KEY'
              : 'GEMINI_API_KEY'}{' '}
            nas variáveis de ambiente para ativar o Professor IA.
          </p>
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      {/* Compact Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-[#64748B]" htmlFor="tutor-subject">
            Contexto:
          </label>
          <select
            id="tutor-subject"
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#287FEA] focus:outline-none"
          >
            <option value="">Todas as disciplinas</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {configStatus && (
            <span className="text-xs text-[#64748B]">
              Provedor: {configStatus.aiProvider.toUpperCase()} · Modelo:{' '}
              <span className="font-mono">{configStatus.aiModel}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGenOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#102747] transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
            Gerar questões AOCP
          </button>
          <button
            type="button"
            onClick={handleNewConversation}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#102747] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#17355E] whitespace-nowrap"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Nova conversa
          </button>
        </div>
      </div>

      {/* Inline Exercise Generator Drawer */}
      {genOpen && (
        <form
          onSubmit={handleGenerateExercises}
          className="rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4"
        >
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-[#102747]">
              Gerar exercícios inéditos (estilo Instituto AOCP)
            </h3>
            <p className="text-xs text-[#64748B]">
              As questões criadas serão claramente marcadas como Gerada por IA e
              salvas no banco para uso nos simulados. Nenhuma lei ou artigo não
              cadastrado será inventado.
            </p>
          </div>

          {subjects.length === 0 ? (
            <p className="text-xs text-amber-800">
              Cadastre ao menos uma disciplina na tela Disciplinas e Edital antes
              de gerar exercícios.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Disciplina
                </label>
                <select
                  value={genSubjectId}
                  onChange={(e) => setGenSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Dificuldade
                </label>
                <select
                  value={genDifficulty}
                  onChange={(e) => setGenDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value="facil">Fácil (base)</option>
                  <option value="medio">Médio</option>
                  <option value="dificil">Difícil</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Quantidade
                </label>
                <select
                  value={genCount}
                  onChange={(e) => setGenCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                >
                  <option value={1}>1 questão</option>
                  <option value={3}>3 questões</option>
                  <option value={5}>5 questões</option>
                </select>
              </div>
            </div>
          )}

          {genFeedback && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              {genFeedback}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setGenOpen(false)}
              className="rounded-lg px-3 py-2 text-xs font-medium text-[#64748B] hover:bg-slate-100"
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={generating || subjects.length === 0}
              className="rounded-lg bg-[#287FEA] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D6FD4] disabled:opacity-50"
            >
              {generating ? 'Gerando exercícios...' : 'Gerar e salvar no banco'}
            </button>
          </div>
        </form>
      )}

      {/* Split Conversation History + Chat Canvas */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Conversations Sidebar */}
        <aside className="rounded-xl border border-[#E2E8F0] bg-white p-3 lg:col-span-3">
          <p className="px-2 pb-2 text-xs font-semibold text-[#64748B]">
            Conversas salvas
          </p>
          {loadingList ? (
            <div className="space-y-2 p-2">
              <div className="h-9 animate-pulse rounded bg-slate-100" />
              <div className="h-9 animate-pulse rounded bg-slate-100" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs leading-relaxed text-[#64748B]">
              Suas aulas com o Professor IA aparecerão aqui.
            </p>
          ) : (
            <div className="max-h-[440px] space-y-1 overflow-y-auto">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
                    activeConvId === conv.id
                      ? 'bg-[#EEF5FE] text-[#102747]'
                      : 'text-[#0F172A] hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveConvId(conv.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold">{conv.title}</p>
                    <p className="truncate text-[11px] text-[#64748B]">
                      {conv.subject_name || 'Geral'}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Excluir conversa"
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="rounded p-1 text-slate-400 opacity-70 transition-colors hover:bg-red-50 hover:text-red-700 lg:opacity-0 lg:group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Main Chat Panel */}
        <section className="flex min-h-[540px] flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white lg:col-span-9">
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            {loadingMessages ? (
              <div className="space-y-4">
                <div className="h-14 w-2/3 animate-pulse rounded-xl bg-slate-100" />
                <div className="ml-auto h-12 w-1/2 animate-pulse rounded-xl bg-slate-100" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8">
                <EmptyState
                  title="Professor IA — Soldado PMPE"
                  description="Pergunte sobre Língua Portuguesa ou qualquer disciplina cadastrada, cole uma questão para analisar cada alternativa (A–E) ou peça explicações adaptadas ao seu nível."
                />
                <div className="mt-5 grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-3">
                  {SUGGESTED_PROMPTS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setInput(suggestion)}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-left text-xs leading-relaxed text-[#0F172A] transition-colors hover:border-[#287FEA] hover:bg-[#EEF5FE]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[82%] ${
                          isUser
                            ? 'bg-[#102747] text-white'
                            : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                        }`}
                      >
                        {msg.content}
                      </div>
                      {!isUser && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-[#64748B]">
                          <span>
                            {msg.metadata?.hasSufficientSources
                              ? `Fontes consultadas: ${msg.metadata.sourceTitles?.join(', ')}`
                              : 'Sem fonte oficial cadastrada para este tema'}
                          </span>
                          {msg.total_tokens ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {msg.total_tokens} tokens
                              </span>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
                {sending && (
                  <div className="flex items-start">
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
                      Elaborando explicação didática...
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:p-4"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Digite sua dúvida ou cole uma questão com alternativas A–E..."
                className="flex-1 resize-none rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#287FEA] focus:outline-none focus:ring-2 focus:ring-[#287FEA]/20"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Enviar mensagem"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#287FEA] text-white transition-colors hover:bg-[#1D6FD4] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 px-1 text-[11px] text-[#64748B]">
              As respostas priorizam suas fontes oficiais cadastradas e não substituem a conferência do edital publicado.
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
