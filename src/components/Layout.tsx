import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  RotateCcw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppPage, Profile } from '../types/database.ts';

interface LayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  profile: Profile | null;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppPage;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Visão Geral', shortLabel: 'Início', icon: LayoutDashboard },
  { id: 'tutor', label: 'Professor IA', shortLabel: 'Professor', icon: MessageSquareText },
  { id: 'subjects', label: 'Disciplinas e Edital', shortLabel: 'Edital', icon: BookOpen },
  { id: 'exams', label: 'Simulados', shortLabel: 'Simulados', icon: ClipboardCheck },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: History },
  { id: 'stats', label: 'Estatísticas', shortLabel: 'Dados', icon: BarChart3 },
  { id: 'plan', label: 'Plano de Estudos', shortLabel: 'Plano', icon: CalendarClock },
  { id: 'revision', label: 'Revisão de Erros', shortLabel: 'Revisão', icon: RotateCcw },
  { id: 'settings', label: 'Configurações', shortLabel: 'Ajustes', icon: Settings },
];

const MOBILE_BOTTOM_ITEMS: AppPage[] = ['dashboard', 'tutor', 'exams', 'plan', 'revision'];

const PAGE_TITLES: Record<AppPage, string> = {
  dashboard: 'Visão Geral',
  tutor: 'Professor IA',
  subjects: 'Disciplinas e Edital',
  exams: 'Simulados',
  history: 'Histórico de Simulados',
  stats: 'Estatísticas',
  plan: 'Plano de Estudos',
  revision: 'Revisão de Erros',
  settings: 'Configurações',
};

export function Layout({
  activePage,
  onNavigate,
  profile,
  onSignOut,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  function selectPage(page: AppPage) {
    onNavigate(page);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F172A]">
      {/* Desktop Fixed Navy Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col bg-[#102747] text-white lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-6">
          {!emblemError ? (
            <img
              src="/src/assets/images/emblem_pmpe_study_1797987028438.jpg"
              alt="Aprova PMPE IA"
              referrerPolicy="no-referrer"
              onError={() => setEmblemError(true)}
              className="h-8 w-8 rounded-md object-cover"
            />
          ) : (
            <ShieldCheck className="h-6 w-6 text-[#559BF2]" aria-hidden="true" />
          )}
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            Aprova PMPE IA
          </span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPage(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#287FEA] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-semibold text-white">
              {profile?.full_name || 'Aluno PMPE'}
            </p>
            <p className="truncate text-xs text-slate-300">
              {profile?.email || 'Acesso privado'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-white/15"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#0A1B33]/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#102747] text-white">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-5">
              <span className="font-display text-base font-bold tracking-tight">
                Aprova PMPE IA
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectPage(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#287FEA] text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-4">
              <p className="truncate px-2 text-sm font-semibold">
                {profile?.full_name || 'Aluno PMPE'}
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sair da conta
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-[260px]">
        {/* Clean Single-Row Top Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu de navegação"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#102747] hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[#64748B] sm:inline whitespace-nowrap">
                PMPE Soldado
              </span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-display text-base font-bold text-[#102747] sm:text-lg">
                {PAGE_TITLES[activePage]}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {activePage !== 'exams' && (
              <button
                type="button"
                onClick={() => selectPage('exams')}
                className="rounded-lg bg-[#287FEA] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D6FD4] whitespace-nowrap shrink-0"
              >
                Iniciar simulado
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
          <div className="mx-auto w-full max-w-[1200px]">{children}</div>
        </main>

        {/* Compact Mobile Bottom Navigation */}
        <nav
          aria-label="Atalhos inferiores"
          className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[#E2E8F0] bg-white lg:hidden"
        >
          {MOBILE_BOTTOM_ITEMS.map((pageId) => {
            const item = NAV_ITEMS.find((n) => n.id === pageId)!;
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPage(item.id)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#287FEA]' : 'text-[#64748B]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
