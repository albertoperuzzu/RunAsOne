import { NavLink } from "react-router-dom";

const ICONS = {
  Home: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  Calendario: "M5 6h14v14H5zM5 11h14M9 3v4M15 3v4",
  Squadre: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.4-4 3-6 6.5-6s6.1 2 6.5 6M16 4.5a3.500 3.500 0 0 1 0 6.500M18.500 14.500c2 .9 2.900 2.900 3 5.500",
  Percorsi: "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  Corse: "M3 13h4l3-8 4 14 3-6h4",
};
const TABS: [keyof typeof ICONS, string][] = [["Home", "/home"], ["Calendario", "/calendar"], ["Squadre", "/teams"], ["Percorsi", "/paths"], ["Corse", "/activities"]];

export default function Navbar() {
  return (
    <nav className="r-tabs" aria-label="Sezioni">
      {TABS.map(([name, to]) => (
        <NavLink key={to} to={to} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
          {name}
        </NavLink>
      ))}
    </nav>
  );
}
