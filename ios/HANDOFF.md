# App iPhone: consegna al prossimo agente

Aggiornato il 2 gennaio 2027. Leggi prima questo, poi `ios/README.md` (installazione, TestFlight, prove).
La repo è pubblica: niente dati personali, firma, Team, chiavi o password qui dentro.

## Ripresa immediata, 2 gennaio 2027 (aggiornato dopo correzione salti, merge scene per sport, tab bar nativa e prova completa)

- Repo `albertoperuzzu/RunAsOne`, branch `claude/project-thread-5j9c37`, PR [12](https://github.com/albertoperuzzu/RunAsOne/pull/12) ancora in bozza. **Non unire in main senza il sì esplicito**. Pubblicheresti il sito in produzione. Nel branch è confluito `origin/feature/ios-scene-per-sport` (che include già `main`); nessuna unione verso `main`.
- **Riparti da questa cartella locale** (`/Users/vlad/Documents/ChatGPT/RunAsOne`). La base remota era `499ff3e` (app `ad308c4`). Le modifiche di sessione sono state committate e inviate sul branch `claude/project-thread-5j9c37` (PR 12), senza toccare `main`. Prima di checkout o pull controlla `git status -sb`, `git log -3 --oneline` e `git diff`.
- **Salto ai capitoli risolto** in `ios/RunAsOne/Chapters.swift`:
  - `.id(chapter.id)` resta sulla riga esterna di `ChapterList` (così `LazyVStack` raggiunge anche i capitoli non montati). Dentro `ChapterBox` c'è `ChapterAnchor(id: chapter.id)` con `.alignmentGuide(.top) { _ in 192 }`; il titolo ha l'identificatore di accessibilità `chapter-<id>`.
  - `Reading` tiene `current`, `pending` e `mounted`: al tap, se il capitolo è già montato si va all'ancora; se non lo è si va all'ID della riga e il salto all'ancora si completa appena `ChapterBox` compare (`onAppear`, trigger osservato in `Chaptered`). Nessun delay fisso.
  - Schermate rigenerate in `/tmp/rao-bench.FQcyqO/screens` con un solo simulatore acceso (iPhone 18 Pro, iOS 27.0, Xcode 27.1). `salite.png` e `record.png` hanno i titoli interi sotto `ChapterBar`; il log `RAO pos` finale è 181/182 (prima 0).
- **UITest e prova completa**:
  - `allowHealth()` su iOS 27: dopo il login il tocco su "Continua" poteva perdersi mentre il sistema chiudeva l'avviso della password (`Computed hit point {-1, -1}`) e la sheet di Salute non si apriva. Ora `allowHealth()` riprova il "Continua" dell'app finché la sheet non compare, poi seleziona tutti gli argomenti/"Attiva tutte", "Continua", "Tutti i dati registrati e futuri" e "Consenti". Verificato su simulatore pulito iOS 27.0.
  - `jump()` controlla il titolo tramite `chapter-<id>`: la sola label "Cuore" intercettava anche la colonna del grafico.
  - Esito `OUT=/tmp/rao-ui.SCFCic PHONE=<UDID simulatore> PYTHON=python3.12 bash ios/ci/prova.sh`: **PASS** (`FlowTests.testEverything` 331,9 s, `controlla.py` OK, uscita 0), simulatore azzerato, un solo simulatore acceso, porta 8000 libera.
  - Dopo il merge e la tab bar nativa: `SceneTests` **PASS** (61,97 s, cinque sport + `cambia`); `prova.sh` completa **PASS** (`FlowTests.testEverything` 334,4 s, `controlla.py` OK, uscita 0) su simulatore azzerato iOS 27.0, un solo simulatore e porta 8000 libera (`OUT=/tmp/rao-ui.VudgXv`).
- **Allineamento con Alberto e barra nativa**:
  - Integrato `origin/feature/ios-scene-per-sport` (`e2954d9`) con il suo merge di `origin/main`: nel branch ora ci sono le scene per sport in iOS (corsa, trail, bici, MTB, escursionismo), paesaggio e personaggi, il menu Tipo nelle uscite e `activity_type` in `/analysis/activities` lato server. Unico conflitto risolto in `TrendScreen.swift`: resta `engine.log?.sports` e la chiamata a `ScenePage` passa `sport: engine.log?.runs.first?.scene ?? .run`.
  - La barra in basso in `MainView.swift` è la `TabView` nativa con `.tabBarMinimizeBehavior(.onScrollDown)` su iOS 26 e successivi (fallback per iOS 17-25). Nessuna animazione custom: scorrendo in basso si riduce al pulsante della scheda attiva e si riapre toccandolo o scorrendo in alto. `FlowTests` ha l'helper `tab(_:)` che riapre la barra ridotta prima di cambiare scheda.
- **Confronto Release su iPhone 17 Pro, iOS 27.3**, Xcode 27.1, con `app.runasone.ios.misura` (500 corse sintetiche; poi rimossa; `app.runasone.ios` mai toccata). Due giri con lo stesso banco in `.git/ripresa-ios/dopo-fix.log` e `dopo-fix2.log`. Valori: intervallo massimo tra callback `CADisplayLink` a 60 Hz (ms); tra parentesi i blocchi main thread >16 ms (campo busy). Due giri per log (Corsa1/Corsa2, Analisi1/Analisi2):
  | Passo | prima.log | dopo.log | dopo-fix.log | dopo-fix2.log |
  |---|---|---|---|---|
  | Home | 16,7 (0) | 16,7 (0) | 16,7 (0) | 16,7 (0) |
  | Corse | 58,0 (2) | 55,4 (2) | 58,1 (2) | 52,7 (1) |
  | Apertura Corsa | 53,9 / 47,6 (7 / 9) | 45,4 / 44,0 (3 / 3) | 67,6 / 57,6 (3 / 3) | 46,3 / 37,7 (3 / 3) |
  | Scorrimento Corsa | 16,7 / 16,7 (1 / 1) | 16,7 / 16,7 (0 / 0) | 25,0 / 16,7 (2 / 0) | 25,0 / 16,7 (2 / 0) |
  | Ritorno da Corsa | 59,2 / 58,0 (3 / 3) | 56,4 / 44,9 (3 / 3) | 59,1 / 62,6 (3 / 3) | 60,6 / 53,8 (3 / 3) |
  | Apertura Analisi | 69,1 / 65,4 (3 / 2) | 48,1 / 45,2 (2 / 2) | 50,5 / 56,2 (3 / 4) | 47,1 / 46,7 (3 / 3) |
  | Scorrimento Analisi | 16,7 / 16,7 (1 / 1) | 16,7 / 16,7 (1 / 0) | 16,7 / 16,7 (0 / 0) | 16,7 / 16,7 (0 / 0) |
  | Ritorno da Analisi | 56,7 / 53,5 (3 / 3) | 50,0 / 53,7 (3 / 3) | 46,6 / 47,3 (3 / 3) | 53,0 / 44,7 (3 / 3) |
  | Salto Corsa->Salite | non strumentato | 42,6 (2) | 44,4 (2) | 43,6 (2) |
  | Salto Analisi->Record | non strumentato | 41,7 (1) | 42,4 (1) | 44,4 (1) |
  - I salti lunghi restano in linea con `dopo.log`: l'ancora con `pending` non aggiunge costo misurabile. Le altre voci variano tra giri (per esempio Apertura Corsa: 67,6 nel primo giro nuovo e 46,3 nel secondo): non leggere una singola voce come regressione.
- **Build Release senza firma**: `xcodebuild build -scheme RunAsOne -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""` riuscita (`BUILD SUCCEEDED`, Xcode 27.1).
- **CI GitHub con Xcode 26**: da controllare su Actions dopo il push; in questa sessione non è stata eseguita. PR 12 resta in bozza.
- **Modifiche di questa sessione** (sul branch): `Chapters.swift` (fix + identificatore titolo), `RunView.swift`, `RunChapters.swift`, `TrendScreen.swift` (ChapterList/LazyVStack al posto di Later + sport nella scena), `Runs.swift` (sport in RunLog e `activityType` dal merge), `LinkChart.swift` (formatta solo il punto scelto), `MainView.swift` (tab bar nativa minimizzabile), `UITests/FlowTests.swift` (allowHealth, jump con identificatore, helper `tab`). Il merge di `feature/ios-scene-per-sport` aggiunge `RunnerScene.swift` aggiornato, `SceneSport.swift`, `Scenery.swift`, `Rider.swift`, `Pen.swift`, `SceneGallery.swift`, `SceneTests.swift`, il menu Tipo in `EventViews.swift`, `HomeView.swift`, `Scaffold.swift`, `TeamViews.swift`, `RunAsOneApp.swift`, `app/analysis.py`, `tests/test_analysis.py`, `.github/workflows/ios.yml` (job `scene`) e `ios/ci/prova.sh` (`-skip-testing:UITests/SceneTests`). Il progetto, la firma e il Team non sono stati modificati.
- **Copia di sicurezza locale**: `.git/ripresa-ios/modifiche.patch` (diff rispetto a `499ff3e`), `prima.log`, `dopo.log`, `dopo-fix.log`, `dopo-fix2.log` e `strumenti/`. Non pubblicare questi file nella repo. Se `/tmp` non esiste più, dalla radice della repo esegui `bash .git/ripresa-ios/strumenti/ricrea.sh`.

### Prossimi passi

1. Verificare GitHub Actions con Xcode 26 sul branch `claude/project-thread-5j9c37` (PR 12), compresi i job `prova` e `scene`. Il branch è aggiornato; non unire in main.
2. Verifica manuale su iPhone con dati veri: salto Salite e Record, scene per sport e fluidità, barra in basso ridotta scorrendo; confermare anche il capitolo Salite.
3. Distribuire sul server di produzione il campo `activity_type` in `/analysis/activities` (codice già nel branch) per distinguere la MTB dalla bici da strada.
4. Provare su iPhone e Apple Watch veri l'invio di una corsa nuova ad app chiusa.
5. Togliere la bozza alla PR 12 e chiedere il sì per unirla. Unire in main pubblica il sito in produzione.
6. Prima dell'App Store: eliminazione dell'account dall'app, che il server non prevede ancora.
7. Notifiche push vere: oggi gli avvisi sono locali, serve lavoro sul server (APNs).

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
- Nella modifica in prova i capitoli pesanti entrano con `ChapterList` solo vicino allo schermo.
- Niente sfocature sopra la scena animata.

## Come lavorare

- I file Swift nuovi in `ios/RunAsOne/` entrano da soli nel progetto.
- Deve compilare sia con Xcode 26 (GitHub) sia con Xcode 27.
- La firma resta nel Mac: non caricare le modifiche a Team e firma in `project.pbxproj`.
- Dopo le modifiche: `PYTHON=python3.12 bash ios/ci/prova.sh`. Le schermate finiscono in `/tmp/runasone-prova/schermate`. Guardale: la prova controlla che i pulsanti funzionino, non che la pagina sia bella.
- Niente account di prova sul server di produzione.
- GitGuardian segnala la password finta delle prove, valida solo su localhost: è un falso positivo.

## Cosa manca, in ordine

1. **Quasi fatto**. Bug dei salti risolto, prova locale completa e build Release senza firma passano; commit e push sul branch fatti. Mancano CI GitHub con Xcode 26 e verifica manuale sull'iPhone con dati veri.
2. Guardare con dati veri il capitolo Salite (le corse finte sono quasi piatte) e il segnaposto della pagina Analisi, mai visti.
3. Scene per sport della PR 13: integrate nel branch con il merge di `feature/ios-scene-per-sport` (che includeva `main`). `SceneTests` e prova completa passano; da misurare la fluidità delle nuove scene su un iPhone vero. La MTB si distingue dalla bici da strada quando il server manda `activity_type` in `/analysis/activities` (codice nel branch, da distribuire in produzione).
4. Provare su iPhone e Apple Watch veri l'invio di una corsa nuova ad app chiusa.
5. Togliere la bozza alla PR 12 e chiedere se unirla.
6. Prima dell'App Store: eliminazione dell'account dall'app, che il server non prevede ancora.
7. Notifiche push vere: oggi gli avvisi sono locali, serve lavoro sul server (APNs).

Strava e Ultrahuman restano pagine del sito aperte dentro l'app. Garmin non è mai stato provato con un account vero.

## Messaggio per far partire il prossimo agente

> Lavora sulla repo `albertoperuzzu/RunAsOne`, branch `claude/project-thread-5j9c37`. Leggi `ios/HANDOFF.md` e `ios/README.md`, poi riparti dalla sezione "Ripresa immediata" e completa il primo punto aperto. Conserva le modifiche locali. Non unire in `main` senza il mio sì.
