// Catches render errors of one part of the app (D-130): a single broken synced record must not
// blank the whole window. The part shows a short note instead; changing `resetKey` retries.
import { Component, type ReactNode } from 'react';
import { t } from '@family-tasks/shared';

interface Props {
  children: ReactNode;
  /** A new value (other page, other task) renders the children again. */
  resetKey?: unknown;
}

interface State {
  failed: boolean;
  key: unknown;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  override componentDidCatch(error: unknown): void {
    console.error('render failed', error);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <p className="empty">{t('Das lässt sich gerade nicht anzeigen.')}</p>
      </div>
    );
  }
}
