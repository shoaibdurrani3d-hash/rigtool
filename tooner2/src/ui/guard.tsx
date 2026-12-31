// A fault in one panel stays in that panel. Without this, an error thrown while React draws takes the whole window down (an empty screen and
// the open work gone). <Guard name="..."> shows what happened in the panel's place, with Try again; the rest of the app goes on.
import { Component, type ReactNode } from "react";
import { useApp } from "./store";
import { saveCopy } from "./actions";

export class Guard extends Component<{ name: string; whole?: boolean; children: ReactNode }, { err: Error | null; at: string }> {
  state: { err: Error | null; at: string } = { err: null, at: "" };
  off: (() => void) | null = null;
  static getDerivedStateFromError(err: unknown) { const s = useApp.getState(); return { err: err instanceof Error ? err : new Error(String(err)), at: s.mode + "/" + s.tool }; }
  componentDidMount() { this.watch(); } componentDidUpdate() { this.watch(); }
  watch() {      // another tool or mode: the panel gets a new try by itself
    if (!this.state.err || this.off) return;
    this.off = useApp.subscribe((s) => { if (s.mode + "/" + s.tool !== this.state.at) this.again(); });
  }
  componentWillUnmount() { this.off?.(); }
  again = () => { this.off?.(); this.off = null; this.setState({ err: null }); };
  render() {
    const { err } = this.state, { name, whole, children } = this.props; if (!err) return children;
    const text = `${__T2_BUILD__} · ${name} · ${this.state.at}\n${err.stack ?? err.message}`;
    return <div className={"t2-guard" + (whole ? " whole" : "")} role="alert" data-guard={name}>
      <b>⚠ {name} had an error</b><p>{err.message}</p><p className="dim">Your work is still open{whole ? "" : "; the rest of the app goes on"}.</p>
      <div className="row"><button className="guard-again" onClick={this.again}>Try again</button><button className="guard-save" onClick={() => void saveCopy()}>Save the work</button><button className="guard-copy" title="Copy the error text, to send it with a report" onClick={() => void navigator.clipboard?.writeText(text)}>Copy the error</button></div>
    </div>;
  }
}
