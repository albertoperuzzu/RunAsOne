/**
 * Dopo un rilascio il service worker serve ancora la versione vecchia alla prima apertura.
 * Appena quella nuova è pronta ricarichiamo: subito se l'app si è appena aperta,
 * altrimenti quando passa in secondo piano, per non interrompere chi la sta usando.
 */
export function followUpdates() {
  const sw = navigator.serviceWorker;
  if (!sw?.controller) return; // prima visita: la versione è già quella giusta
  let done = false;
  const reload = () => {
    if (done) return;
    done = true;
    location.reload();
  };
  sw.addEventListener("controllerchange", () => {
    const typing = document.activeElement?.matches("input, textarea, select");
    if (performance.now() < 8000 && !typing) return reload();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && !document.querySelector("dialog[open]")) reload();
    });
  });
}
