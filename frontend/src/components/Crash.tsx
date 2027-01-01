import { Component, type ReactNode } from "react";
import Stage, { Tag } from "../design/Stage";
import { Logo } from "../design/ui";

/** Se una pagina si rompe, al posto dello schermo bianco. */
export default class Crash extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <Stage light="tramonto" ids={[2]}>
        <div className="r-bar"><Logo /></div>
        <Tag>
          <h1>Abbiamo inciampato</h1>
          <p className="sub">La pagina si è bloccata. I tuoi dati sono al sicuro.</p>
          <div className="r-form"><button className="r-btn wide" onClick={() => location.assign("/")}>Riparti</button></div>
        </Tag>
      </Stage>
    );
  }
}
