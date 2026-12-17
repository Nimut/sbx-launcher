# UI-Tests

Die Playwright-Tests prüfen die Oberfläche in Dark und Light Mode mit zentral definierten Beispieldaten und simulierten
API-Antworten.

## Einrichtung

Nach `npm ci` einmalig Chromium installieren:

```bash
npm run test:ui:install
```

Auf minimalen Linux-Systemen lassen sich die benötigten Systembibliotheken mit `npm run test:ui:install -- --with-deps`
installieren; dafür sind gegebenenfalls Administratorrechte erforderlich.

## UI-Tests ausführen

```bash
npm run test:ui
```

Die UI-Tests prüfen den aktuellen Arbeitsstand in Dark und Light Mode. Sie verwenden die Szenarien und
Erwartungen desselben Quellstands wie die [Screenshots](screenshots.md). Fehlt eine erwartete Funktion,
schlägt der zugehörige Test fehl.
Sie starten und beenden ihren Vite-Server auf Port 1430 selbst. Sie prüfen insbesondere:

- Filter, Suche und leere Zustände anhand der tatsächlich angezeigten Ergebnisse.
- Das erstmalige Anzeigen des Fensters nach geladenen Einstellungen, angewendetem Farbschema und der ersten
  Sandbox-Abfrage oder einer Fehlermeldung. Spätere Aktualisierungen öffnen das Fenster kein zweites Mal.
  Das Anzeigen gilt erst nach Bestätigung als erfolgreich. Anzeigefehler werden vom nativen Startcontroller behandelt.
- Beim App-Start zeigt das Fenster einen Hinweis, wenn die SBX-Version unter 0.35.0 liegt oder sich nicht
  ermitteln lässt. „Erneut prüfen“ wiederholt die Prüfung. Nach Erfolg erscheint die Sandbox-Liste.
  Weitere Abfragen und Terminal- oder Shellstarts verwenden die bereits geprüfte CLI.
- Bei SBX-Fehlern steht der ermittelte CLI-Pfad als eigene Zeile über den technischen Details. Lange Pfade brechen um.
  Die Zeile bleibt auch ohne weitere Diagnose sichtbar. Angezeigte Kopierbefehle behalten ihre kurze Form.
- Auswahl und Status einer Sandbox, Tooltips und Screenreader-Beschriftung der Statuspunkte.
- Beim Einklappen einer Gruppe bleibt die Auswahl in der Detailansicht erhalten. Schließt ein Filter die
  ausgewählte Sandbox aus, wählt die App den ersten sichtbaren Eintrag. Die Suche hat einen eigenen Aufklappzustand.
- Beim Ziehen einer Sandbox in eine Untergruppe aktualisieren sich Liste und Details. Die App speichert die
  Zuordnung genau einmal und behält Anzeigenamen, Favoritenstatus und Notizen bei.
- Gruppeneingabe, Bearbeitung, Löschbestätigung und gespeicherte/ungespeicherte Formulare.
- Kopfbereich der Detailansicht mit festgelegten Schriftgrößen, Symbolgröße und Abständen.
- Verständliche Fehlerzustände und die angezeigte Diagnose aus den zentralen API-Fixtures.
- Sichtbarkeit und Priorität aktiver Fehler gegenüber erfolgreichen anderen Aktionen.
- Erfolgreiche Wiederholung und den Wechsel vom roten zum grünen Statussymbol.
- Fehler beim Terminalstart erscheinen über den Startbuttons. Gruppen, Liste und Details bleiben bedienbar.
  Die Diagnose lässt sich aufklappen. „Erneut versuchen“ startet dieselbe Sandbox auch nach einem Auswahlwechsel.
  Ein erfolgreicher zweiter Doppelklick entfernt den Fehler und zeigt das grüne Statussymbol.
- Fehler beim Shellstart erscheinen über den Startbuttons und bieten technische Details und eine Wiederholung.
  Gruppen, Liste und Details bleiben bedienbar. Die Wiederholung startet die Shell der ursprünglich gewählten Sandbox.
  Nach einem erfolgreichen erneuten Start verschwindet der Fehler. Die Statuszeile zeigt „Shellstart angefordert.“
  und das grüne Statussymbol.
