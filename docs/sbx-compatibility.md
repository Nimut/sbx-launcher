# SBX-Kompatibilität

Der Launcher benötigt **SBX 0.35.0 oder neuer**.
Die gemeinsame Mindestversion für Backend und Oberfläche steht unter `sbx.minimumVersion` in `src/app-config.json`.

## Benötigte Befehle und Entscheidung

| Funktion | Befehl | Voraussetzung |
| --- | --- | --- |
| Versionsprüfung | `sbx version` | Lokale CLI-Version in der erfolgreichen Standardausgabe. |
| Dienstprüfung (nur macOS) | `sbx daemon status --json` | Das Feld `status` muss `running` enthalten. |
| Sandbox-Liste | `sbx ls --json` | Name, Agent und Status als JSON. |
| Agent öffnen | `sbx run --name NAME` | Vorhandene Sandbox anhand ihres Namens öffnen, auch mit eigenem Agent-Kit. |
| Shell öffnen | `sbx exec -it NAME bash` | Interaktive Shell in der ausgewählten Sandbox. |

Unter macOS prüft der Launcher vor jeder Listenabfrage, ob der SBX-Dienst bereits läuft. Das gilt auch
für die Bestandsprüfung vor dem Öffnen einer Sandbox oder Shell. Bei `stopped` liefert die CLI ebenfalls
Exit-Code 0. Nur ein bestätigtes `running` erlaubt `sbx ls`, weil dieser Befehl den Dienst sonst starten kann.
Der Dienststatus wird bei jeder Abfrage neu ermittelt.

Seit [SBX 0.33.0](https://github.com/docker/sbx-releases/releases/tag/v0.33.0) kann `run --name` eine vorhandene
Sandbox ohne zusätzlichen Agent-Parameter und unabhängig vom aktuellen Arbeitsverzeichnis öffnen. Die echte CLI
0.32.0 lehnt diese Befehlsform mit Exit-Code 1 ab. Für integrierte Agenten wäre 0.33.0 die funktionale Untergrenze.

Das Öffnen vorhandener Sandboxen mit eigenen Agent-Kits wurde in
[SBX 0.35.0](https://github.com/docker/sbx-releases/releases/tag/v0.35.0) korrigiert. Der Launcher zeigt auch diese
Sandboxen an und verwendet denselben Startbefehl. Deshalb gilt 0.35.0 als gemeinsame Mindestversion.

Die Versionsprüfung verwendet einen einzelnen Aufruf von `sbx version`. Dessen einzeilige Standardausgabe gibt es
seit [0.32.0](https://github.com/docker/sbx-releases/releases/tag/v0.32.0).
`version --json` kam erst mit [0.42.0](https://github.com/docker/sbx-releases/releases/tag/v0.42.0) hinzu.
Erfolgreiche Ausgaben mit `sbx version:` und `sbx version` werden gelesen und semantisch verglichen.

[SBX 0.48.0](https://github.com/docker/sbx-releases/releases/tag/v0.48.0) änderte die Listenstruktur von
`{"sandboxes": [...]}` zu einem direkten Array. Der vorhandene Parser verarbeitet beide Formen. Daraus entsteht
keine höhere Mindestversion. Die Listenabfrage verwendet `sbx ls --json`, dessen Optionen bereits in 0.35.0 verfügbar
sind.
