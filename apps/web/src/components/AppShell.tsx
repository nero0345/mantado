import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { CalendarDays, CircleHelp, CloudOff, Folder, ListTodo, RefreshCw, Search, Settings, Sun, TriangleAlert, Users } from 'lucide-react';
import { countInbox, t } from '@family-tasks/shared';
import { useMemo } from 'react';
import { useSession, useSyncStatus, useActiveTasks, useActiveTopics } from '../lib/hooks.ts';
import { sync } from '../lib/sync.ts';
import { useSelectedTaskId } from '../lib/ui-state.ts';
import { Logo } from './Logo.tsx';
import { TaskDetail } from './TaskDetail.tsx';
import { BulkBar } from './BulkBar.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { QuickView } from './QuickView.tsx';
import { SurpriseManta } from './Manta.tsx';
import { openPalette, Shortcuts } from './Shortcuts.tsx';
import { TopicMark } from './TopicIcon.tsx';

function NavLink({ href, icon, label, badge, className = '' }: { href: string; icon: ReactNode; label: string; badge?: number; className?: string }) {
  const [location] = useLocation();
  const active = href === '/' ? location === '/' : location.startsWith(href);
  return (
    <Link href={href} className={`nav-link${active ? ' is-active' : ''} ${className}`.trim()} aria-current={active ? 'page' : undefined}>
      {icon}
      <span className="nav-link__label">{label}</span>
      {badge ? <span className="nav-link__badge">{badge}</span> : null}
    </Link>
  );
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

const waiting = (n: number) => (n === 1 ? t('1 Änderung wartet') : t('{n} Änderungen warten', { n }));

export function SyncIndicator() {
  const status = useSyncStatus();
  const pending = status.pending;
  let tone = 'ok';
  let text = t('Synchronisiert');
  let icon: ReactNode = null;
  if (status.state === 'syncing') {
    tone = 'busy';
    text = t('Gleiche ab …');
    icon = <RefreshCw size={14} className="spin" />;
  } else if (status.state === 'offline') {
    tone = 'offline';
    text = pending ? `${t('Offline')} · ${waiting(pending)}` : t('Offline');
    icon = <CloudOff size={14} />;
  } else if (status.state === 'error') {
    tone = 'error';
    text = t('Fehler: {error}', { error: status.error ?? '' });
    icon = <TriangleAlert size={14} />;
  } else if (pending) {
    tone = 'busy';
    text = waiting(pending);
  }
  return (
    <button className={`sync sync--${tone}`} onClick={() => void sync.syncNow()} title={t('Jetzt abgleichen')}>
      {icon ?? <span className="sync__dot" />}
      <span>{text}</span>
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const tasks = useActiveTasks();
  const topics = useActiveTopics();
  const selected = useSelectedTaskId();
  const [location] = useLocation();
  const me = session?.user.id ?? '';
  const inboxCount = useMemo(
    () => countInbox(tasks, new Set(topics.map((t) => t.id)), me),
    [tasks, topics, me],
  );

  return (
    <div className={`shell${selected ? ' has-detail' : ''}`}>
      <nav className="sidebar" aria-label={t('Navigation')}>
        <div className="brand">
          <Logo size={34} />
          <span>Mantado</span>
        </div>
        {/* Only where there is a keyboard; on phones the bottom bar has no room (D-161). */}
        <button className="nav-link nav-link--wide-only palette-open" onClick={openPalette}>
          <Search size={20} />
          <span className="nav-link__label">{t('Suchen')}</span>
          <kbd className="kbd">{isMac ? '⌘K' : `${t('Strg')} K`}</kbd>
        </button>
        <NavLink href="/" icon={<Sun size={20} />} label={t('Start')} />
        <NavLink href="/tasks" icon={<ListTodo size={20} />} label={t('Aufgaben')} badge={inboxCount} />
        <NavLink href="/calendar" icon={<CalendarDays size={20} />} label={t('Kalender')} />
        <NavLink href="/topics" icon={<Folder size={20} />} label={t('Projekte')} />
        <div className="sidebar__topics">
          {topics.map((topic) => (
            <Link key={topic.id} href={`/topics/${topic.id}`} className="topic-link">
              <TopicMark topic={topic} />
              <span>{topic.name}</span>
              {topic.shared && <Users size={14} aria-label={t('geteilt')} />}
            </Link>
          ))}
        </div>
        <div className="sidebar__bottom">
          {/* On phones the bottom bar has no room; there the help is in the settings. */}
          <NavLink href="/help" icon={<CircleHelp size={20} />} label={t('Hilfe')} className="nav-link--wide-only" />
          <NavLink href="/settings" icon={<Settings size={20} />} label={t('Einstellungen')} />
          <SyncIndicator />
        </div>
      </nav>
      <main className="main">
        <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>
      </main>
      {selected && (
        <ErrorBoundary resetKey={selected}>
          <TaskDetail key={selected} id={selected} />
        </ErrorBoundary>
      )}
      <QuickView />
      <Shortcuts />
      <BulkBar />
      <SurpriseManta />
    </div>
  );
}
