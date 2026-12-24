import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { DynamicTicketModal } from './components/DynamicTicketModal';
import { TicketDetailDrawer } from './components/TicketDetailDrawer';
import { LoginPage, defaultRouteForArchetype } from './pages/LoginPage';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { BusinessSupportHubPage } from './pages/BusinessSupportHubPage';
import { ClientPortalPage, DeveloperWorkspacePage } from './pages/RoleHomePages';
import { FeedbackWorkspacePage } from './pages/FeedbackWorkspacePage';
import { PeopleAndTeamsPage } from './pages/PeopleAndTeamsPage';
import { SettingsAndLogsPage } from './pages/SettingsAndLogsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

const AuthenticatedApp: React.FC = () => {
  const { user, loading } = useAuth();
  const [raiseModalProjectId, setRaiseModalProjectId] = useState<string | null | undefined>(undefined);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-subtle)' }}>
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const homeRoute = defaultRouteForArchetype(user.role.dashboard_archetype);
  const archetype = user.role.dashboard_archetype;

  const guard = (allowed: Array<'admin' | 'business_support' | 'developer' | 'client'>, element: React.ReactElement) =>
    allowed.includes(archetype) ? element : <Navigate to={homeRoute} replace />;

  return (
    <AppShell onRaiseTicket={(pid) => setRaiseModalProjectId(pid ?? null)}>
      <Routes>
        <Route path="/login" element={<Navigate to={homeRoute} replace />} />
        <Route path="/admin" element={guard(['admin', 'business_support'], <AdminConsolePage onSelectTicket={(id) => setSelectedTicketId(id)} />)} />
        <Route path="/projects/:projectSlug" element={<ProjectDetailPage onSelectTicket={(id) => setSelectedTicketId(id)} onRaiseForProject={(pid) => setRaiseModalProjectId(pid)} />} />
        <Route path="/support" element={guard(['business_support'], <BusinessSupportHubPage />)} />
        <Route path="/dev" element={guard(['developer'], <DeveloperWorkspacePage onSelectTicket={(id) => setSelectedTicketId(id)} />)} />
        <Route
          path="/client"
          element={guard(
            ['client'],
            <ClientPortalPage
              onRaiseForProject={(pid) => setRaiseModalProjectId(pid)}
              onSelectTicket={(id) => setSelectedTicketId(id)}
            />
          )}
        />
        <Route path="/feedback" element={<FeedbackWorkspacePage onSelectTicket={(id) => setSelectedTicketId(id)} />} />
        <Route path="/people" element={guard(['admin'], <PeopleAndTeamsPage />)} />
        <Route path="/settings" element={guard(['admin', 'business_support'], <SettingsAndLogsPage />)} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/config" element={<Navigate to="/admin" replace />} />
        <Route path="/audit" element={<Navigate to="/settings" replace />} />
        <Route path="*" element={<Navigate to={homeRoute} replace />} />
      </Routes>

      {raiseModalProjectId !== undefined && (
        <DynamicTicketModal
          defaultProjectId={raiseModalProjectId || undefined}
          onClose={() => setRaiseModalProjectId(undefined)}
          onCreated={(num) => showToast(`Ticket #${num} created`)}
        />
      )}

      {selectedTicketId && (
        <TicketDetailDrawer
          ticketId={selectedTicketId}
          onClose={() => setSelectedTicketId(null)}
          onChanged={() => showToast('Ticket updated')}
        />
      )}

      {toastMsg && (
        <div
          className="ops-card"
          style={{
            position: 'fixed',
            bottom: '22px',
            right: '24px',
            zIndex: 9999,
            padding: '10px 16px',
            borderColor: '#22c55e',
            fontWeight: 600,
            fontSize: '13px',
          }}
        >
          ✓ {toastMsg}
        </div>
      )}
    </AppShell>
  );
};

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AuthenticatedApp />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