- Wurde eine Sandbox zwischenzeitlich gelöscht, erscheint der Fehler über den Startbuttons. Nur ihre Startaktionen
  werden gesperrt. Gruppen und andere Sandboxes bleiben bedienbar. „Liste aktualisieren“ lädt die Liste erneut.
  Nach erfolgreicher Aktualisierung wird die erste Sandbox der sichtbaren Listenansicht ausgewählt. Filter und Suche
  bleiben erhalten. Bei einer leeren Liste wird keine Sandbox ausgewählt. Gespeicherte Einstellungen bleiben erhalten.
- Ausbleibende Schreibaufrufe, wenn Einstellungen nicht geladen werden konnten.
- Die Fehlerzuordnung anhand strukturierter Fehlercodes für Sandbox-Abfragen, Einstellungen, Speicheraktionen,
  Terminal, Shell, Zwischenablage und Fensterrahmen. Technische Details bleiben optional; der Code bestimmt auch bei
  fehlenden oder abweichenden Diagnosemeldungen, ob geladene Daten ausgeblendet oder gesperrt werden.
- Fehler beim Löschen einer Gruppe erscheinen mit dem Gruppenpfad oberhalb des Gruppenbaums. Die Meldung bleibt beim
  Aus- und Einblenden der Seitenleiste erhalten. Eine Wiederholung verwendet den aktuellen Einstellungsstand und erhält
  zwischenzeitlich gespeicherte Gruppen, Zuordnungen, Favoriten, Anzeigenamen und Notizen.
- Mehrere Fehler erscheinen untereinander. Neu hinzukommende Fehler stehen ganz oben. Bereits sichtbare Fehler
  behalten bei erneut fehlgeschlagenen Versuchen ihre Position. Jede Wiederholung führt die zugehörige Aktion aus.
  Gelöste Fehler verschwinden einzeln; verbleibende Fehler bleiben sichtbar.
  Ausgeblendete oder gesperrte Daten werden erst nach Behebung aller blockierenden Fehler wieder nutzbar. Der Erfolgsstatus
  erscheint nach Behebung aller aktiven Fehler. Eingaben und gespeicherte Einstellungen bleiben erhalten.
- Fehler beim Speichern der Seitenleisten- und Detailbreite sowie der Detailhöhe erscheinen oberhalb der Sandbox-Liste.
  Die eingestellten Größen bleiben aktiv und die App bedienbar. Hinweise zum Schreibzugriff, technische Details und
  eine Wiederholung helfen bei der Behebung. Die Wiederholung speichert die aktuellen Größen und erhält andere Fehler.
- Fehler beim Anpassen des Fensterrahmens erscheinen oberhalb der Sandbox-Liste mit technischen Details sowie
  Hinweisen zur Wiederholung und zum Neustart der App. Die gewählte Darstellung bleibt aktiv und die App bedienbar.
  Eine Wiederholung verwendet die aktuelle Darstellung und erhält unabhängige Speicherfehler.
- Ein Schreibfehler beim Speichern der Darstellung erscheint oberhalb der Sandbox-Liste mit einem Hinweis auf den
  Schreibzugriff, technischen Details und einer Wiederholung.
  Die gewählte Darstellung bleibt aktiv. Gruppen, Liste und Details bleiben bedienbar. „Erneut versuchen“ speichert
  die aktuell gewählte Darstellung. Nach erfolgreichem Speichern verschwinden Fehler und rotes Statussymbol.
- Ohne gespeichertes Theme wird beim Start die Systemdarstellung übernommen und gespeichert. Ein Speicherfehler lässt
  geladene Gruppen, Favoriten, Anzeigenamen, Notizen und deren Bearbeitung verfügbar. Die Meldung erscheint oberhalb der
  Sandbox-Liste. Eine Wiederholung speichert die aktuell gewählte Darstellung und erhält ungespeicherte Eingaben.
- Kopierfehler erscheinen als kompakter Hinweis oberhalb der Befehlsfelder. Der betroffene Befehl wird für das manuelle
  Kopieren markiert. Technische Details lassen sich aufklappen. Gruppen, Liste und Details bleiben bedienbar.
  Das Kopiersymbol wiederholt den Versuch. Erfolgreiches Kopieren entfernt den Hinweis und zeigt den grünen Status.
