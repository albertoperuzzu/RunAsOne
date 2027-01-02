# App iPhone

Per riprendere il lavoro: [HANDOFF.md](HANDOFF.md).

Tutto RunAsOne, nativo in SwiftUI: uscite, calendario, squadre, bacheca, percorsi, corse, notifiche e profilo. Stesso account e stessi dati del sito.
In più legge le corse da Salute (quindi da Apple Watch) e le manda a RunAsOne da sola, anche ad app chiusa.

Restano pagine del sito, aperte nell'app già con l'accesso fatto: Strava e Ultrahuman. Una funzione nuova del sito va aggiunta anche qui.

Dove guardare: `SyncEngine` le corse, `Club` squadre, calendario e notifiche, `Scaffold` lo scheletro delle schermate. `RunnerScene` e `Route3D` sono la versione Swift di `frontend/src/design/scene.ts` e `Route.tsx`: se cambiano i personaggi da una parte, vanno cambiati anche dall'altra.

## Sul tuo iPhone

1. Apri `ios/RunAsOne.xcodeproj` con Xcode 26 o successivo.
2. Target RunAsOne, Signing & Capabilities: scegli il tuo Team. Se Xcode dice che `app.runasone.ios` è già preso, cambia il Bundle Identifier.
3. Collega l'iPhone, selezionalo in alto e premi Run.
4. Nell'app: accedi, Continua, "Attiva tutte", "Consenti". Da iOS 27: "Seleziona tutti gli argomenti", "Continua" in fondo alla lista, "Tutti i dati registrati e futuri", "Consenti".

Il server in produzione deve avere la versione di `app/apple_health.py` uscita insieme all'app.

## TestFlight

1. App Store Connect, App, "+": nuova app con lo stesso Bundle Identifier. Se il nome RunAsOne è occupato, scegline un altro: sul telefono resta RunAsOne.
2. Xcode: destinazione "Any iOS Device", Product, Archive, Distribute App, TestFlight Internal Only.
3. App Store Connect, TestFlight: aggiungi i tester interni. Per i tester esterni serve la revisione di Apple, con un account di prova.

Ogni invio nuovo vuole un numero di Build più alto.

## Prove

`PYTHON=python3.12 bash ios/ci/prova.sh` avvia un server locale con una squadra finta, usa l'app sul simulatore come farebbe una persona (accesso, invito, gara, uscita, messaggio, corsa, percorso, profilo, registrazione) e controlla cosa è arrivato al server. Con `FOTO=1` scrive anche le schermate nel log. GitHub lo ripete a ogni modifica di `ios/`.
L'invio in background si prova solo su un iPhone vero: il simulatore non lo supporta.
