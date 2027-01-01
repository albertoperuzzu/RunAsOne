import { useEffect, useState } from "react";
import Stage from "../design/Stage";
import { lightNow } from "../lib/format";

/** Mentre si controlla la sessione. Stessa scena e stesso titolo dell'ingresso, così il passaggio non si nota. */
export default function Splash() {
  const [light] = useState(lightNow);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(id);
  }, []);
  return (
    <Stage light={light} foot={246} className="home still">
      <h1 className="brand"><span>Run</span><span>As</span><span>One</span></h1>
      <p className="motto" role="status">{slow ? "Ci scaldiamo un attimo" : <span className="sr-only">Caricamento</span>}</p>
    </Stage>
  );
}
