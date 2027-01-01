import { Link } from "react-router-dom";
import Stage, { Tag } from "../design/Stage";
import { Logo } from "../design/ui";

export default function NotFoundPage() {
  return (
    <Stage light="notte" ids={[3]}>
      <div className="r-bar"><Logo /></div>
      <Tag>
        <h1>Fuori percorso</h1>
        <p className="sub">Questa pagina non c'è o è stata spostata.</p>
        <div className="r-form"><Link className="r-btn wide" to="/" replace>Torna in strada</Link></div>
      </Tag>
    </Stage>
  );
}