- Während die erste Abfrage läuft, bleiben geladene Gruppen und die Suche auch bei einem Theme-Speicherfehler bedienbar.
- Fehlt SBX, ist Docker nicht erreichbar, läuft die Abfrage ins Zeitlimit oder ist die Antwort ungültig, bleiben
  Gruppen, Sandboxes, Suche und Details bis zur ersten erfolgreichen Abfrage ausgeblendet. Bereits geladene Daten
  bleiben sichtbar, sind aber ausgegraut und für Maus und Tastatur gesperrt. Die Fehlerboxen bleiben bedienbar.
- Treten ein Docker-Fehler und ein Lesefehler der Einstellungen gemeinsam auf, bleibt die Sperre in beiden
  Reihenfolgen bestehen, bis beide Prüfungen erfolgreich waren.
- Auswahl und ungespeicherte Eingaben bleiben nach einer erfolgreichen erneuten Abfrage erhalten.
- Nach einem Listenfehler bleibt die automatische Aktualisierung bis zur erfolgreichen manuellen Wiederholung
  pausiert. Die Tests prüfen dies beim Start und nach geladenen Daten mit vorgespulter Browserzeit.
- Beschädigte Einstellungen zeigen Fehlerursache und Dateipfad sowie die Schaltflächen „Erneut prüfen“
  und „Einstellungen neu erstellen“.
  Beim Neuerstellen werden geladene Gruppen, Zuordnungen, Favoriten, Anzeigenamen und Hinweise
  aus dem Speicher übernommen.
  Das aktuelle Theme und die aktuellen Spaltengrößen werden ebenfalls gespeichert.
  Ein Schreibfehler bleibt sichtbar und kann erneut versucht werden.
- Nicht lesbare Einstellungen blenden beim Start alle Daten aus. Nach erfolgreichem Laden bleiben bei einem Lesefehler
  die Daten sichtbar, ausgegraut und für Maus und Tastatur gesperrt. „Erneut prüfen“ gibt sie nach erfolgreichem Laden
  frei. Dabei werden das gespeicherte Farbschema und die Spaltengrößen ohne Schreibzugriff übernommen.
  Ist das Speichern eines dieser Werte zuvor fehlgeschlagen, bleibt die lokale Änderung für einen erneuten
  Speicherversuch erhalten. Der jeweils andere Wert wird aus der Datei geladen.
- Fehler beim Speichern einer Sandbox erscheinen im Bereich „Organisation“. Eingaben bleiben beim Wechsel der Sandbox
  erhalten. „Erneut versuchen“ speichert den aktuellen Formularstand und übernimmt bereits gespeicherte andere
  Änderungen.
- Fehler beim Anlegen einer Gruppe erscheinen über dem Gruppenbaum. Die Wiederholung verwendet den aktuellen Namen
  und die gewählte übergeordnete Gruppe. Andere gespeicherte Änderungen bleiben erhalten.
- Gruppennamen sind innerhalb derselben übergeordneten Gruppe eindeutig. Gleichnamige Gruppen in verschiedenen Zweigen
  behalten eigene Zuordnungen, Filter und Untergruppen. Auswahlfelder zeigen den vollständigen Gruppenpfad.
- Ein doppelter Gruppenname zeigt eine Meldung über dem Gruppenbaum und markiert und fokussiert das Namensfeld.
  Ein freier Name entfernt die Meldung. Bestehende Gruppenzuordnungen und gespeicherte Informationen bleiben erhalten.
- Unerwartete Frontend-Laufzeitfehler, nicht definierte IPC-Aufrufe und fehlende Bilder.

Die bestehenden schnellen Modelltests bleiben über `npm test` separat ausführbar. Beide Testgruppen gemeinsam starten:

```bash
npm run test:all
```

Die Funktionalität wird über gezielte DOM-, Zustands-, Zugänglichkeits- und Layoutprüfungen abgesichert.

### Berichte

```bash
npm run test:ui:report
```

Alle UI-Testausgaben liegen im gitignorierten Verzeichnis `test-artifacts/ui/`:

- `report/`: HTML-Bericht zum Durchsehen der Testergebnisse.
- `results/`: Fehlerbilder, Traces und das maschinenlesbare Ergebnis `results.json`.

