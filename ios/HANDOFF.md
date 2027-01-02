# App iPhone: consegna al prossimo agente

Aggiornato il 2 gennaio 2027. Leggi prima questo, poi `ios/README.md` (installazione, TestFlight, prove).
La repo è pubblica: niente dati personali, firma, Team, chiavi o password qui dentro.

## Dove siamo

- Branch `claude/project-thread-5j9c37`, PR 12, in bozza, **non unita**. Il codice dell'app è fermo al commit `ad308c4`. Dopo c'è solo questa guida.
- La prova completa (`ios/ci/prova.sh`, iOS 27.0) è passata in locale su un Mac con `ad308c4`, e la build Release per iPhone riesce. Il giro su GitHub (Xcode 26) per `ad308c4` era ancora in corso: controllalo in Actions.
- `main` è andato avanti dopo l'apertura della PR (PR 13, scena diversa per ogni sport). L'unione non ha conflitti, ma va fatta nel branch prima di chiudere la PR.
- Unire in `main` pubblica il sito in produzione: serve il sì esplicito di chi ha chiesto il lavoro.

## Cosa vuole chi l'ha chiesta

- App nativa che fa tutto quello che fa il sito, con lo stesso account e gli stessi dati, non un semplice ponte per Salute.
- Fluida ed efficiente: la prima prova sul telefono scattava molto. Dopo le correzioni non c'è ancora una conferma dall'iPhone vero.
- Attenzione ai dettagli. In caricamento segnaposto con la forma dei widget, mai una rotellina di pagina.
- Analisi dettagliata anche sul telefono, in ordine logico: prima la risposta, poi le prove.
- Stile approvato: scena illustrata con la squadra che corre e la luce dell'ora, percorsi 3D, Sofia Sans Extra Condensed corsivo, accento `#ff4b2b`, inchiostro `#101014`, sfondo `#f2f2f7`. Bocciati lo stile originale e quello viola e fucsia.
- Testi in italiano, brevi e concreti, senza trattini lunghi. Risposte schiette.

## Mappa del codice (`ios/RunAsOne`)

| File | Cosa fa |
|---|---|
| `SyncEngine`, `Health`, `API` | Accesso, lettura da Salute, invio, copia locale |
| `Runs` | Modelli, `RunLog` (storico già contato), `Dates`, `Format` |
| `Club` | Squadre, calendario, inviti, notifiche, chiamate generiche, `Place` |
| `MainView` | Schede e navigazione (`Router`) |
| `Scaffold`, `Theme` | `ScenePage`, `Loaded`, `FormSheet`, foto, componenti di base |
| `Skeleton` | Segnaposto, una forma per pagina (`Skeleton.Kind`) |
| `Chapters` | Capitoli, menu che resta in alto, `Figures`, `Gauge` |
| `RunView`, `RunChapters` | Pagina di una corsa e i suoi capitoli |
| `TrendScreen`, `Analysis` | Analisi generale e i suoi conti (`TrendData`, `Fit`, `Stretch`, `HeartZone`) |
| `LinkChart` | Nuvola di punti "cosa influenza cosa", usata da entrambe |
| `RunnerScene`, `Route3D` | Versione Swift di `frontend/src/design/scene.ts` e `Route.tsx` |
| `SceneSport`, `Scenery`, `Rider` | Scena per sport: colori e movimento, paesaggio e cime, bici e ciclista |
| `SceneGallery` | Solo Debug: con `RUNASONE_SCENE=trail` apre la scena di uno sport senza accesso né server |

I conti dell'analisi ricalcano `frontend/src/analysis/` e `app/insights.py`: se cambiano lì, vanno cambiati anche qui.

## Regole che evitano di rompere la fluidità

- Lo schema Run gira in Release: in Debug l'app scatta e la misura non vale.
- Mai rileggere lo storico dentro un `body`: usare `RunLog`.
- Decodifica e conti fuori dal thread dello schermo (funzioni `static async`), poi si mostra il risultato.
- Grafici `.equatable()`, costruiti una volta. Ciò che cambia spesso sta in viste piccole (`Scrub`, `Picked`).
- I capitoli pesanti entrano uno alla volta con `Later`.
- Niente sfocature sopra la scena animata.

## Come lavorare

- I file Swift nuovi in `ios/RunAsOne/` entrano da soli nel progetto.
- Deve compilare sia con Xcode 26 (GitHub) sia con Xcode 27.
- La firma resta nel Mac: non caricare le modifiche a Team e firma in `project.pbxproj`.
- Dopo le modifiche: `PYTHON=python3.12 bash ios/ci/prova.sh`. Le schermate finiscono in `/tmp/runasone-prova/schermate`. Guardale: la prova controlla che i pulsanti funzionino, non che la pagina sia bella.
- Niente account di prova sul server di produzione.
- GitGuardian segnala la password finta delle prove, valida solo su localhost: è un falso positivo.

## Cosa manca, in ordine

1. Conferma dall'iPhone vero: scatta ancora, e dove? Sul simulatore con 500 corse, aprendone una, lo scatto più lungo è sceso da 43 a 30 ms, ma restano 8 blocchi oltre i 16 ms.
2. Guardare con dati veri il capitolo Salite (le corse finte sono quasi piatte) e il segnaposto della pagina Analisi, mai visti.
3. Scene per sport della PR 13: portate nel branch `feature/ios-scene-per-sport`, con `main` già unito. Da misurare la fluidità su un iPhone vero. La MTB si distingue dalla bici da strada solo quando il server manda `activity_type` in `/analysis/activities` (stesso branch).
4. Provare su iPhone e Apple Watch veri l'invio di una corsa nuova ad app chiusa.
5. Togliere la bozza alla PR 12 e chiedere se unirla.
6. Prima dell'App Store: eliminazione dell'account dall'app, che il server non prevede ancora.
7. Notifiche push vere: oggi gli avvisi sono locali, serve lavoro sul server (APNs).

Strava e Ultrahuman restano pagine del sito aperte dentro l'app. Garmin non è mai stato provato con un account vero.

## Messaggio per far partire il prossimo agente

> Lavora sulla repo `albertoperuzzu/RunAsOne`, branch `claude/project-thread-5j9c37`. Leggi `ios/HANDOFF.md` e `ios/README.md`, poi riparti dal primo punto aperto di "Cosa manca". Non unire in `main` senza il mio sì.
