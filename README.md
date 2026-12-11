# SBX Launcher

Mit dem SBX Launcher verwaltest und öffnest du deine bestehenden Docker Sandboxes unter Windows. Du kannst sie nach
Projekten gruppieren, häufig genutzte Sandboxes als Favoriten markieren und lokale Notizen hinterlegen.

## Starten

Du brauchst Windows mit WebView2 und eine funktionierende `sbx.exe` im Benutzer-PATH. Mit `sbx ls --json` kannst du
prüfen, ob `sbx` deine Sandboxes auflistet. Windows Terminal ist optional. Docker Desktop, Rust und Node.js brauchst du
zum Starten des Launchers nicht.

Starte `sbx-launcher.exe` direkt oder verwende den Installer `SBX Launcher_<Version>_x64-setup.exe`. Der Windows-Build
unter Linux legt beide Dateien in `bin/` ab. Der Launcher läuft mit normalen Benutzerrechten. Da die EXE unsigniert
ist, kann Windows SmartScreen beim Start eine Warnung anzeigen.

Beim Schließen merkt sich der Launcher Fenstergröße, Position und Maximierungszustand und stellt sie beim nächsten
Start wieder her. Wenn du das Fenster maximiert schließt, startet es wieder maximiert.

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

## Sandboxes öffnen und finden

Ein Doppelklick auf eine Sandbox oder ein Klick auf **Öffnen** startet `sbx run --name NAME`. Über **Linux-Shell**
öffnest du mit `sbx exec -it NAME bash` eine Shell in der Sandbox. Beide Befehle kannst du auch aus der Detailansicht
kopieren. Der Launcher verwendet Windows Terminal, sofern es verfügbar ist, und öffnet sonst eine eigene Konsole.

Der Status wird alle 30 Sekunden aktualisiert. Über **Aktualisieren** kannst du die Liste jederzeit neu laden. Falls
`sbx ls --json` fehlschlägt, liest der Launcher die Namen über `sbx ls -q`. In diesem Fall stehen Status und Agent
nicht zur Verfügung.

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

Klicke neben dem Plus auf **Gruppen bearbeiten**, um die Papierkörbe einzublenden. Der erste Klick auf einen Papierkorb
färbt ihn rot. Wenn du einen anderen Papierkorb anklickst, erlischt die vorherige Markierung. Der zweite Klick auf
denselben Papierkorb löscht die Gruppe samt Untergruppen. Die zugehörigen Sandboxes wechseln in die übergeordnete
Gruppe. Löschst du eine Hauptgruppe, findest du ihre Sandboxes unter **Ohne Gruppe**.

## Lokale Daten

Die Datei `%LOCALAPPDATA%\SBX-Launcher\settings.json` speichert Gruppenzuordnungen, Anzeigenamen, Favoriten
und Notizen. Der Abschnitt `view` enthält das Farbschema und die Spaltengrößen. Beim ersten Start werden vorhandene
Daten aus `groups.json` und dem WebView-Speicher übernommen. Die alte `groups.json` bleibt als Sicherung erhalten.

Der Fensterzustand wird separat in `%APPDATA%\local.sbx.launcher\.window-state.json` gespeichert.

Der Launcher ruft vorhandene Sandboxes ab und öffnet sie über `sbx`. Die Sandbox-Isolation, Netzwerkregeln und
Sicherheitsrichtlinien verwaltet `sbx` weiterhin. Der Produktionsbuild lädt seine Oberfläche aus lokal gebündelten
Dateien und prüft Sandbox-Namen, bevor er einen Start- oder Shell-Befehl ausführt.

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

Mit `npm run tauri build -- --bundles nsis -- --locked` erstellst du die Windows-Anwendung und den Installer. Die EXE liegt
anschließend unter `target/release/sbx-launcher.exe`, der Installer unter `target/release/bundle/nsis/`.