`.github/workflows/test-ui.yml` führt die Tests bei Branch-Pushes und Pull Requests aus. Nach erfolgreicher
Tag-Prüfung ruft `release.yml` denselben Workflow auf. Erst nach erfolgreichen UI-Tests starten die
Plattform-Builds. Der Test-Workflow installiert Chromium und lädt den HTML-Bericht,
Fehlerbilder und Traces als Artefakt `UI-test-report` hoch.
Der CI-Job hat einschließlich Installation ein Zeitbudget von 15 Minuten. Einzelne Tests behalten ihr Zeitlimit
von 30 Sekunden. Jeder Test wird pro Durchlauf genau einmal ausgeführt.

## Zentrale Fixtures und API-Antworten

**Alle Beispieldaten, erfolgreichen API-Antworten und strukturierten Fehlerantworten stehen in
`src/frontend/tests/ui/fixtures.json`.**

| JSON-Bereich | Inhalt |
| --- | --- |
| `clock` | Feste Uhrzeit für vergleichbare Statusanzeigen. |
| `responses.load_preferences` | Gruppen, Untergruppen, Anzeigenamen, Favoriten, Notizen und Ansichtseinstellungen. |
| `responses.inventory` | Sandbox-Liste mit laufenden, gestoppten und unbekannten Zuständen. |
| `responses.<command>` | Erfolgreiche Antwort der jeweiligen Tauri-/Plugin-Aktion. |
| `errors.<command>` | Fehlercode und optionale technische Diagnose der jeweiligen Aktion. |
| `cli.versions` | Versionsausgaben für die Rust-Tests zur Versionserkennung und Mindestversion. |
| `variants.longNames` | Zusätzliche Beispieldaten für lange Anzeigenamen. |
| `variants.sbxPaths` | Lange SBX-Pfade für Windows, macOS und Linux mit Leerzeichen und Umlauten. |

`fixtures.mjs` liest diese JSON-Datei und installiert die simulierte API im isolierten Browserkontext. Jede Ansicht und
jeder Test erhält eine eigene Kopie. Erfolgreiches Speichern verändert nur diese Kopie; die Testdaten selbst und echte
Benutzereinstellungen werden nicht verändert. Aufrufe einschließlich Argumenten stehen für Prüfungen unter
`window.__SBX_SCREENSHOTS__.requests` zur Verfügung.

`fixtureDataForPlatform()` ersetzt den Platzhalter `$sbxPath` in Fehlerantworten durch den gewählten Beispielpfad.
Standardmäßig wird das Windows-Beispiel verwendet. Die gezielten Pfadtests wählen über `fixturePlatform` zusätzlich
macOS und Linux aus und prüfen Übertragung, Darstellung und Zeilenumbruch in beiden Themes.

Szenarien in `src/frontend/tests/ui/scenarios.mjs` wählen die benötigten Antworten aus. Beispiel für einen Timeout:

```javascript
options: {failures: {inventory: 'timeout'}}
```

Die eigentliche Fehlerantwort wird aus `errors.inventory.timeout` gelesen. Alle Szenarien verwenden dieselben zentralen
Definitionen.

Gemeinsame Erwartungen stehen in `assertions.mjs`. Die Hilfsfunktionen in `support.mjs` öffnen die App mit den
gewählten Beispieldaten und simulieren Fehler. Weitere Zustandswechsel und Fehlerprioritäten prüft `app.spec.mjs`.
Für jedes neue Szenario muss festgelegt werden, welches Verhalten der Test prüfen soll.
Neue Szenarien werden in beiden Themes ausgeführt.

## Native Startabsicherung

Ein nativer Wächter startet beim Erstellen des Hauptfensters. Die Grundzeit `startup.showTimeoutBufferMs`
in `src/app-config.json` beträgt fünf Sekunden für Einstellungen, Prozessstarts und Fensteraufbau.
Beim ersten Aufruf von `inventory` verlängert jeder gestartete SBX-Prozess die Frist einmal um sein
Zeitlimit `sbx.queryTimeoutMs`. Mit den Standardwerten steigt die Frist beim Start von `sbx version`
auf zehn Sekunden und bei `sbx ls --json` auf insgesamt 15 Sekunden ab Beginn der Wartezeit.
Übersprungene Abfragen, fehlgeschlagene Prozessstarts, spätere Aktualisierungen und Wiederholungen
verlängern die Frist nicht. Bei erfolgreichem Anzeigen wird der Wächter sofort beendet.

