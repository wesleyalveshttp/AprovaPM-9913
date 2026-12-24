import { useEffect, useState, type FormEvent } from 'react';
import { Check, Save } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type {
  AiTutorTone,
  AppConfigStatus,
  KnowledgeLevel,
  Profile,
} from '../types/database.ts';
import { ErrorBanner } from '../components/ui/StateViews.tsx';

interface SettingsPageProps {
  profile: Profile | null;
  configStatus: AppConfigStatus | null;
  onProfileUpdated: (profile: Profile) => void;
}

export function SettingsPage({
  profile,
  configStatus,
  onProfileUpdated,
}: SettingsPageProps) {
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [level, setLevel] = useState<KnowledgeLevel>(profile?.knowledge_level || 'basico');
  const [dailyMinutes, setDailyMinutes] = useState(profile?.daily_goal_minutes || 120);
  const [dailyQuestions, setDailyQuestions] = useState(profile?.daily_question_goal || 20);
  const [prioritySubject, setPrioritySubject] = useState(
    profile?.priority_subject_name || 'Língua Portuguesa',
  );
  const [tone, setTone] = useState<AiTutorTone>(
    profile?.ai_tutor_tone || 'paciente_didatico',
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
    setLevel(profile.knowledge_level);
    setDailyMinutes(profile.daily_goal_minutes);
    setDailyQuestions(profile.daily_question_goal);
    setPrioritySubject(profile.priority_subject_name);
    setTone(profile.ai_tutor_tone);
  }, [profile]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await apiRequest<Profile>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          knowledge_level: level,
          daily_goal_minutes: dailyMinutes,
          daily_question_goal: dailyQuestions,
          priority_subject_name: prioritySubject.trim(),
          ai_tutor_tone: tone,
          onboarding_completed: true,
        }),
      });
      onProfileUpdated(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-6 lg:col-span-8"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[#102747]">
            Perfil de estudo do aluno
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            O Professor IA adapta a linguagem e as revisões usando estas preferências.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Nome completo
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              E-mail autorizado
            </label>
            <input
              type="email"
              disabled
              value={profile?.email || ''}
              className="w-full rounded-lg border border-[#E2E8F0] bg-slate-50 px-3.5 py-2.5 text-sm text-[#64748B]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Nível de base atual
            </label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as KnowledgeLevel)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="basico">Básico</option>
              <option value="intermediario">Intermediário</option>
              <option value="avancado">Avançado</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Disciplina prioritária
            </label>
            <input
              type="text"
              required
              value={prioritySubject}
              onChange={(e) => setPrioritySubject(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Meta diária (minutos)
            </label>
            <input
              type="number"
              min={15}
              max={720}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 font-mono text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Meta de questões / dia
            </label>
            <input
              type="number"
              min={5}
              max={200}
              value={dailyQuestions}
              onChange={(e) => setDailyQuestions(Number(e.target.value))}
              className="w-full rounded-lg border border-[#CBD5E1] px-3.5 py-2.5 font-mono text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
              Estilo do Professor IA
            </label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as AiTutorTone)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="paciente_didatico">Paciente e didático</option>
              <option value="direto_objetivo">Direto e objetivo</option>
              <option value="socratico">Por perguntas</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#287FEA] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D6FD4] disabled:opacity-60"
          >
            {saved ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Salvo com sucesso
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? 'Salvando...' : 'Salvar preferências'}
              </>
            )}
          </button>
        </div>
      </form>

      {/* Read-only Infrastructure Info (no secret inputs) */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-4">
          <h3 className="font-display text-sm font-bold text-[#102747]">
            Configuração do servidor
          </h3>
          <dl className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <dt className="text-[#64748B]">Banco e Auth</dt>
              <dd className="font-semibold text-[#102747]">
                {configStatus?.supabaseConfigured
                  ? 'Supabase conectado'
                  : 'Pendente'}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <dt className="text-[#64748B]">Restrição ADMIN_EMAIL</dt>
              <dd className="font-semibold text-[#102747]">
                {configStatus?.adminEmailConfigured ? 'Ativa' : 'Não definida'}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <dt className="text-[#64748B]">Provedor de IA</dt>
              <dd className="font-mono font-semibold uppercase text-[#102747]">
                {configStatus?.aiProvider || '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <dt className="text-[#64748B]">Modelo ativo</dt>
              <dd className="font-mono text-[#102747]">
                {configStatus?.aiModel || '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#64748B]">Limite diário de IA</dt>
              <dd className="font-mono text-[#102747] tabular-nums">
                {configStatus?.aiDailyLimit ?? 120} consultas
              </dd>
            </div>
          </dl>
          <p className="text-[11px] leading-relaxed text-[#64748B]">
            As chaves de API (Gemini e OpenAI) e o e-mail autorizado são gerenciados
            exclusivamente nas variáveis de ambiente do servidor.
          </p>
        </div>
      </aside>
    </div>
  );
}
