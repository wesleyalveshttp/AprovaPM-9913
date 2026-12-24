import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MessageSquareText,
  Plus,
  XCircle,
} from 'lucide-react';
import { apiRequest, formatSecondsClock } from '../lib/api.ts';
import type {
  DifficultyLevel,
  ExamAttempt,
  ExamMode,
  OptionLetter,
  Question,
  QuestionOrigin,
  Subject,
  Topic,
} from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

interface ExamsPageProps {
  onAskTutor: (prompt: string) => void;
}

const LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

function getOptionText(q: Question, letter: OptionLetter): string {
  const key = `option_${letter.toLowerCase()}` as keyof Question;
  return String(q[key] || '');
}

const ORIGIN_LABELS: Record<QuestionOrigin, string> = {
  oficial: 'Questão Oficial',
  ia_aocp: 'Gerada por IA (estilo AOCP)',
  manual: 'Cadastro Manual',
};

export function ExamsPage({ onAskTutor }: ExamsPageProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questionsPool, setQuestionsPool] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Setup state
  const [mode, setMode] = useState<ExamMode>('aleatorio');
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [questionCount, setQuestionCount] = useState(10);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(30);
  const [starting, setStarting] = useState(false);

  // Active exam runner
  const [activeAttempt, setActiveAttempt] = useState<ExamAttempt | null>(null);
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, OptionLetter | null>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Graded result
  const [gradedResult, setGradedResult] = useState<{
    attempt: ExamAttempt;
    questions: Question[];
    answers: Array<{ question_id: string; selected_option: OptionLetter | null; is_correct: boolean }>;
  } | null>(null);

  // Manual question form toggle
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [qOrigin, setQOrigin] = useState<QuestionOrigin>('oficial');
  const [qSubjectId, setQSubjectId] = useState('');
  const [qDifficulty, setQDifficulty] = useState<DifficultyLevel>('medio');
  const [qStatement, setQStatement] = useState('');
  const [qOpts, setQOpts] = useState<Record<OptionLetter, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
    E: '',
  });
  const [qCorrect, setQCorrect] = useState<OptionLetter>('A');
  const [qExplanation, setQExplanation] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subjData, qData] = await Promise.all([
        apiRequest<Subject[]>('/api/subjects'),
        apiRequest<Question[]>('/api/questions'),
      ]);
      setSubjects(subjData);
      setQuestionsPool(qData);
      if (subjData.length > 0 && !subjectId) {
        setSubjectId(subjData[0].id);
        setQSubjectId(subjData[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar simulados.');
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!subjectId) {
      setTopics([]);
      setTopicId('');
      return;
    }
    apiRequest<Topic[]>(`/api/topics?subjectId=${subjectId}`)
      .then((data) => {
        setTopics(data);
        setTopicId(data[0]?.id || '');
      })
      .catch(() => setTopics([]));
  }, [subjectId]);

  // Real exam stopwatch
  useEffect(() => {
    if (!activeAttempt || gradedResult) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt, gradedResult]);

  async function handleStartExam(e: FormEvent) {
    e.preventDefault();
    setStarting(true);
    setError(null);
    setGradedResult(null);
    try {
      const res = await apiRequest<{
        attempt: ExamAttempt;
        questions: Question[];
      }>('/api/exams/start', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          subject_id: mode === 'disciplina' || mode === 'assunto' ? subjectId || null : null,
          topic_id: mode === 'assunto' ? topicId || null : null,
          question_count: questionCount,
          time_limit_minutes: timeLimitMinutes,
        }),
      });
      setActiveAttempt(res.attempt);
      setExamQuestions(res.questions);
      setCurrentIndex(0);
      setSelectedAnswers({});
      setElapsedSeconds(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível iniciar o simulado.');
    } finally {
      setStarting(false);
    }
  }

  async function handleSubmitExam() {
    if (!activeAttempt || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        attempt: ExamAttempt;
        questions: Question[];
        answers: Array<{
          question_id: string;
          selected_option: OptionLetter | null;
          is_correct: boolean;
        }>;
      }>(`/api/exams/${activeAttempt.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          elapsed_seconds: elapsedSeconds,
          answers: examQuestions.map((q) => ({
            question_id: q.id,
            selected_option: selectedAnswers[q.id] ?? null,
          })),
        }),
      });
      setGradedResult(res);
      setActiveAttempt(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao corrigir simulado.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiRequest<Question>('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: qSubjectId || null,
          origin: qOrigin,
          difficulty: qDifficulty,
          statement: qStatement.trim(),
          option_a: qOpts.A.trim(),
          option_b: qOpts.B.trim(),
          option_c: qOpts.C.trim(),
          option_d: qOpts.D.trim(),
          option_e: qOpts.E.trim(),
          correct_option: qCorrect,
          explanation: qExplanation.trim(),
        }),
      });
      setQuestionsPool((prev) => [created, ...prev]);
      setQStatement('');
      setQOpts({ A: '', B: '', C: '', D: '', E: '' });
      setQExplanation('');
      setShowAddQuestion(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar questão.');
    }
  }

  if (loading) return <LoadingState label="Carregando banco de questões..." />;

  // Active Exam Runner View
  if (activeAttempt && examQuestions.length > 0) {
    const q = examQuestions[currentIndex];
    const selected = selectedAnswers[q.id] ?? null;
    const answeredCount = examQuestions.filter((item) => selectedAnswers[item.id]).length;
    const limitSeconds = activeAttempt.time_limit_minutes * 60;
    const remaining = Math.max(0, limitSeconds - elapsedSeconds);

    return (
      <div className="space-y-5">
        {error && <ErrorBanner message={error} />}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#102747]">
              {activeAttempt.title}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
              Questão {currentIndex + 1} de {examQuestions.length} ·{' '}
              {answeredCount} respondida(s) ·{' '}
              {examQuestions.length - answeredCount} em branco
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 font-mono text-sm font-semibold text-[#102747] tabular-nums">
              <Clock className="h-4 w-4 text-[#287FEA]" aria-hidden="true" />
              {formatSecondsClock(remaining)}
            </div>
            <button
              type="button"
              onClick={handleSubmitExam}
              disabled={submitting}
              className="rounded-lg bg-[#287FEA] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D6FD4] disabled:opacity-60"
            >
              {submitting ? 'Corrigindo...' : 'Finalizar e corrigir'}
            </button>
          </div>
        </div>

        {/* Question Card */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span>{ORIGIN_LABELS[q.origin]}</span>
            <span aria-hidden="true">·</span>
            <span>{q.subject_name || 'Disciplina geral'}</span>
            {q.topic_name && (
              <>
                <span aria-hidden="true">·</span>
                <span>{q.topic_name}</span>
              </>
            )}
          </div>

          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#0F172A] sm:text-[15px]">
            {q.statement}
          </p>

          <div className="space-y-2.5">
            {LETTERS.map((letter) => {
              const active = selected === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() =>
                    setSelectedAnswers((prev) => ({
                      ...prev,
                      [q.id]: prev[q.id] === letter ? null : letter,
                    }))
                  }
                  className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                    active
                      ? 'border-[#287FEA] bg-[#EEF5FE] text-[#102747]'
                      : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                      active
                        ? 'bg-[#287FEA] text-white'
                        : 'bg-slate-100 text-[#102747]'
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="leading-relaxed">{getOptionText(q, letter)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#102747] disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={currentIndex === examQuestions.length - 1}
                onClick={() =>
                  setCurrentIndex((i) => Math.min(examQuestions.length - 1, i + 1))
                }
                className="rounded-lg bg-[#102747] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                Próxima
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {examQuestions.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-8 w-8 rounded-md font-mono text-xs font-semibold tabular-nums transition-colors ${
                    idx === currentIndex
                      ? 'bg-[#102747] text-white'
                      : selectedAnswers[item.id]
                        ? 'bg-[#EEF5FE] text-[#287FEA] border border-[#287FEA]/40'
                        : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Graded Result View
  if (gradedResult) {
    const ansMap = new Map(
      gradedResult.answers.map((a) => [a.question_id, a]),
    );
    return (
      <div className="space-y-6">
        <section className="rounded-2xl bg-[#102747] p-6 text-white sm:p-8">
          <p className="text-xs font-medium text-[#93C5FD]">Correção concluída</p>
          <h2 className="mt-1 font-display text-2xl font-bold">
            {gradedResult.attempt.title}
          </h2>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-slate-300">Aproveitamento</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                {Number(gradedResult.attempt.score_percent).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300">Acertos</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                {gradedResult.attempt.correct_count}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300">Erros (enviados à revisão)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-red-300 tabular-nums">
                {gradedResult.attempt.wrong_count}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300">Em branco (não contam acerto)</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-200 tabular-nums">
                {gradedResult.attempt.unanswered_count}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setGradedResult(null)}
            className="mt-6 rounded-lg bg-[#287FEA] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D6FD4]"
          >
            Configurar novo simulado
          </button>
        </section>

        <div className="space-y-4">
          {gradedResult.questions.map((q, idx) => {
            const ans = ansMap.get(q.id);
            const selected = ans?.selected_option ?? null;
            const correct = q.correct_option;
            return (
              <article
                key={q.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#64748B]">
                    Questão {idx + 1} · {ORIGIN_LABELS[q.origin]}
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      !selected
                        ? 'text-slate-600'
                        : ans?.is_correct
                          ? 'text-emerald-700'
                          : 'text-red-700'
                    }`}
                  >
                    {!selected ? (
                      'Em branco (não pontuada)'
                    ) : ans?.is_correct ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Acertou ({selected})
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Errou · Marcada {selected} / Gabarito {correct}
                      </>
                    )}
                  </span>
                </div>

                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#0F172A]">
                  {q.statement}
                </p>

                <div className="space-y-1.5 text-xs">
                  {LETTERS.map((letter) => (
                    <div
                      key={letter}
                      className={`rounded-lg px-3 py-2 ${
                        letter === correct
                          ? 'bg-emerald-50 text-emerald-950 font-medium'
                          : letter === selected
                            ? 'bg-red-50 text-red-950'
                            : 'text-[#334155]'
                      }`}
                    >
                      <span className="font-mono font-bold">{letter})</span>{' '}
                      {getOptionText(q, letter)}
                      {q.options_explanation?.[letter] && (
                        <p className="mt-1 text-[11px] opacity-85">
                          {q.options_explanation[letter]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="rounded-lg bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#334155]">
                  <span className="font-semibold text-[#102747]">Comentário: </span>
                  {q.explanation}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAskTutor(
                      `Explique de forma simples e didática esta questão (por que a alternativa ${correct} está correta e por que as demais estão erradas):\n\n${q.statement}\nA) ${q.option_a}\nB) ${q.option_b}\nC) ${q.option_c}\nD) ${q.option_d}\nE) ${q.option_e}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#287FEA] hover:underline"
                >
                  <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                  Aprofundar explicação com o Professor IA
                </button>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  // Default Setup View
  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleStartExam}
          className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-7"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-[#102747]">
              Configurar novo simulado
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Questões em branco nunca são contabilizadas como acerto. Erros são
              enviados automaticamente para sua fila de revisão.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                ['aleatorio', 'Aleatório'],
                ['disciplina', 'Disciplina'],
                ['assunto', 'Assunto'],
                ['completo', 'Completo'],
                ['revisao', 'Revisão'],
              ] as Array<[ExamMode, string]>
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === m
                    ? 'border-[#287FEA] bg-[#EEF5FE] text-[#102747]'
                    : 'border-[#E2E8F0] text-[#64748B] hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(mode === 'disciplina' || mode === 'assunto') && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#64748B]">
                  Disciplina
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                >
                  {subjects.length === 0 ? (
                    <option value="">Nenhuma disciplina cadastrada</option>
                  ) : (
                    subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              {mode === 'assunto' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#64748B]">
                    Assunto
                  </label>
                  <select
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
                  >
                    {topics.length === 0 ? (
                      <option value="">Nenhum assunto cadastrado</option>
                    ) : (
                      topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">
                Nº de questões
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#64748B]">
                Tempo limite (min)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={starting || questionsPool.length === 0}
            className="w-full rounded-lg bg-[#287FEA] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D6FD4] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {starting ? 'Preparando simulado...' : 'Iniciar simulado agora'}
          </button>
        </form>

        {/* Pool summary & Add official question */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#102747]">
              Seu banco de questões
            </h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-[#F8FAFC] p-3">
                <p className="font-mono text-lg font-bold text-[#102747] tabular-nums">
                  {questionsPool.length}
                </p>
                <p className="text-[11px] text-[#64748B]">Total</p>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] p-3">
                <p className="font-mono text-lg font-bold text-[#102747] tabular-nums">
                  {questionsPool.filter((q) => q.origin === 'oficial').length}
                </p>
                <p className="text-[11px] text-[#64748B]">Oficiais</p>
              </div>
              <div className="rounded-lg bg-[#F8FAFC] p-3">
                <p className="font-mono text-lg font-bold text-[#102747] tabular-nums">
                  {questionsPool.filter((q) => q.origin === 'ia_aocp').length}
                </p>
                <p className="text-[11px] text-[#64748B]">Geradas IA</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAddQuestion((p) => !p)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] px-4 py-2 text-xs font-semibold text-[#102747] hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Cadastrar questão oficial ou manual
            </button>
          </div>

          {questionsPool.length === 0 && (
            <EmptyState
              title="Banco de questões vazio"
              description="Cadastre questões oficiais aqui ou abra o Professor IA para gerar exercícios inéditos de treino no estilo AOCP."
              icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
            />
          )}
        </div>
      </div>

      {/* Add Question Form */}
      {showAddQuestion && (
        <form
          onSubmit={handleSaveQuestion}
          className="rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-[#102747]">
            Cadastrar questão (A–E)
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={qOrigin}
              onChange={(e) => setQOrigin(e.target.value as QuestionOrigin)}
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            >
              <option value="oficial">Oficial (prova anterior)</option>
              <option value="manual">Manual / Autoral</option>
            </select>
            <select
              value={qSubjectId}
              onChange={(e) => setQSubjectId(e.target.value)}
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            >
              <option value="">Sem disciplina</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={qDifficulty}
              onChange={(e) => setQDifficulty(e.target.value as DifficultyLevel)}
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            >
              <option value="facil">Fácil</option>
              <option value="medio">Médio</option>
              <option value="dificil">Difícil</option>
            </select>
          </div>

          <textarea
            rows={3}
            required
            value={qStatement}
            onChange={(e) => setQStatement(e.target.value)}
            placeholder="Enunciado completo da questão..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {LETTERS.map((l) => (
              <input
                key={l}
                type="text"
                required
                value={qOpts[l]}
                onChange={(e) =>
                  setQOpts((prev) => ({ ...prev, [l]: e.target.value }))
                }
                placeholder={`Alternativa ${l}`}
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            ))}
            <select
              value={qCorrect}
              onChange={(e) => setQCorrect(e.target.value as OptionLetter)}
              className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#102747]"
            >
              {LETTERS.map((l) => (
                <option key={l} value={l}>
                  Gabarito correto: {l}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            required
            value={qExplanation}
            onChange={(e) => setQExplanation(e.target.value)}
            placeholder="Comentário explicativo e fonte do gabarito..."
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddQuestion(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#64748B] hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#102747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#17355E]"
            >
              Salvar questão no banco
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
