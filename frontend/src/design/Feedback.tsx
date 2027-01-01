import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Ask = { title: string; text?: string; action: string };
type Feedback = { say: (text: string) => void; ask: (q: Ask) => Promise<boolean> };
const Context = createContext<Feedback | undefined>(undefined);

/** Messaggi brevi e richieste di conferma: sostituiscono alert() e confirm(). */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [question, setQuestion] = useState<(Ask & { done: (yes: boolean) => void }) | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const note = useRef<HTMLParagraphElement>(null);

  const say = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  const ask = useCallback((q: Ask) => new Promise<boolean>((done) => setQuestion({ ...q, done })), []);

  useEffect(() => {
    if (!toast) return;
    note.current?.showPopover?.(); // sopra anche ai fogli modali
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (question) box.current?.showModal();
  }, [question]);

  const close = (yes: boolean) => {
    question?.done(yes);
    setQuestion(null);
  };

  return (
    <Context.Provider value={{ say, ask }}>
      {children}
      {question && (
        <dialog ref={box} className="r-ask" aria-labelledby="ask-title" onCancel={(e) => { e.preventDefault(); close(false); }}>
          <h2 id="ask-title">{question.title}</h2>
          {question.text && <p className="r-mut">{question.text}</p>}
          <div className="acts">
            <button className="r-btn danger" onClick={() => close(true)}>{question.action}</button>
            <button className="r-btn soft" autoFocus onClick={() => close(false)}>Annulla</button>
          </div>
        </dialog>
      )}
      <div role="status">{toast && <p ref={note} key={toast.id} popover="manual" className="r-toast">{toast.text}</p>}</div>
    </Context.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useFeedback va usato dentro FeedbackProvider");
  return ctx;
}
