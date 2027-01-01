import { lazy, type ComponentType } from "react";

const KEY = "ricaricata-per-aggiornamento";

/**
 * Come `lazy`, ma regge i rilasci. Con l'app rimasta aperta (o installata) i file della
 * versione precedente non esistono più: si ricarica una volta per prendere quella nuova.
 */
export const lazyPage = (load: () => Promise<{ default: ComponentType }>) =>
  lazy(async () => {
    try {
      const page = await load();
      sessionStorage.removeItem(KEY);
      return page;
    } catch (e) {
      if (!navigator.onLine || sessionStorage.getItem(KEY)) {
        sessionStorage.removeItem(KEY);
        throw e;
      }
      sessionStorage.setItem(KEY, "1");
      location.reload();
      return new Promise<never>(() => {}); // resta sul caricamento finché la pagina riparte
    }
  });
