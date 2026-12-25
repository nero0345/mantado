import { Suspense, useEffect } from 'react';
import { Redirect, Route, Switch } from 'wouter';
import { AppShell } from './components/AppShell.tsx';
import { AndroidAppOffer } from './components/AndroidAppOffer.tsx';
import { InviteWhileSignedIn } from './components/InviteWhileSignedIn.tsx';
import { SharedIn } from './components/SharedIn.tsx';
import { Toasts } from './components/common.tsx';
import { problemMessage } from './lib/format.ts';
import { useSession } from './lib/hooks.ts';
import { startNotifications } from './lib/notifications.ts';
import { sync } from './lib/sync.ts';
import { openTask, showToast } from './lib/ui-state.ts';
import { CalendarPage, CalendarRedirect, HelpPage, loadPages, ReviewPage, SettingsPage, SettingsSubPage, TemplatesPage, TopicPage, TopicsPage, TrashPage } from './lib/pages.ts';
import { TasksPage } from './pages/TasksPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { StartPage } from './pages/StartPage.tsx';
import { t } from '@family-tasks/shared';

export function App() {
  const session = useSession();

  useEffect(() => {
    if (!session) {
      openTask(null);
      return;
    }
    void sync.noteOwner(session.user.id);
    sync.start();
    const stopNotifications = startNotifications();
    const stopLoading = loadPages();
    const off = sync.onProblems((problems) => {
      for (const p of problems.slice(0, 3)) {
        // Superseded fields are normal conflict resolution, not worth a message.
        if (p.status === 'partial' && !p.rejected_fields?.length) continue;
        showToast(problemMessage(p.reason, p.rejected_fields), 'error');
      }
    });
    return () => {
      off();
      stopNotifications();
      stopLoading();
      sync.stop();
    };
  }, [session?.token]);

  if (!session) {
    return (
      <>
        <LoginPage />
        <Toasts />
      </>
    );
  }

  return (
    <>
      <AppShell>
        <Suspense fallback={null}>
          <Switch>
            <Route path="/" component={StartPage} />
            <Route path="/tasks" component={TasksPage} />
            <Route path="/inbox">
              <Redirect to="/tasks" replace />
            </Route>
            <Route path="/calendar" component={CalendarRedirect} />
            <Route path="/calendar/:mode/:date">{(params) => <CalendarPage mode={params.mode} date={params.date} />}</Route>
            <Route path="/topics" component={TopicsPage} />
            <Route path="/topics/:id">{(params) => <TopicPage id={params.id} />}</Route>
            <Route path="/settings" component={SettingsPage} />
            <Route path="/settings/:section">{(params) => <SettingsSubPage section={params.section} />}</Route>
            <Route path="/templates" component={TemplatesPage} />
            <Route path="/trash" component={TrashPage} />
            <Route path="/review" component={ReviewPage} />
            <Route path="/help" component={HelpPage} />
            <Route>
              <div className="page">
                <p className="empty">{t('Diese Seite gibt es nicht.')}</p>
              </div>
            </Route>
          </Switch>
        </Suspense>
      </AppShell>
      <AndroidAppOffer />
      <InviteWhileSignedIn />
      <SharedIn />
      <Toasts />
    </>
  );
}