Im regulären Start erscheint das Hauptfenster mit geladenen Daten oder einer darstellbaren Fehlermeldung und fertigem
Layout. Läuft das Zeitlimit ohne Bestätigung ab, öffnet der Wächter einen nativen Systemdialog mit `STARTUP_TIMEOUT`.
Ein fehlgeschlagener Anzeigeversuch löst den Dialog sofort mit `WINDOW_SHOW_FAILED` aus.
Titel und Meldung richten sich nach dem Fehlercode. Der Meldungstext enthält technische Details.

„Neu starten“ startet den gesamten Prozess neu; Einstellungen, SBX-Pfad und Version werden erneut geladen bzw. geprüft.
„Beenden“, Escape und das Schließen des Dialogs beenden die App. Der Systemdialog benötigt keine React-Initialisierung.
Das Hauptfenster bleibt im Fehlerfall verborgen. Verspätete Startmeldungen werden abgewiesen, sobald der Dialog
ausgelöst wurde. Dateizugriffe für Einstellungen laufen außerhalb des UI-Threads.

Die Rust-Tests prüfen normalen Start, Zeitlimit, Anzeigefehler, konkurrierende und verspätete Meldungen sowie die
Auswahl zwischen Neustart und Beenden. Die UI-Tests prüfen den regulären Start, ausstehende Bestätigungen und den
Umgang des Frontends mit einem fehlgeschlagenen Anzeigeaufruf in beiden Themes.
Das erstmalige Speichern der Systemdarstellung läuft parallel zur Sandbox-Abfrage und blockiert die Fensteranzeige
nicht. Ein zwischenzeitlicher Themewechsel bleibt erhalten. Auch nach der Anzeige kann ein fehlgeschlagener
Speichervorgang wiederholt werden. Auf die Schriftinitialisierung wartet das Fenster weiterhin.
Die Rust-Tests synchronisieren konkurrierende Aufrufe und prüfen, dass ein bereits
wartender Wächter bei Erfolg oder Anzeigefehler vor seinem Zeitlimit benachrichtigt wird.

### Erneuter Start der Desktop-App

Die Rust-Tests prüfen, dass ein weiterer Start das Hauptfenster erst nach bestätigter Anzeige fokussieren darf.
Der folgende manuelle Test prüft das Zusammenspiel mit der Fensterverwaltung des Betriebssystems.

1. Starte die App mehrmals kurz hintereinander. Nach dem Laden darf nur ein Hauptfenster geöffnet sein.
2. Gib eine Notiz ein, ohne sie zu speichern. Wechsle zu einer anderen App und starte den Launcher erneut.
   Das vorhandene Fenster muss mit dem unveränderten Entwurf in den Vordergrund kommen.
3. Minimiere das Fenster und starte den Launcher erneut. Das Fenster muss mit demselben Entwurf zurückkehren.
4. Starte den Launcher bei geöffnetem Startfehlerdialog erneut. Das Hauptfenster muss verborgen bleiben.
   Wähle im Dialog „Neu starten“ und prüfe, ob ein neuer Prozess den bisherigen ersetzt.

## Fehlercodes

Rust-Befehle liefern Fehler als `{code, message}` und ergänzen bei bekanntem SBX-Pfad das optionale Feld `sbxPath`.
Code und Pfad bleiben beim Weiterreichen und beim Erstellen einer Fehlerbox erhalten.
`message` enthält ausschließlich optionale technische Details. Die Oberfläche verwendet für
Fehlerzuordnung, Sperren und Wiederherstellung den Code. Native Plugin-Fehler erhalten im Service der jeweiligen
Aktion einen festen Code, etwa `CLIPBOARD_WRITE_FAILED` oder `WINDOW_THEME_FAILED`.

