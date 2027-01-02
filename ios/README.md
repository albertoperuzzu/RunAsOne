# App iPhone

Legge le corse da Salute (quindi da Apple Watch) e le manda a RunAsOne. Da solo, anche ad app chiusa.

## Sul tuo iPhone

1. Apri `ios/RunAsOne.xcodeproj` con Xcode 26 o successivo.
2. Target RunAsOne, Signing & Capabilities: scegli il tuo Team. Se Xcode dice che `app.runasone.ios` è già preso, cambia il Bundle Identifier.
3. Collega l'iPhone, selezionalo in alto e premi Run.
4. Nell'app: accedi, Continua, "Attiva tutte", "Consenti".

Il server in produzione deve avere la versione di `app/apple_health.py` uscita insieme all'app.

## TestFlight

1. App Store Connect, App, "+": nuova app con lo stesso Bundle Identifier. Se il nome RunAsOne è occupato, scegline un altro: sul telefono resta RunAsOne.
2. Xcode: destinazione "Any iOS Device", Product, Archive, Distribute App, TestFlight Internal Only.
3. App Store Connect, TestFlight: aggiungi i tester interni. Per i tester esterni serve la revisione di Apple, con un account di prova.

Ogni invio nuovo vuole un numero di Build più alto.

## Prove

`PYTHON=python3.12 bash ios/ci/prova.sh` avvia un server locale, scrive una corsa finta nel simulatore, fa il giro completo e controlla cosa è arrivato. GitHub lo ripete a ogni modifica di `ios/`.
L'invio in background si prova solo su un iPhone vero: il simulatore non lo supporta.
