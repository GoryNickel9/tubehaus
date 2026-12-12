<p align="center"><img src="brand/baldeddu-tv.svg" alt="" width="90"></p>

# Baldeddu TV

Baldeddu TV è un fork indipendente di [TubeHaus](https://github.com/biolend83/tubehaus) per browser, Android e Android TV. La versione 1.0.0 deriva da TubeHaus 2.9.0. Il server conserva la versione dell’API per i client esistenti.

| Componente | Sorgenti e aggiornamenti |
| --- | --- |
| Web e server | [Ramo di produzione](https://github.com/GoryNickel9/baldeddu-tv/tree/codex/homelab) |
| Android e Android TV | [Ramo Android](https://github.com/GoryNickel9/baldeddu-tv/tree/android-app) |
| Versioni pubblicate | [GitHub Releases](https://github.com/GoryNickel9/baldeddu-tv/releases) |

## Web

La Home può escludere i video già visti nell’archivio esteso di Google Takeout. I consigli personali rispettano le preferenze dell’account. Negli Shorts puoi scegliere la traccia audio e usare il precaricamento adattivo fino a dieci video.

Dopo i test sul ramo `codex/homelab`, GitHub Actions compila e verifica le immagini ARM64 `ghcr.io/gorynickel9/baldeddu-tv` e `ghcr.io/gorynickel9/baldeddu-tv-web`. I tag con lo stesso identificativo Git formano una coppia. Le modifiche di TubeHaus richiedono una verifica prima dell’integrazione.

## Android

L’app usa il pacchetto `cc.baldeddu.tv` e si può installare accanto a TubeHaus. Le due app conservano i dati locali separatamente. Per gli aggiornamenti usa il file `BaldedduTV.apk` delle versioni stabili `app-v*` di questo fork.

### Compilazione

Per eseguire i test usa JDK 21 e Android SDK 36.

```sh
./gradlew :android:testDebugUnitTest :android:assembleDebug
```

Per distribuire una nuova versione aggiorna `app.version`, incrementa `app.versionCode` in `gradle.properties` e allinea `VERSION` in `SettingsScreen.kt`. La chiave privata di firma resta fuori dal repository. La build di distribuzione richiede `TUBEHAUS_KEYSTORE`, `TUBEHAUS_KEY_ALIAS` e `TUBEHAUS_KEYSTORE_PASSWORD`. Verifica il certificato della build con `apksigner verify --print-certs` prima di pubblicare una release stabile `app-vX.Y.Z` con il file `BaldedduTV.apk`. Le build di debug non ricevono gli aggiornamenti firmati.

## Licenza e crediti

Progetto derivato da [TubeHaus](https://github.com/biolend83/tubehaus) di biolend83 e collaboratori. Le modifiche del 12 dicembre 2026 comprendono identità visiva, distribuzione, personalizzazione della Home, importazione estesa e funzioni web per gli Shorts. Il codice e le modifiche sono distribuiti con [licenza AGPL-3.0](LICENSE). Il ramo principale conserva la base per il confronto delle proposte di modifica. I collegamenti sopra portano al codice delle versioni personalizzate.

## Disclaimer

Baldeddu TV è indipendente da YouTube e Google. Non ospita video. Usa il software nel rispetto dei diritti sui contenuti e delle condizioni dei servizi a cui ti colleghi.
