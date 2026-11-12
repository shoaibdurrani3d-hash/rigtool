// A panel section that fails to draw shows what went wrong and a Retry button, instead of going blank;
// it resets on its own when the selection or tab (resetKey) changes.
import { Component, type ReactNode } from "react";

export class PanelGuard extends Component<{ resetKey: string; children: ReactNode }, { err: Error | null; key: string }> {
  state = { err: null as Error | null, key: this.props.resetKey };
  static getDerivedStateFromError(err: Error) { return { err }; }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { err: Error | null; key: string }) { return p.resetKey !== s.key ? { err: null, key: p.resetKey } : null; }
  componentDidCatch(err: Error) { console.error("panel error:", err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="panel-error">
        <b>This section could not be shown.</b>
        <div className="hint">{String(this.state.err.message || this.state.err)}</div>
        <button onClick={() => this.setState({ err: null })}>Retry</button>
      </div>
    );
  }
}