| Code | Bedeutung |
| --- | --- |
| `SBX_UNAVAILABLE`, `DOCKER_UNAVAILABLE` | SBX oder Docker ist nicht verfügbar. |
| `SBX_VERSION_UNSUPPORTED` | Die installierte CLI-Version liegt unter der Mindestversion. |
| `SBX_VERSION_UNKNOWN` | Die CLI-Version konnte nicht ermittelt werden. |
| `COMMAND_TIMEOUT`, `COMMAND_FAILED`, `INVALID_RESPONSE` | Abfrage abgebrochen, fehlgeschlagen oder Antwort ungültig. |
| `PREFERENCES_READ`, `PREFERENCES_INVALID`, `PREFERENCES_WRITE` | Einstellungsdatei lesen, prüfen oder speichern. |
| `DATA_DIRECTORY_UNAVAILABLE` | Das lokale Datenverzeichnis ist nicht verfügbar. |
| `SANDBOX_MISSING` | Die gewählte Sandbox ist nicht mehr in der erfolgreich abgefragten Liste enthalten. |
| `TERMINAL_UNAVAILABLE`, `TERMINAL_START_FAILED` | Terminal fehlt oder konnte nicht gestartet werden. |
| `VALIDATION_FAILED`, `INVALID_SANDBOX_NAME`, `INVALID_ACTION`, `GROUP_NAME_CONFLICT` | Eingaben sind ungültig. |
| `CLIPBOARD_WRITE_FAILED`, `WINDOW_THEME_FAILED` | Zwischenablage oder Fensterrahmen konnte nicht angepasst werden. |
| `WINDOW_SHOW_FAILED` | Das Hauptfenster konnte nicht angezeigt werden. |
| `STARTUP_TIMEOUT` | Die Initialisierung wurde nicht innerhalb des Startzeitlimits abgeschlossen. |
| `INTERNAL` | Interner Fehler. |

Die CLI-Anbindung verwendet Prozessstatus, Zeitlimits, JSON-Auswertung und gegebenenfalls strukturierte Fehlercodes.
Ein nicht erfolgreicher CLI-Aufruf ohne unterstützten strukturierten Code erhält `COMMAND_FAILED`; sein Meldungstext
wird als Diagnose angezeigt. Eine Docker-Ursache wird ausschließlich mit `DOCKER_UNAVAILABLE` ausgewiesen.

## SBX-Mindestversion

Die gemeinsame Vorgabe für Backend und Oberfläche steht unter `sbx.minimumVersion` in `src/app-config.json`.
Beim App-Start wird die CLI-Version vor der ersten Sandbox-Abfrage mit `sbx version` geprüft.
Die Ausgabe enthält die lokale CLI-Version.

Die Prüfung vergleicht Versionsnummern semantisch. SBX 0.35.0 und neuere Versionen werden zugelassen;
Vorabversionen von 0.35.0 liegen unter dieser Grenze. Eine nicht lesbare Versionsangabe wird als eigener Fehler
behandelt. Auch ein fehlgeschlagener Versionsaufruf führt zu einem Hinweis zur Prüfung der SBX-Installation.

Nach erfolgreicher Versionsprüfung wird der vollständige Pfad zur geprüften CLI für die gesamte App-Laufzeit
gespeichert. Alle weiteren Sandbox-Abfragen und Startaktionen verwenden diese Datei. Nach einer fehlgeschlagenen
Versionsprüfung ermittelt „Erneut prüfen“ Pfad und Version erneut. Beim nächsten App-Start werden beide neu geprüft.

Jede SBX-Abfrage hat ein Zeitlimit von fünf Sekunden und wird genau einmal ausgeführt. Fehler werden direkt mit
ihrem Fehlercode an die Oberfläche übergeben. Nach einem Listenfehler pausiert die automatische Aktualisierung.
„Erneut prüfen“ oder „Aktualisieren“ startet eine neue Abfrage. Nach erfolgreicher Abfrage wird wieder alle
30 Sekunden aktualisiert.

Die Herleitung der Mindestversion steht in [SBX-Kompatibilität](sbx-compatibility.md).
Die Rust-Tests prüfen die Versionserkennung mit den zentral hinterlegten Versionsausgaben.

## Aussagekraft

Die Tests prüfen die tatsächlichen React-Komponenten und Styles des aktuellen Arbeitsstands. Die Tauri-Antworten werden
ausschließlich im Browserkontext simuliert. Echte SBX-Befehle, Terminalstarts, Benutzereinstellungen und Zwischenablage
werden nicht verwendet.

Sie ersetzen keinen Funktionstest auf einem unterstützten Betriebssystem mit installierter SBX-CLI.