Die CI verwendet `npm ci` und Cargo mit `--locked`, damit die Builds die in den Lockdateien festgelegten
Abhängigkeiten verwenden. GitHub Actions speichert npm-Downloads und bereits kompilierte Rust-Abhängigkeiten
zwischen kompatiblen Läufen. Manuelle und getaggte Build-Läufe verwenden denselben Cache-Schlüssel für
Windows-Builds. Ein Tag-Lauf kann den Cache eines manuellen Builds auf dem Standardbranch wiederverwenden.
Jeder Windows-Build erzeugt seine eigenen EXEs.

## GitHub-Releases

Bei Branch-Pushes und Pull Requests laufen die Frontend- und Rust-Tests samt Frontend-Buildprüfung.
Um die beiden Windows-EXEs ohne Veröffentlichung zu erstellen, starte **Manual Windows build** unter
**Actions → Run workflow** manuell. Die Dateien stehen anschließend im Artefakt `SBX-Launcher-Windows-x64-manual` bereit.

Ein Push des zur Projektversion passenden Tags im Format `vMAJOR.MINOR.PATCH` startet **Windows release**. Der
Workflow führt die Tests aus, erstellt die Windows-EXEs und veröffentlicht sie im selben Lauf.

Unter **Releases** stehen Anwendung, NSIS-Installer, `SHA256.txt`, README und Lizenz einzeln bereit. Die Versionsnummer
steht in der Tauri-Konfiguration, den npm- und Cargo-Manifesten und deren Lockfiles.

## Windows-x64-Build unter Linux

Für den Build brauchst du Node.js ab 22.12 mit npm und Rust stable über rustup. Unter Debian kannst du die übrigen
Werkzeuge und Systembibliotheken so installieren.

```bash
sudo apt-get install build-essential pkg-config clang lld llvm nsis util-linux \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev
cargo install --locked cargo-xwin --version 0.24.2
./scripts/build-windows.sh
```

Das Skript führt die Frontend- und Rust-Tests aus und baut die Anwendung für `x86_64-pc-windows-msvc` in einem
temporären Verzeichnis. Beim ersten Build lädt `cargo-xwin` das Windows SDK und die MSVC-CRT. Mit `CARGO_TARGET_DIR`
kannst du Cargo-Ausgaben für spätere Builds wiederverwenden. Die fertigen Dateien findest du in `bin/`.

### Buildnummern

Beim manuellen GitHub-Build zeigt die Fußzeile den Git-Kurz-Hash als Buildnummer an. Beim getaggten Release zeigt sie
nur die Versionsnummer.

Das Skript zählt erfolgreich erstellte lokale Windows-Builds ab 1. Die Fußzeile zeigt die Versionsnummer und die
Buildnummer an. Der Zähler liegt lokal in `.sbx-build/number`.

Für einen lokalen Release-Build verwendest du `./scripts/build-windows.sh --release`. Bei Erfolg setzt das Skript den Zähler
zurück. Die Release-Oberfläche zeigt nur die Versionsnummer, und der nächste Testbuild beginnt wieder bei 1.

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/frontend/` | React-Oberfläche mit TypeScript, Vite und Lucide-Icons |
| `src/backend/` | Rust-Backend, Tauri-Konfiguration und App-Icons |
| `src/tooling/` | Startskript für die Tauri-CLI |
| `scripts/build-windows.sh` | Windows-x64-Build unter Linux |
| `.github/workflows/build.yml` | CI-Tests und gemeinsame Windows-Build-Schritte |
| `.github/workflows/build-manual.yml` | Manueller Windows-Build mit Commit-Hash |
| `.github/workflows/release.yml` | Windows-Build und Veröffentlichung bei einem passenden Tag |

Starte Tauri aus dem Projektverzeichnis mit `npm run tauri …`, damit das Startskript die Pfade zum Frontend und
Backend setzt. `dist/`, `target/` und `bin/` enthalten erzeugte Dateien. `Cargo.lock` und `package-lock.json` gehören
ins Repository.
