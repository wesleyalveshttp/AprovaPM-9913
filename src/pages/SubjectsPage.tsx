import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  EditalStatus,
  OfficialSource,
  SourceType,
  StudyStatus,
  Subject,
  Topic,
} from '../types/database.ts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/ui/StateViews.tsx';

const EDITAL_STATUS_LABELS: Record<EditalStatus, string> = {
  pendente_validacao: 'Aguardando validação do edital',
  validado_edital: 'Validado no edital oficial',
  personalizado: 'Personalizado',
};

const STUDY_STATUS_LABELS: Record<StudyStatus, string> = {
  nao_iniciado: 'Não iniciado',
  em_estudo: 'Em estudo',
  revisar: 'Revisar',
  dominado: 'Dominado',
};

const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  edital: 'Edital oficial',
  lei: 'Legislação',
  prova_oficial: 'Prova oficial',
  apostila_oficial: 'Material oficial',
  sumula: 'Súmula',
  outro: 'Outro',
};

export function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [sources, setSources] = useState<OfficialSource[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'edital' | 'fontes'>('edital');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Forms
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectPriority, setNewSubjectPriority] = useState(false);
  const [newSubjectStatus, setNewSubjectStatus] =
    useState<EditalStatus>('pendente_validacao');

  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicRef, setNewTopicRef] = useState('');

  const [srcTitle, setSrcTitle] = useState('');
  const [srcType, setSrcType] = useState<SourceType>('edital');
  const [srcIssuer, setSrcIssuer] = useState('');
  const [srcYear, setSrcYear] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcExcerpt, setSrcExcerpt] = useState('');
  const [srcVerified, setSrcVerified] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subjData, srcData] = await Promise.all([
        apiRequest<Subject[]>('/api/subjects'),
        apiRequest<OfficialSource[]>('/api/sources'),
      ]);
      setSubjects(subjData);
      setSources(srcData);
      if (subjData.length > 0) {
        setSelectedSubjectId((prev) =>
          prev && subjData.some((s) => s.id === prev) ? prev : subjData[0].id,
        );
      } else {
        setSelectedSubjectId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar disciplinas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedSubjectId) {
      setTopics([]);
      return;
    }
    apiRequest<Topic[]>(`/api/topics?subjectId=${selectedSubjectId}`)
      .then(setTopics)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Erro ao carregar assuntos.'),
      );
  }, [selectedSubjectId]);

  async function handleAddSubject(e: FormEvent) {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    setError(null);
    try {
      const created = await apiRequest<Subject>('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: newSubjectName.trim(),
          is_priority: newSubjectPriority,
          edital_status: newSubjectStatus,
        }),
      });
      setSubjects((prev) => [...prev, { ...created, topic_count: 0, question_count: 0 }]);
      setSelectedSubjectId(created.id);
      setNewSubjectName('');
      setNewSubjectPriority(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar disciplina.');
    }
  }

  async function handleDeleteSubject(id: string) {
    try {
      await apiRequest(`/api/subjects/${id}`, { method: 'DELETE' });
      const next = subjects.filter((s) => s.id !== id);
      setSubjects(next);
      if (selectedSubjectId === id) {
        setSelectedSubjectId(next[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover disciplina.');
    }
  }

  async function handleToggleSubjectValidated(subj: Subject) {
    const nextStatus: EditalStatus =
      subj.edital_status === 'validado_edital'
        ? 'pendente_validacao'
        : 'validado_edital';
    try {
      const updated = await apiRequest<Subject>(`/api/subjects/${subj.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ edital_status: nextStatus }),
      });
      setSubjects((prev) =>
        prev.map((s) => (s.id === subj.id ? { ...s, ...updated } : s)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  }

  async function handleAddTopic(e: FormEvent) {
    e.preventDefault();
    if (!selectedSubjectId || !newTopicName.trim()) return;
    try {
      const created = await apiRequest<Topic>('/api/topics', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: selectedSubjectId,
          name: newTopicName.trim(),
          edital_reference: newTopicRef.trim() || null,
          edital_status: 'pendente_validacao',
        }),
      });
      setTopics((prev) => [...prev, created]);
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === selectedSubjectId
            ? { ...s, topic_count: (s.topic_count || 0) + 1 }
            : s,
        ),
      );
      setNewTopicName('');
      setNewTopicRef('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar assunto.');
    }
  }

  async function handleUpdateTopicStatus(topic: Topic, study_status: StudyStatus) {
    try {
      const updated = await apiRequest<Topic>(`/api/topics/${topic.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ study_status }),
      });
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar assunto.');
    }
  }

  async function handleDeleteTopic(topicId: string) {
    try {
      await apiRequest(`/api/topics/${topicId}`, { method: 'DELETE' });
      setTopics((prev) => prev.filter((t) => t.id !== topicId));
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === selectedSubjectId
            ? { ...s, topic_count: Math.max(0, (s.topic_count || 0) - 1) }
            : s,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover assunto.');
    }
  }

  async function handleAddSource(e: FormEvent) {
    e.preventDefault();
    if (!srcTitle.trim() || srcExcerpt.trim().length < 10) {
      setError('Informe título e um trecho com pelo menos 10 caracteres.');
      return;
    }
    setError(null);
    try {
      const created = await apiRequest<OfficialSource>('/api/sources', {
        method: 'POST',
        body: JSON.stringify({
          title: srcTitle.trim(),
          subject_id: selectedSubjectId || null,
          source_type: srcType,
          issuer: srcIssuer.trim() || null,
          reference_year: srcYear ? Number(srcYear) : null,
          source_url: srcUrl.trim() || null,
          content_excerpt: srcExcerpt.trim(),
          is_verified: srcVerified,
        }),
      });
      setSources((prev) => [created, ...prev]);
      setSrcTitle('');
      setSrcIssuer('');
      setSrcYear('');
      setSrcUrl('');
      setSrcExcerpt('');
      setSrcVerified(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar fonte oficial.');
    }
  }

  async function handleDeleteSource(id: string) {
    try {
      await apiRequest(`/api/sources/${id}`, { method: 'DELETE' });
      setSources((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover fonte.');
    }
  }

  if (loading) return <LoadingState label="Carregando disciplinas e edital..." />;

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId) || null;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={loadAll} />}

      {/* Policy Banner */}
      <section className="flex flex-col gap-3 rounded-xl border border-[#CBD5E1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#102747]">
            Estrutura administrável do edital PMPE
          </h2>
          <p className="text-xs leading-relaxed text-[#64748B]">
            Para evitar conteúdo inventado, nenhuma disciplina ou lei é
            pré-preenchida automaticamente. Cadastre ou valide os tópicos
            conforme o edital oficial publicado pela banca e anexe trechos em
            Fontes Oficiais para fundamentar o Professor IA.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('edital')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'edital'
                ? 'bg-white text-[#102747] shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Disciplinas e Assuntos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fontes')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'fontes'
                ? 'bg-white text-[#102747] shadow-sm'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Fontes Oficiais ({sources.length})
          </button>
        </div>
      </section>

      {activeTab === 'edital' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Subjects Column */}
          <div className="space-y-4 lg:col-span-5">
            <form
              onSubmit={handleAddSubject}
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-[#102747]">
                Adicionar disciplina
              </h3>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Ex.: Língua Portuguesa"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#287FEA] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={newSubjectStatus}
                  onChange={(e) => setNewSubjectStatus(e.target.value as EditalStatus)}
                  className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs text-[#0F172A]"
                >
                  <option value="pendente_validacao">Aguardando validação</option>
                  <option value="validado_edital">Validado no edital</option>
                  <option value="personalizado">Personalizado</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={newSubjectPriority}
                    onChange={(e) => setNewSubjectPriority(e.target.checked)}
                    className="rounded border-slate-300 text-[#287FEA]"
                  />
                  Prioritária
                </label>
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#102747] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#17355E]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Cadastrar disciplina
              </button>
            </form>

            {subjects.length === 0 ? (
              <EmptyState
                title="Nenhuma disciplina cadastrada"
                description="Use o formulário acima para começar a estruturar as disciplinas do concurso."
                icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                {subjects.map((subj) => {
                  const selected = subj.id === selectedSubjectId;
                  return (
                    <div
                      key={subj.id}
                      className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                        selected ? 'bg-[#EEF5FE]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSubjectId(subj.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-[#102747]">
                          {subj.name}
                          {subj.is_priority ? ' · Prioritária' : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                          {EDITAL_STATUS_LABELS[subj.edital_status]} ·{' '}
                          {subj.topic_count || 0} assunto(s) ·{' '}
                          {subj.question_count || 0} questão(ões)
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleSubjectValidated(subj)}
                          title="Alternar validação no edital"
                          className={`rounded-md p-1.5 transition-colors ${
                            subj.edital_status === 'validado_edital'
                              ? 'text-emerald-700 hover:bg-emerald-50'
                              : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubject(subj.id)}
                          aria-label={`Remover ${subj.name}`}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Topics Column */}
          <div className="space-y-4 lg:col-span-7">
            {!selectedSubject ? (
              <EmptyState
                title="Selecione uma disciplina"
                description="Escolha ou cadastre uma disciplina ao lado para adicionar e acompanhar os assuntos previstos no edital."
              />
            ) : (
              <>
                <form
                  onSubmit={handleAddTopic}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#102747]">
                      Assuntos de {selectedSubject.name}
                    </h3>
                    <span className="text-xs text-[#64748B]">
                      {EDITAL_STATUS_LABELS[selectedSubject.edital_status]}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={newTopicName}
                      onChange={(e) => setNewTopicName(e.target.value)}
                      placeholder="Nome do assunto conforme edital"
                      className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#287FEA] focus:outline-none sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={newTopicRef}
                      onChange={(e) => setNewTopicRef(e.target.value)}
                      placeholder="Item do edital (opc.)"
                      className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#287FEA] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#287FEA] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D6FD4]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Adicionar assunto
                  </button>
                </form>

                {topics.length === 0 ? (
                  <EmptyState
                    title="Nenhum assunto cadastrado"
                    description="Importe manualmente os tópicos do edital oficial para organizar seu estudo e vincular questões."
                  />
                ) : (
                  <div className="divide-y divide-[#E2E8F0] overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                    {topics.map((topic) => (
                      <div
                        key={topic.id}
                        className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A]">
                            {topic.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            {topic.edital_reference
                              ? `Ref.: ${topic.edital_reference} · `
                              : ''}
                            {EDITAL_STATUS_LABELS[topic.edital_status]}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <select
                            aria-label={`Status de estudo de ${topic.name}`}
                            value={topic.study_status}
                            onChange={(e) =>
                              handleUpdateTopicStatus(
                                topic,
                                e.target.value as StudyStatus,
                              )
                            }
                            className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A]"
                          >
                            {Object.entries(STUDY_STATUS_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteTopic(topic.id)}
                            aria-label={`Remover ${topic.name}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* Official Sources Tab */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddSource}
            className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5"
          >
            <h3 className="font-display text-sm font-bold text-[#102747]">
              Cadastrar fonte oficial
            </h3>
            <p className="text-xs leading-relaxed text-[#64748B]">
              Cole trechos do edital, leis secas ou provas oficiais. O Professor
              IA usará este material como referência prioritária.
            </p>
            <input
              type="text"
              required
              value={srcTitle}
              onChange={(e) => setSrcTitle(e.target.value)}
              placeholder="Título da fonte (ex.: Edital PMPE Soldado)"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={srcType}
                onChange={(e) => setSrcType(e.target.value as SourceType)}
                className="rounded-lg border border-[#CBD5E1] px-2.5 py-2 text-xs"
              >
                {Object.entries(SOURCE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={srcYear}
                onChange={(e) => setSrcYear(e.target.value)}
                placeholder="Ano (opc.)"
                className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
              />
            </div>
            <input
              type="text"
              value={srcIssuer}
              onChange={(e) => setSrcIssuer(e.target.value)}
              placeholder="Órgão/Banca emissora (opc.)"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <input
              type="url"
              value={srcUrl}
              onChange={(e) => setSrcUrl(e.target.value)}
              placeholder="Link oficial https://... (opc.)"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs"
            />
            <textarea
              rows={5}
              required
              value={srcExcerpt}
              onChange={(e) => setSrcExcerpt(e.target.value)}
              placeholder="Cole o trecho oficial da lei, edital ou gabarito comentado..."
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs leading-relaxed"
            />
            <label className="inline-flex items-center gap-2 text-xs text-[#0F172A]">
              <input
                type="checkbox"
                checked={srcVerified}
                onChange={(e) => setSrcVerified(e.target.checked)}
                className="rounded border-slate-300 text-[#287FEA]"
              />
              Fonte conferida no documento oficial
            </label>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#287FEA] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D6FD4]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Salvar fonte oficial
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {sources.length === 0 ? (
              <EmptyState
                title="Nenhuma fonte oficial cadastrada"
                description="Sem fontes oficiais, o Professor IA alertará explicitamente sempre que não houver base documental suficiente para confirmar um dispositivo legal ou item do edital."
                icon={<FileText className="h-5 w-5" aria-hidden="true" />}
              />
            ) : (
              sources.map((src) => (
                <article
                  key={src.id}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#102747]">
                        {src.title}
                      </h4>
                      <p className="mt-1 text-xs text-[#64748B]">
                        {SOURCE_TYPE_LABELS[src.source_type]}
                        {src.issuer ? ` · ${src.issuer}` : ''}
                        {src.reference_year ? ` · ${src.reference_year}` : ''} ·{' '}
                        {src.is_verified ? 'Verificada' : 'Aguardando validação'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSource(src.id)}
                      aria-label={`Remover ${src.title}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-[#334155]">
                    {src.content_excerpt.slice(0, 420)}
                    {src.content_excerpt.length > 420 ? '...' : ''}
                  </p>
                  {src.source_url && (
                    <a
                      href={src.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#287FEA] hover:underline"
                    >
                      Abrir link oficial
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
