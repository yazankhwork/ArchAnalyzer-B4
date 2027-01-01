import { Component, type ReactNode } from 'react';
import { ErrorState } from '../shared/components/index.ts';

/** A mistake in one screen must not empty the whole page. Give it a `key` that changes with the page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown; failed: boolean }> {
  override state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorState title="This page cannot be shown" error={this.state.error} onRetry={() => this.setState({ error: null, failed: false })} />;
  }
}
