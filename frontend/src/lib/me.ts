import { useLoad } from "./api";
import type { TeamSummary, UserInfo } from "./types";

export const useMe = () => useLoad<UserInfo>("/db/getUserInfo");
export const useTeams = () => useLoad<TeamSummary[]>("/db/getTeams");

/** Chi corre nelle testate: i compagni della squadra indicata, o della prima; altrimenti solo tu. */
export function useSquad(teamId?: number): number[] {
  const me = useMe().data?.id;
  const teams = useTeams().data;
  const team = teams?.find((t) => t.id === teamId) ?? teams?.[0];
  if (team) return [...team.members].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((m) => m.id);
  return teams && me ? [me] : [];
}

/** Colori di una squadra, sempre gli stessi per lo stesso id. */
const GRADS = ["#1673bd,#2f8287", "#e2525f,#5b2d5d", "#ff9a2e,#e23a17", "#7a5cff,#2c2f86", "#14997f,#0e3d42"];
export const teamGradient = (id: number) => `linear-gradient(150deg,${GRADS[(id - 1 + GRADS.length) % GRADS.length]})`;
