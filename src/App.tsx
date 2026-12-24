import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabaseClient } from './lib/supabase.ts';
import { apiRequest, ApiError } from './lib/api.ts';
import type { AppConfigStatus, AppPage, Profile } from './types/database.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Layout } from './components/Layout.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { TutorPage } from './pages/TutorPage.tsx';
import { SubjectsPage } from './pages/SubjectsPage.tsx';
import { ExamsPage } from './pages/ExamsPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { StatsPage } from './pages/StatsPage.tsx';
import { StudyPlanPage } from './pages/StudyPlanPage.tsx';
import { RevisionPage } from './pages/RevisionPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';

export default function App() {
  const [configStatus, setConfigStatus] = useState<AppConfigStatus | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [tutorInitialPrompt, setTutorInitialPrompt] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const status = await apiRequest<AppConfigStatus>(
        '/api/config/status',
        {},
        false,
      );
      setConfigStatus(status);
    } catch {
      setConfigStatus(null);
    }
  }, []);

  const verifyAndLoadProfile = useCallback(async () => {
    setAuthError(null);
    try {
      const loaded = await apiRequest<Profile>('/api/profile');
      setProfile(loaded);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAuthError(err.message);
        await supabaseClient?.auth.signOut();
        setSession(null);
        setProfile(null);
      } else if (err instanceof ApiError && err.status === 401) {
        setSession(null);
        setProfile(null);
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao validar acesso no servidor.',
        );
      }
    }
  }, []);

  useEffect(() => {
    loadConfig();

    if (!supabaseClient) {
      setBooting(false);
      return;
    }

    supabaseClient.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setBooting(false);
    });

    const { data: subscription } = supabaseClient.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        if (!nextSession) {
          setProfile(null);
        }
      },
    );

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [loadConfig]);

  useEffect(() => {
    if (session) {
      verifyAndLoadProfile();
    }
  }, [session, verifyAndLoadProfile]);

  async function handleSignOut() {
    await supabaseClient?.auth.signOut();
    setSession(null);
    setProfile(null);
    setActivePage('dashboard');
  }

  function handleAskTutor(prompt: string) {
    setTutorInitialPrompt(prompt);
    setActivePage('tutor');
  }

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9]">
        <p className="font-display text-sm font-semibold text-[#102747]">
          Carregando Aprova PMPE IA...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        configStatus={configStatus}
        authError={authError}
        onSignedIn={() => {
          setAuthError(null);
          supabaseClient?.auth.getSession().then(({ data }) => {
            setSession(data.session);
          });
        }}
      />
    );
  }

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      profile={profile}
      onSignOut={handleSignOut}
    >
      {activePage === 'dashboard' && (
        <DashboardPage
          configStatus={configStatus}
          onNavigate={setActivePage}
          onProfileLoaded={setProfile}
        />
      )}
      {activePage === 'tutor' && (
        <TutorPage
          configStatus={configStatus}
          initialPrompt={tutorInitialPrompt}
          onClearInitialPrompt={() => setTutorInitialPrompt(null)}
        />
      )}
      {activePage === 'subjects' && <SubjectsPage />}
      {activePage === 'exams' && <ExamsPage onAskTutor={handleAskTutor} />}
      {activePage === 'history' && <HistoryPage />}
      {activePage === 'stats' && <StatsPage />}
      {activePage === 'plan' && <StudyPlanPage profile={profile} />}
      {activePage === 'revision' && <RevisionPage onAskTutor={handleAskTutor} />}
      {activePage === 'settings' && (
        <SettingsPage
          profile={profile}
          configStatus={configStatus}
          onProfileUpdated={setProfile}
        />
      )}
    </Layout>
  );
}
