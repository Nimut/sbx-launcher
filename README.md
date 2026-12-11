# SBX Launcher

Nativer Windows-Launcher für bereits vorhandene Docker Sandboxes (`sbx`). Rust, Tauri 2, React, TypeScript, Vite und Lucide-Icons.
Docker Desktop wird vom Launcher nicht benötigt; eine funktionsfähige lokale sbx-Installation ist Voraussetzung.

## Funktionen

- Vorhandene Sandboxes über `sbx ls --json` erkennen; Fallback `sbx ls -q` ohne Status und Agent.
- Frei benennbare Gruppen und Untergruppen, Favoriten, Suche, Anzeigenamen, lokale Notizen und aufklappbare Gruppen.
- Automatische Statusabfrage alle 30 Sekunden, manuelle Aktualisierung.
- Doppelklick oder „Sandbox öffnen“ startet `sbx run --name NAME` in Windows Terminal, ersatzweise in einer neuen Konsole.
- „Linux-Shell öffnen“ startet `sbx exec -it NAME bash`.
- Start- und Shell-Befehle kopieren.
- Keine Löschung, Erstellung oder Änderung der Sandbox-Sicherheitsrichtlinien. Gruppen können angelegt und neu zugeordnet werden; Umbenennen und Löschen von Gruppen sind noch nicht implementiert.

## Verwendung

Der Linux-Cross-Build legt die direkt startbare Anwendung `sbx-launcher.exe`
und den NSIS-Installer `SBX Launcher_<Version>_x64-setup.exe` unter `bin/` ab.

Auf dem Zielrechner werden weder Rust noch Node.js benötigt. Voraussetzung: Windows mit WebView2, funktionsfähiges `sbx.exe` im Benutzer-PATH (`sbx ls --json` testen), optional Windows Terminal. Keine Administratorrechte für den Launcher nötig. Die EXE ist nicht codesigniert; Windows kann deshalb SmartScreen-Warnungen anzeigen. Herkunft und Prüfsumme kontrollieren.

## Verzeichnisstruktur

```text
src/
  frontend/         React, TypeScript und Vite-Einstieg
    app/            Einstieg und Hauptansicht
    components/     Wiederverwendbare UI-Komponenten
    models/         Typen, Filter und Datenlogik
    services/       Tauri-IPC und Zwischenablage
    styles/         CSS
    tests/          Frontend-Modelltests
    index.html
  backend/          Rust-Crate und Tauri-Konfiguration
    src/            commands, models, preferences, sbx, terminal
    capabilities/   Tauri-Berechtigungen
    icons/          App-Icons
  tooling/          Build-Launcher für Tauri
```

Die Root-Dateien `package.json`, `Cargo.toml` (Workspace), `vite.config.ts`, `tsconfig.json` und `.github/workflows/build.yml` steuern den Build. Der Node-Wrapper setzt `TAURI_APP_PATH` und `TAURI_FRONTEND_PATH` explizit. Bitte Tauri mit `npm run tauri ...` starten. Die erzeugten Dateien landen außerhalb des Quellcodes in `dist/` und `target/`.

## Lokale Entwicklung

Node.js 22 (mindestens 22.12), Rust stable, Microsoft C++ Build Tools (Desktop development with C++), WebView2. Siehe https://v2.tauri.app/start/prerequisites/.

```powershell
npm ci
npm test
npm run build
cargo test --locked --workspace
npm run tauri dev
# Produktion
npm run tauri build -- --bundles nsis
```

Beim nativen Build unter Windows liegt die EXE in `target/release/sbx-launcher.exe`
und der Installer in `target/release/bundle/nsis/`. GitHub Actions stellt beide
Dateien im Artefakt `SBX-Launcher-Windows-x64` bereit.

## Windows-x64-Build unter Linux

Voraussetzungen sind Node.js ab 22.12 mit npm, Rust stable über rustup, cargo-xwin,
Clang, LLD, LLVM und NSIS. Auf Debian werden die Systempakete für den Build und
die nativen Rust-Tests so installiert:

```bash
sudo apt-get install build-essential pkg-config clang lld llvm nsis \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev
cargo install --locked cargo-xwin --version 0.24.2
./scripts/build-windows.sh
```

Das Skript führt die Frontend- und Rust-Tests aus und baut für
`x86_64-pc-windows-msvc` in einem temporären Linux-Verzeichnis. Für den ersten
Build benötigt cargo-xwin Zugriff auf das Microsoft Windows SDK und die MSVC-CRT.
Mit `CARGO_TARGET_DIR` kann ein dauerhaftes Cargo-Ausgabeverzeichnis für
Folge-Builds angegeben werden. `bin/` enthält erzeugte Dateien und ist von Git
ausgeschlossen. `Cargo.lock` und `package-lock.json` gehören ins Repository.

Lokale Windows-Builds über dieses Skript zeigen in der Fußzeile beispielsweise
`v0.1.0 · Build 1`. Der lokale Zähler in `.sbx-build/number` steigt nach
jedem erfolgreich erstellten Build. `./scripts/build-windows.sh --release`
erstellt die Anzeige ohne Buildnummer und setzt den Zähler nach erfolgreichem
Build zurück. Der nächste Testbuild beginnt wieder bei 1.

## Lokale Daten und Sicherheit

Über das Plus neben „Gruppen“ legst du eine Gruppe an. Für eine Untergruppe wählst du im Formular eine übergeordnete Gruppe aus. In der Sandbox-Übersicht zeigt eine Gruppe auch die Sandboxes ihrer Untergruppen an. Bestehende Gruppen ohne übergeordnete Gruppe erscheinen auf der obersten Ebene.

Gruppen, Favoriten und Notizen liegen in `%LOCALAPPDATA%\SBX-Launcher\groups.json`. Vor einem Update ein Backup anlegen. Änderungen müssen ausdrücklich gespeichert werden. Parallelbetrieb mehrerer Launcher-Instanzen ist nicht vorgesehen.

Tauri lädt im Produktionsbuild nur gebündelte lokale Frontend-Dateien. Es gibt keinen HTTP-Server, kein allgemeines Shell-Plugin und keinen Export für Browser. Das Rust-Backend bietet vier IPC-Kommandos: Inventar, Einstellungen lesen/speichern und Start/Shell. Es verwendet feste sbx-Argumente und validiert Sandbox-Namen; keine beliebigen Shell-Strings. Vor dem Start wird die Existenz der Sandbox geprüft. Der Launcher arbeitet ohne Rechteerhöhung. Die lokale sbx-Installation und der Windows-PATH müssen vertrauenswürdig sein. Die Isolation und Netzwerkregeln bleiben Aufgabe von sbx; der Launcher selbst ist keine Sandbox.
