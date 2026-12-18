# SBX Launcher

Mit dem SBX Launcher verwaltest und öffnest du deine bestehenden Docker Sandboxes unter Windows, macOS und Linux.
Du kannst sie nach Projekten gruppieren, als Favoriten markieren und mit lokalen Notizen versehen.

## Starten

Du brauchst eine funktionierende `sbx`-Installation ab **0.35.0**. Mit `sbx ls --json` kannst du prüfen,
ob sie deine Sandboxes auflistet. Die [Docker-Dokumentation](https://docs.docker.com/ai/sandboxes/install) nennt
die Systemvoraussetzungen.

Die [Kompatibilitätsprüfung](docs/sbx-compatibility.md) dokumentiert die benötigten Befehle und die Mindestversion.

| Plattform | Starten |
| --- | --- |
| Windows x64 | `sbx-launcher.exe` direkt starten oder den NSIS-Installer verwenden. |
| macOS | Die DMG öffnen oder die App aus dem TAR.GZ entpacken und nach **Programme** ziehen. |
| Linux | Das DEB installieren oder das AppImage mit `chmod +x DATEI.AppImage` ausführbar machen und starten. |

Windows benötigt WebView2 und `sbx.exe` im Benutzer-PATH. Die macOS-App ist universal. Die Unterstützung durch `sbx`
richtet sich nach den Voraussetzungen von Docker. AppImages können auf Linux FUSE 2 benötigen.

Unter **macOS** muss der SBX-Dienst bereits laufen. Mit `sbx daemon status --json` kannst du den Status prüfen.
Bei `stopped` starte den Dienst außerhalb des Launchers, zum Beispiel mit `sbx ls` im Terminal.
Klicke anschließend im Launcher auf **Erneut prüfen**. Der Launcher beendet den Dienst beim Schließen nicht.

Der Launcher prüft die CLI-Version vor dem ersten SBX-Zugriff. Eine ältere oder nicht ermittelbare Version zeigt
einen Hinweis mit „Erneut prüfen“. Aktualisiere SBX bei einer zu alten Version und wiederhole die Prüfung.
Gruppen, Sandboxes und Detailinformationen werden bis zur erfolgreichen Prüfung ausgeblendet.

Für die Builds sind keine Entwicklerzertifikate oder Apple-Notarisierung eingerichtet. Windows und macOS können
beim Öffnen eine Sicherheitsmeldung anzeigen.

Wenn du den Launcher erneut startest, kommt das bereits geöffnete Fenster in den Vordergrund. Ein minimiertes
Fenster wird dabei wiederhergestellt. Während der Launcher noch lädt oder der Startdialog geöffnet ist, bleibt
das Hauptfenster verborgen. Unter Linux erkennt der Launcher weitere Starts über den D-Bus der Desktop-Sitzung.

Beim Schließen merkt sich der Launcher Fenstergröße, Position und Maximierungszustand und stellt sie beim nächsten
Start wieder her. Wenn du das Fenster maximiert schließt, startet es wieder maximiert.
Das Fenster wird erst sichtbar, wenn seine Größe wiederhergestellt und die ersten Daten geladen sind oder eine
Fehlermeldung angezeigt werden kann.
Für den Start stehen zunächst fünf Sekunden zur Verfügung. Jede bei der ersten Bestandsaufnahme gestartete
SBX-Abfrage verlängert die Frist um ihr Zeitlimit. Mit Versionsprüfung und Listenabfrage sind das insgesamt
15 Sekunden. Unter macOS kommen für die Dienstprüfung bis zu fünf Sekunden hinzu.
Bleibt die Anzeige bis dahin aus, erscheint ein nativer Systemdialog mit `STARTUP_TIMEOUT`.
Kann das fertige Hauptfenster nicht angezeigt werden, erscheint der Dialog sofort mit `WINDOW_SHOW_FAILED`.
Er enthält technische Details sowie die Optionen „Neu starten“ und „Beenden“. Ein Neustart öffnet eine neue
App-Instanz und lädt alle Daten erneut. Auch das Schließen des Dialogs beendet die App.

Beim ersten Start übernimmt der Launcher die helle oder dunkle Darstellung des Betriebssystems. Über den
Sonne/Mond-Schalter in der Kopfleiste wechselst du jederzeit zwischen beiden Ansichten. Der aktuelle Modus wird
lokal gespeichert und beim nächsten Start wiederhergestellt, unabhängig von der dann geltenden OS-Einstellung.

Ziehe die Trennlinien neben der Seitenleiste und der Detailansicht, um deren Breiten anzupassen. Die Oberfläche
speichert die gewählten Breiten lokal und stellt sie beim nächsten Start wieder her. Bei weniger Platz werden sie
an die Fenstergröße angepasst. Reicht der Platz für drei Spalten nicht aus, rutscht die Detailansicht unter die Liste:
Links bleibt die Seitenleiste, rechts stehen Liste und Details untereinander. Die horizontale Trennlinie passt dann
die Höhe der Detailansicht an; auch diese wird gespeichert. Bei mehr Platz kehren die drei Spalten mit den gewählten
Breiten zurück. Der Listenbereich bleibt mindestens so breit, dass seine sichtbaren Inhalte vollständig ohne
Zeilenumbruch erscheinen. Falls nötig, kannst du horizontal scrollen. Die fokussierten Trennlinien lassen sich auch
mit den Pfeiltasten verschieben; ein Doppelklick setzt die jeweilige Größe auf ihren Standardwert zurück.

## Systeminformationen und Drittanbieterlizenzen

Klicke unten rechts auf die Versionsnummer, um Systeminformationen für einen Fehlerbericht zu öffnen.
„Kopieren“ übernimmt die Diagnosewerte einschließlich eines aktuellen Fehlercodes. Lokale Pfade kannst du
separat einblenden. Sie bleiben beim Kopieren außen vor. Das Öffnen löst keine weitere SBX-Abfrage aus.

Darunter findest du die Drittanbieterlizenzen in alphabetischer Reihenfolge. Suche nach Paketname, Version
oder Lizenz und klappe einen Eintrag auf, um die Quelladresse und die mitgelieferten Lizenztexte zu sehen.
Bei einer Lizenzwahl zeigt der Launcher die für diesen Build gewählte Lizenz an. Für manche kompilierten
Pakete genügt die Angabe von Paket, Version, Lizenz und Quelle.

## Sandboxes öffnen und finden

Ein Doppelklick auf eine Sandbox oder ein Klick auf **Öffnen** startet `sbx run --name NAME`. Über **Linux-Shell**
öffnest du mit `sbx exec -it NAME bash` eine Shell in der Sandbox. Beide Befehle kannst du auch aus der Detailansicht
kopieren. Die Bestandsprüfung und der anschließende Start verwenden dieselbe SBX-Datei mit vollständigem Pfad.
Nach erfolgreicher Versionsprüfung wird dieser Pfad für alle Abfragen und Starts bis zum Beenden der App verwendet.
Bei SBX-Fehlern steht der ermittelte Pfad als eigene Zeile über den technischen Details in der Fehlerbox.
Unter Windows verwendet der Launcher Windows Terminal oder eine eigene Konsole. Unter macOS öffnet er
Terminal.app. Beim ersten Start kann macOS um die Erlaubnis bitten, Terminal zu steuern. Unter Linux wird ein Terminal
wie GNOME Terminal, GNOME Console, Konsole, Xfce Terminal oder xterm benötigt.

Der Status wird alle 30 Sekunden aktualisiert. Über **Aktualisieren** kannst du die Liste jederzeit neu laden.
SBX-Abfragen haben ein Zeitlimit von fünf Sekunden. Bei einem Fehler erscheint eine Meldung; die automatische
Aktualisierung pausiert. Prüfe die Ursache und starte die Abfrage über **Erneut prüfen** oder **Aktualisieren** erneut.
Schlägt die erste Abfrage fehl, blendet der Launcher Gruppen, Sandboxes und Details bis zur erfolgreichen Prüfung aus.
Bei einem späteren Fehler bleiben die zuletzt geladenen Daten und ungespeicherte Eingaben sichtbar. Die Bearbeitung
und das Öffnen von Sandboxes sind gesperrt, bis die Abfrage erfolgreich ist und die Einstellungen wieder lesbar sind.
Nach einer erfolgreichen Abfrage läuft die automatische Aktualisierung weiter.

Die Suche berücksichtigt unter anderem Anzeigenamen, Gruppenpfade und Notizen. Anzeigenamen, Favoriten und Notizen
bearbeitest du in der Detailansicht unter **Organisation**. Mit **Speichern** übernimmst du die Änderungen.

## Gruppen und Untergruppen

1. Klicke in der Seitenleiste neben **Gruppen** auf das Plus. Wenn du eine Gruppe ausgewählt hast, erscheint das
   Namensfeld direkt darunter. Ohne ausgewählte Gruppe erscheint es ganz oben in der Gruppenliste.
2. Gib einen Namen ein und speichere die Gruppe. Mit **Esc** kannst du die Eingabe abbrechen.
3. Ziehe eine Sandbox aus der Liste auf eine Gruppe oder Untergruppe in der Seitenleiste. Über **Ohne Gruppe**
   entfernst du ihre Zuordnung. Der Launcher speichert die Änderung direkt.

Wenn du eine Gruppe auswählst, siehst du auch die Sandboxes ihrer Untergruppen. In der Übersicht kannst du eine Gruppe
samt ihren Untergruppen einklappen.

Gruppennamen müssen innerhalb derselben übergeordneten Gruppe eindeutig sein. Du kannst beispielsweise
**Web › Backend** und **Desktop › Backend** anlegen. Auswahlfelder zeigen jeweils den vollständigen Gruppenpfad.

Klicke neben dem Plus auf **Gruppen bearbeiten**, um die Papierkörbe einzublenden. Der erste Klick auf einen Papierkorb
färbt ihn rot. Wenn du einen anderen Papierkorb anklickst, erlischt die vorherige Markierung. Der zweite Klick auf
denselben Papierkorb löscht die Gruppe samt Untergruppen. Die zugehörigen Sandboxes wechseln in die übergeordnete
Gruppe. Löschst du eine Hauptgruppe, findest du ihre Sandboxes unter **Ohne Gruppe**.

## Lokale Daten

Der Launcher speichert deine Gruppenzuordnungen, Anzeigenamen, Favoriten und Notizen zusammen mit dem Farbschema
und den Spaltengrößen in `settings.json`. Du findest die Datei je nach Betriebssystem hier:

| Plattform | Verzeichnis |
| --- | --- |
| Windows | `%LOCALAPPDATA%\SBX-Launcher` |
| macOS | `~/Library/Application Support/SBX-Launcher` |
| Linux | `$XDG_DATA_HOME/SBX-Launcher` oder standardmäßig `~/.local/share/SBX-Launcher` |

Fenstergröße, Position und Maximierungszustand merkt sich der Launcher separat im Anwendungsdatenverzeichnis
des Betriebssystems.

Der Launcher zeigt deine vorhandenen Sandboxes an und öffnet sie über `sbx`. Auch die Isolation, Netzwerkregeln
und Sicherheitsrichtlinien verwaltet `sbx`. Die Oberfläche ist in der fertigen Anwendung enthalten und wird lokal
geladen. Bevor der Launcher eine Sandbox startet oder eine Shell öffnet, prüft er den Sandbox-Namen.

## Entwicklung unter Windows

Für die Entwicklung brauchst du Node.js ab 22.12, Rust stable, die Microsoft C++ Build Tools mit dem Workload
**Desktopentwicklung mit C++** und WebView2. [Tauri-Voraussetzungen](https://v2.tauri.app/start/prerequisites/)

```powershell
npm ci
npm test
npm run build
cargo test --locked --workspace
npm run tauri dev
```

Mit `npm run test:ui:install` installierst du einmalig Chromium für die UI-Prüfung.
`npm run test:ui` führt die Playwright-Tests in Light und Dark Mode aus; `npm run test:all` kombiniert
sie mit den Modelltests. Der HTML-Bericht lässt sich über `npm run test:ui:report` öffnen. Die gemeinsamen
Beispieldaten und API-Antworten stehen in `src/frontend/tests/ui/fixtures.json`. Einrichtung, Prüfungen und
CI-Berichte sind in der [UI-Test-Dokumentation](docs/ui-tests.md) beschrieben.

Interne Vorgaben für Rust und Frontend stehen gemeinsam in `src/app-config.json`:

| Einstellung | Bedeutung |
| --- | --- |
| `startup.showTimeoutBufferMs` | Grundzeit für den Fensterstart in Millisekunden. Die Zeitlimits der beim ersten Laden gestarteten SBX-Abfragen kommen hinzu. |
| `sbx.minimumVersion` | Benötigte SBX-Version. |
| `sbx.queryTimeoutMs` | Zeitlimit für Versions-, Dienststatus- und Listenabfragen in Millisekunden. |
| `sbx.createTimeoutMs` | Zeitlimit für das Anlegen einer Sandbox einschließlich Image-Download in Millisekunden. |
| `sbx.refreshIntervalMs` | Intervall der automatischen Listenaktualisierung in Millisekunden. |
| `inputLimits` | Maximale Eingabelängen für Gruppenname, Anzeigename und Notizen in UTF-16-Codeeinheiten. |
| `layout.defaultSizes` | Standardbreiten von Seitenleiste und Details sowie Höhe der Detailansicht in Pixeln. |
| `layout.minimumSizes` | Mindestgrößen der veränderbaren Bereiche in Pixeln. |
| `layout.maximumSize` | Obergrenze für gespeicherte Bereichsgrößen in Pixeln. |
| `layout.minimumListHeight` | Mindesthöhe der Liste bei darunter angeordneten Details in Pixeln. |

Rust und Frontend lesen die benötigten Werte aus dieser Datei. Die Konfiguration wird beim Build eingebunden;
Änderungen werden mit einem neuen Build wirksam.

Mit `npm run tauri build -- --bundles nsis -- --locked` erstellst du die Windows-Anwendung und den Installer. Die EXE
liegt unter `target/release/sbx-launcher.exe`, der Installer unter `target/release/bundle/nsis/`.

Beim Rust-Build ermittelt `src/tooling/licenses.mjs` die npm-Laufzeitpakete und die Rust-Abhängigkeiten für
die Zielplattform. Führe deshalb auch vor dem ersten `cargo test` ein `npm ci` aus. Fehlende Lizenztexte aus
den jeweiligen Quellprojekten liegen unter `src/tooling/licenses/`. Die App enthält den erzeugten Katalog.

Die CI verwendet `npm ci` und Cargo mit `--locked`, damit die Builds die in den Lockdateien festgelegten
Abhängigkeiten verwenden. GitHub Actions speichert npm-Downloads und bereits kompilierte Rust-Abhängigkeiten
zwischen kompatiblen Läufen. Manuelle und getaggte Build-Läufe verwenden denselben Cache-Schlüssel für
Windows-Builds. Ein Tag-Lauf kann den Cache eines manuellen Builds auf dem Standardbranch wiederverwenden.
Jeder Windows-Build erzeugt seine eigenen EXEs.

## GitHub-Releases

### Release vorbereiten

Starte mit einem sauberen Git-Arbeitsbaum, installierten Abhängigkeiten und Chromium für Playwright.
Gib die Art der Erhöhung oder die gewünschte höhere Version an.

```bash
bash scripts/prepare-release.sh patch
bash scripts/prepare-release.sh minor
bash scripts/prepare-release.sh major
bash scripts/prepare-release.sh 0.5.0
```

Das Skript prüft die Versionsangaben und lehnt bereits lokal vorhandene Tags ab. Nach erfolgreichen
Tests (`npm run test:all` und `cargo test --locked --workspace`) aktualisiert es die fünf Versionsdateien
für npm, Cargo und Tauri und stellt sie im Git-Index bereit. Die letzte Ausgabezeile enthält die
Commit-Nachricht `[RELEASE] Release SBX Launcher vX.Y.Z`.

Prüfe die Änderungen mit `git diff --cached`. Commit, Tag und Push bleiben manuelle Schritte.

Mit `bash scripts/tests/prepare-release.test.sh` kannst du die Release-Vorbereitung in einem
temporären Git-Repository prüfen. Dabei werden die Anwendungstests simuliert.

### Builds und Veröffentlichung

Mit `npm run screenshots` nimmst du UI-Ansichten und Fehlerzustände des aktuellen Arbeitsstands im gitignorierten
Verzeichnis `screenshots/` auf. Für ältere Versionen wechsle zum gewünschten Tag oder Commit und verwende das
dort enthaltene Werkzeug. Einrichtung, gemeinsame Fixtures und UI-Tests sind in der
[Screenshot-Dokumentation](docs/screenshots.md) beschrieben.

Bei Branch-Pushes und Pull Requests laufen die Frontend-, UI- und Rust-Tests samt Frontend-Buildprüfung.
Starte **Manual desktop build** unter **Actions → Run workflow**, um alle Pakete ohne Veröffentlichung zu bauen.
Der Lauf stellt drei getrennte Actions-Artefakte bereit:

| Plattform | Inhalt |
| --- | --- |
| Windows x64 | Direkt startbare EXE und NSIS-Installer |
| macOS Universal | DMG und separat gepackte App für Apple Silicon und Intel |
| Linux x64 | DEB und AppImage, gebaut auf Ubuntu 22.04 |

Ein Push eines Tags im Format `vMAJOR.MINOR.PATCH` startet **Desktop release**. Stimmt der Tag mit der
Projektversion überein, laufen zuerst die UI-Tests. Erst wenn sie erfolgreich sind, starten die Builds
für Windows, Linux und macOS parallel.
Der Workflow veröffentlicht die Pakete erst, wenn alle Tests und Builds erfolgreich waren.

Unter **Releases** stehen alle Pakete, `SHA256.txt`, README und Lizenz einzeln bereit. Die Versionsnummer
steht in der Tauri-Konfiguration, den npm- und Cargo-Manifesten und deren Lockfiles.

## Lokale Buildziele auswählen

Das Skript nimmt ein oder mehrere Ziele entgegen. Node.js ab 22.12 mit npm und Rust stable über rustup werden für
alle Ziele benötigt.

```bash
bash scripts/build.sh windows        # Windows x64 aus einer Linux-Umgebung
bash scripts/build.sh linux          # Linux in der Architektur des Build-Rechners
bash scripts/build.sh windows linux  # Beide Ziele unter Linux
bash scripts/build.sh macos          # Universelles DMG auf einem Mac mit Xcode
```

Für den Linux-Build unter Debian oder Ubuntu installierst du die Paket- und Entwicklungswerkzeuge.

```bash
sudo apt-get install build-essential pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev patchelf file util-linux
```

Für den Windows-Cross-Build unter Linux werden zusätzlich Clang, LLD, LLVM, NSIS und cargo-xwin benötigt.

```bash
sudo apt-get install clang lld llvm nsis
cargo install --locked cargo-xwin --version 0.24.2
```

Die Pakete aller Plattformen liegen direkt in `bin/`. Die Builds laufen in einem temporären Verzeichnis.
Mit `CARGO_TARGET_DIR` kannst du Cargo-Ausgaben wiederverwenden. Der erste Windows-Cross-Build lädt das Windows SDK
und die MSVC-CRT.

## Buildnummern

| Build | Anzeige in der Fußzeile |
| --- | --- |
| Manueller GitHub-Build für Windows, Linux oder macOS | Versionsnummer und Git-Kurz-Hash |
| GitHub-Release per Tag für Windows, Linux oder macOS | Versionsnummer |
| Lokaler Testbuild für Windows, Linux oder macOS | Versionsnummer und fortlaufende Buildnummer |
| Lokaler Release-Build mit `bash scripts/build.sh --release <ziel>` | Versionsnummer |

Alle lokalen Ziele nutzen pro Checkout denselben Zähler in `.sbx-build/number`. Ein erfolgreicher lokaler
Release-Build setzt ihn zurück, sodass der nächste lokale Testbuild wieder bei 1 beginnt.

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/frontend/` | React-Oberfläche mit TypeScript, Vite und Lucide-Icons |
| `src/backend/` | Rust-Backend, Tauri-Konfiguration und App-Icons |
| `src/tooling/` | Startskript für die Tauri-CLI |
| `scripts/build.sh` | Auswahl lokaler Buildziele |
| `scripts/build-windows.sh` | Windows-x64-Cross-Build unter Linux |
| `.github/workflows/build-windows.yml` | CI-Tests und gemeinsame Windows-Build-Schritte |
| `.github/workflows/test-ui.yml` | UI-Tests für Branch-Pushes, Pull Requests und Releases |
| `.github/workflows/build-manual.yml` | Manueller Build für Windows, macOS und Linux |
| `.github/workflows/build-native.yml` | Gemeinsame Build-Schritte für Linux und macOS |
| `.github/workflows/release.yml` | Builds und Veröffentlichung für alle Plattformen bei einem passenden Tag |

Starte Tauri aus dem Projektverzeichnis mit `npm run tauri …`, damit das Startskript die Pfade zum Frontend und
Backend setzt. `dist/`, `target/` und `bin/` enthalten erzeugte Dateien. `Cargo.lock` und `package-lock.json` gehören
ins Repository.
