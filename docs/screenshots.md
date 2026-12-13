# Screenshot-Archiv

Das Werkzeug nimmt die Ansichten des aktuellen Arbeitsstands oder eines angegebenen Git-Refs in Dark und Light Mode
auf. Es erfasst auch Fehlerzustände und verwendet dieselben Szenarien und API-Antworten wie die
[UI-Tests](ui-tests.md).

## Einrichtung

Nach `npm ci` einmalig Chromium installieren:

```bash
npm run test:ui:install
```

Auf minimalen Linux-Systemen lassen sich die benötigten Systembibliotheken mit `npm run test:ui:install -- --with-deps`
installieren; dafür sind gegebenenfalls Administratorrechte erforderlich. Tests und Screenshot-Aufnahmen verwenden
denselben Browser. Einrichtung, zentrale Fixtures, Prüferwartungen und CI-Berichte sind in der
[UI-Test-Dokumentation](ui-tests.md) beschrieben.

## Screenshots erstellen

Aktuellen Arbeitsstand aufnehmen:

```bash
npm run screenshots
```

Einen angegebenen Release/Git-Ref aufnehmen:

```bash
npm run screenshots -- --ref v0.3.0
```

Unterstützt werden Quellstände mit `settings.json` und den Befehlen `load_preferences`, `save_preferences` und
`save_view_preferences`. Ältere Quellstände werden vor der Installation ihrer Abhängigkeiten mit einer Fehlermeldung
abgelehnt.

Jeder Aufruf nimmt genau einen Quellstand auf. `--ref` akzeptiert einen lokal verfügbaren Tag, Branch oder Commit-Hash.

Für einen angegebenen Git-Ref werden Git und `tar` benötigt. Das Werkzeug entpackt den Commit in ein temporäres
Verzeichnis und installiert dessen festgeschriebene Abhängigkeiten mit `npm ci`. Anschließend werden der zugehörige
Vite-Server und Chromium gestartet. Temporäre Quellen und Server werden wieder entfernt bzw. beendet. Ohne Argumente
wird der Arbeitsstand aufgenommen; dessen Git-Status steht im Protokoll.

### Ablage

```text
screenshots/
  index.html
  v0.3.0/
    ZEITSTEMPEL-COMMIT/
      index.html
      manifest.json
      dark/
        01-overview.png
        error-01-sbx-missing.png
        error-01-sbx-missing-technical-details.png
        …
      light/
        …
```

Der Versionsordner wird aus `src/backend/tauri.conf.json` des aufgenommenen Quellstands ermittelt.
Der Laufordner besteht aus dem UTC-Zeitstempel bis zur Sekunde und den ersten zwölf Zeichen des Commit-Hashes,
beispielsweise `20261212T111718Z-dfcc1dfb93c8`. Falls der Ordner bereits existiert, bricht die Aufnahme vor dem Start
von Chromium mit einer Fehlermeldung samt Pfad ab. Dabei werden keine Screenshots erstellt und keine vorhandenen
Aufnahmen oder Galerien überschrieben. Ältere Laufordner behalten ihre bisherigen Namen.

`screenshots/index.html` bleibt die Übersicht aller vorhandenen Aufnahmen. Jeder neue Lauf erhält ein eigenes
Verzeichnis; bestehende Bilder werden nicht überschrieben. Die HTML-Galerien lassen sich lokal im Browser öffnen.

`manifest.json` nennt Version, Git-Ref und Commit, Beginn/Ende, Lockfile-Prüfsumme, Browser-/Node-Version,
Betriebssystem, Viewports sowie erstellte, fehlgeschlagene und nicht verfügbare Ansichten. Vorhandene technische Details
erhalten ein zusätzliches Bild mit geöffnetem Details-Bereich.

### Verhalten bei nicht verfügbaren Ansichten und Fehlern

- Wenn eine als optional erkannte Funktion im Quellstand fehlt, wird die betroffene Ansicht übersprungen und in Galerie
  und Protokoll als nicht verfügbar vermerkt. Die übrigen Aufnahmen laufen weiter. Übersprungene Ansichten lösen keinen
  Fehlerstatus aus. Light Mode wird aufgenommen, wenn er im Quellstand vorhanden ist.

- Ein Fehler beim Prüfen oder Aufnehmen einer einzelnen Ansicht wird mit seiner Ursache in Galerie und Protokoll
  erfasst. Anschließend werden die weiteren Ansichten aufgenommen. Nach Abschluss aller Ansichten erhält der Lauf den
  Status `failed` und der Prozess endet mit Exit-Code `1`.

Übergreifende Fehler, etwa beim Starten von Chromium oder Vite sowie beim Aktualisieren der Galerie oder des Protokolls,
führen zum Abbruch des Laufs.

## Aussagekraft

Die Browser-Aufnahmen zeigen die React-Komponenten und Styles des gewählten Quellstands. Beispieldaten und
simulierte Tauri-Antworten stammen aus den zentralen Fixtures. Vor der Aufnahme wird jede Ansicht mit den gemeinsamen
Erwartungen der UI-Tests geprüft.

Betriebssystemschriften und Browser-Versionen können Bildunterschiede verursachen. Die Aufnahmeumgebung wird deshalb
im Protokoll festgehalten.
