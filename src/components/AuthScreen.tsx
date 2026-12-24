import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabaseClient, isBrowserSupabaseConfigured } from '../lib/supabase.ts';
import type { AppConfigStatus } from '../types/database.ts';
import { INITIAL_SCHEMA_SQL } from '../data/sqlSchema.ts';

interface AuthScreenProps {
  configStatus: AppConfigStatus | null;
  authError?: string | null;
  onSignedIn: () => void;
}

const REQUIRED_ENV_LIST = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'ADMIN_EMAIL',
  'AI_PROVIDER (gemini ou openai)',
  'GEMINI_API_KEY / GEMINI_MODEL',
  'OPENAI_API_KEY / OPENAI_MODEL (opcional)',
];

export function AuthScreen({
  configStatus,
  authError,
  onSignedIn,
}: AuthScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [heroImageError, setHeroImageError] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  const supabaseReady =
    isBrowserSupabaseConfigured && (configStatus?.supabaseConfigured ?? true);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!supabaseReady || !supabaseClient) {
      setErrorMsg(
        'Configure as variáveis do Supabase (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY) para habilitar a autenticação real.',
      );
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('Informe seu e-mail autorizado e senha.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.session) {
        setErrorMsg(
          error?.message === 'Invalid login credentials'
            ? 'E-mail ou senha incorretos.'
            : error?.message || 'Não foi possível iniciar a sessão.',
        );
        return;
      }

      onSignedIn();
    } catch {
      setErrorMsg('Erro de conexão ao autenticar no Supabase.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(INITIAL_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Fallback ignored cleanly
    }
  }

  const displayedError = errorMsg || authError;

  return (
    <div className="min-h-screen bg-[#F4F6F9] lg:grid lg:grid-cols-12">
      {/* Editorial Navy Split Panel */}
      <aside className="relative hidden overflow-hidden bg-[#102747] lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:col-span-5">
        {!heroImageError ? (
          <img
            src="/src/assets/images/login_hero_pe_1797987029435.jpg"
            alt="Mesa de estudos organizada diante de janelas em arco com vista de Recife, Pernambuco"
            referrerPolicy="no-referrer"
            onError={() => setHeroImageError(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A1B33] via-[#102747] to-[#1F4478]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0A1B33] via-[#102747]/80 to-[#102747]/70"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3 p-10">
          {!emblemError ? (
            <img
              src="/src/assets/images/emblem_pmpe_study_1797987028438.jpg"
              alt="Emblema Aprova PMPE IA"
              referrerPolicy="no-referrer"
              onError={() => setEmblemError(true)}
              className="h-11 w-11 rounded-lg border border-white/15 object-cover"
            />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white">
            Aprova PMPE IA
          </span>
        </div>

        <div className="relative z-10 space-y-6 p-10 pb-12">
          <p className="text-xs font-medium tracking-wide text-[#93C5FD]">
            Polícia Militar de Pernambuco · Soldado
          </p>
          <h1
            className="max-w-md font-display text-3xl font-bold leading-tight text-white xl:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Preparação individual guiada por rigor, método e fontes oficiais.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-slate-200">
            Ambiente privado com Professor IA adaptado ao seu ritmo, simulados
            cronometrados no estilo Instituto AOCP, fila de revisão de erros e
            persistência segura no Supabase.
          </p>

          <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-xs text-slate-200">
            <div>
              <p className="font-mono text-base font-semibold text-white tabular-nums">
                2h/dia
              </p>
              <p className="mt-1 text-slate-300">Meta inicial</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-white tabular-nums">
                A–E
              </p>
              <p className="mt-1 text-slate-300">Estilo AOCP</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-white tabular-nums">
                RLS
              </p>
              <p className="mt-1 text-slate-300">Dados isolados</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Sign-In Form Panel */}
      <main className="flex min-h-screen flex-col items-center justify-center px-5 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md">
          {/* Mobile brand mark */}
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            {!emblemError ? (
              <img
                src="/src/assets/images/emblem_pmpe_study_1797987028438.jpg"
                alt="Emblema Aprova PMPE IA"
                referrerPolicy="no-referrer"
                onError={() => setEmblemError(true)}
                className="h-10 w-10 rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#102747] text-white">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <span className="font-display text-lg font-bold tracking-tight text-[#102747]">
              Aprova PMPE IA
            </span>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-7 sm:p-8">
            <div className="mb-6">
              <p className="text-xs font-medium text-[#64748B]">
                Acesso privado · Sem cadastro público
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#102747]">
                Entrar na plataforma
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                Utilize as credenciais do usuário autorizado cadastrado no
                Supabase Auth.
              </p>
            </div>

            {!supabaseReady && (
              <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
                <div className="flex items-start gap-2.5">
                  <Database
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="space-y-2">
                    <p className="font-semibold text-amber-950">
                      Configuração do Supabase pendente
                    </p>
                    <p className="text-amber-900">
                      A autenticação e a persistência são reais — nenhum login ou
                      dado é simulado. Defina as variáveis abaixo no ambiente e
                      execute o script SQL no seu projeto Supabase.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowSqlModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      <Database className="h-3.5 w-3.5" aria-hidden="true" />
                      Ver SQL e variáveis necessárias
                    </button>
                  </div>
                </div>
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                  aria-hidden="true"
                />
                <span>{displayedError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  E-mail autorizado
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 transition-colors focus:border-[#287FEA] focus:outline-none focus:ring-2 focus:ring-[#287FEA]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
                >
                  Senha
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 pr-11 text-sm text-[#0F172A] placeholder:text-slate-400 transition-colors focus:border-[#287FEA] focus:outline-none focus:ring-2 focus:ring-[#287FEA]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#287FEA] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1D6FD4] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                {loading ? 'Validando acesso...' : 'Entrar com segurança'}
                {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-[#E2E8F0] pt-5 text-xs text-[#64748B]">
              <span>Acesso restrito ao proprietário</span>
              <button
                type="button"
                onClick={() => setShowSqlModal(true)}
                className="font-medium text-[#287FEA] transition-colors hover:text-[#1D6FD4] hover:underline whitespace-nowrap"
              >
                Guia SQL / Config
              </button>
            </div>
          </div>

          <p className="mt-6 text-center text-xs text-[#64748B]">
            Supabase Auth · RLS ativo em todas as tabelas · IA executada apenas no servidor
          </p>
        </div>
      </main>

      {/* Setup SQL & Env Modal */}
      {showSqlModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1B33]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sql-modal-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <h3
                  id="sql-modal-title"
                  className="font-display text-lg font-bold text-[#102747]"
                >
                  Configuração do Supabase e variáveis de ambiente
                </h3>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Execute o SQL abaixo no SQL Editor do Supabase e configure o
                  ambiente no servidor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSqlModal(false)}
                aria-label="Fechar janela"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5">
              <div>
                <h4 className="text-xs font-semibold text-[#102747]">
                  Variáveis obrigatórias e opcionais (.env / Secrets)
                </h4>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {REQUIRED_ENV_LIST.map((name) => (
                    <div
                      key={name}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#102747]"
                    >
                      {name}
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[#64748B]">
                  Nunca coloque GEMINI_API_KEY, OPENAI_API_KEY, ADMIN_EMAIL ou
                  SUPABASE_SERVICE_ROLE_KEY com prefixo VITE_.
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#102747]">
                    Migration SQL (supabase/migrations/001_initial_schema.sql)
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#102747] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#17355E]"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        SQL copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiar SQL completo
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl border border-[#1E293B] bg-[#0A1B33] p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                  {INITIAL_SCHEMA_SQL}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
