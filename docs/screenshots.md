# Screenshot-Archiv

Das Werkzeug nimmt die Ansichten des aktuellen Arbeitsstands in Dark und Light Mode auf.
Es erfasst auch Fehlerzustände und verwendet dieselben Szenarien und API-Antworten wie die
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

Der Befehl verwendet die Anwendung, Tests und Beispieldaten im aktuellen Arbeitsverzeichnis. Auch lokale Änderungen
fließen in die Aufnahme ein. Git liefert den Commit und den Status des Arbeitsverzeichnisses für das Protokoll.

Für eine ältere Version wechsle zum gewünschten Tag oder Commit, führe dort `npm ci` aus und verwende die
Screenshot-Anleitung dieser Version. Das Werkzeug ist ab `v0.3.1` im Repository enthalten.

### Ablage

```text
screenshots/
  index.html
  v0.3.3/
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

`manifest.json` nennt Version, Commit, Git-Status, Beginn/Ende, Lockfile-Prüfsumme, Browser-/Node-Version,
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

Die Browser-Aufnahmen zeigen die React-Komponenten und Styles des aktuellen Arbeitsstands. Beispieldaten und
simulierte Tauri-Antworten stammen aus den zentralen Fixtures. Vor der Aufnahme wird jede Ansicht mit den gemeinsamen
Erwartungen der UI-Tests geprüft.

Betriebssystemschriften und Browser-Versionen können Bildunterschiede verursachen. Die Aufnahmeumgebung wird deshalb
im Protokoll festgehalten.
