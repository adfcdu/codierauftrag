# ADFC Codierauftrag

Web-Formular für die ADFC-Fahrradcodierung: Besucher*innen geben Eigentümer- und
Fahrraddaten ein, die Anwendung löst Ort und Straße gegen das ADFC-Straßen-Code-
Verzeichnis auf, setzt die persönliche Codier-Nummer (EIN) zusammen und erzeugt den Codierauftrag als PDF — **vollständig im Browser der Besucher*in**.

Das gesamte System ist um ein
Leitprinzip gebaut: **Privacy by Design — personenbezogene Daten verlassen den
Browser nie.** Der Server sieht genau zwei Zeichenketten: den getippten Ort und die
getippte Straße.

Die Oberfläche ist rein deutsch (dies ist ein deutschsprachiges Produkt); die
Codebasis ist englischsprachig.

**Herkunft:** Diese Anwendung wurde von einer KI auf Grundlage einer SPEC erstellt.
Die Ideen und das Produktkonzept — Formular, EIN, PDF-Auftrag, die Semantik der
Ort-/Straßen-Auflösung — stammen aus einem bestehenden PHP-Projekt; alle Funktionen
wurden jedoch komplett neu implementiert, ohne übernommenen Code.

---

## Inhaltsverzeichnis

- [Was die Anwendung tut](#was-die-anwendung-tut)
- [Architektur](#architektur)
- [Datenschutz von Anfang an](#datenschutz-von-anfang-an)
- [Sicherheitspraktiken](#sicherheitspraktiken)
- [Modernes Client-Design](#modernes-client-design)
- [Der PDF-Auftrag](#der-pdf-auftrag)
- [Server-API](#server-api)
- [Konfiguration](#konfiguration)
- [Designprinzipien](#designprinzipien)
- [Tests](#tests)
- [Deployment](#deployment)
- [Lokale Entwicklung](#lokale-entwicklung)
- [Repository-Struktur](#repository-struktur)
- [Nicht-Ziele](#nicht-ziele)

---

## Was die Anwendung tut

Vor dem Codierungstermin beim örtlichen ADFC-Kreisverband füllt die Kundin/der
Kunde dieses Formular aus:

1. **Eigentümer*in und Adresse** — Vor- und Nachname, Mitgliedschaft, Ort, Straße,
   Hausnummer.
2. **Fahrrad oder Anhänger** — Marke, Modell, Farbe, Typ, Rahmennummern (mit
   Position; bis zu fünf Zeilen, über das **+**-Symbol erweiterbar und je Zeile
   ab der zweiten mit **−** wieder entfernbar), Gänge, E-Bike/Akku, Carbon-Rahmen.
   Der Abschnitt lässt sich über das **+** am Abschnittsende auf bis zu **drei**
   Fahrräder/Anhänger erweitern (das **−** entfernt Abschnitte ab dem zweiten
   wieder) — jeder Eintrag bekommt einen eigenen „Fahrrad/Anhänger“-Abschnitt
   mit eigenen Toggles und eigenen Rahmennummern, die Eigentümer-Daten bleiben
   gemeinsam. Der **Anhänger-Toggle** ist unabhängig vom Radtyp: bei aktiviertem
   Toggle werden die Fahrrad-Felder (Radtyp, Rahmenform, Schaltung, Gänge,
   Carbon-Rahmen, Pedelec/E-Bike, Akku) ausgeblendet — die Einträge bleiben
   dabei erhalten, ein versehentliches Klicken ist durch erneutes Klicken
   umkehrbar — und der eigene Anhänger-Pfad (Preis, PDF) gegriffen. Verarbeitet
   werden die ausgeblendeten Werte nicht mehr: `readForm` maskiert sie ab dem
   Snapshot je Eintrag (`maskTrailerIrrelevantFields` in
   `client/src/values.ts`), sodass Preis, PDF, QR-Code, EIN und Fehler-Mail sie
   nicht sehen.

Während der Eingabe löst das Formular **Ort** und **Straße** im Hintergrund gegen
das ADFC-Straßen-Code-Verzeichnis (den ADFC-„Code-Server“) auf und setzt die **EIN**
(Codier-Nummer) zusammen — die Nummer, die beim Codierungstermin am Rad angebracht
wird:

```
DU00 01356 006 FÖ 26
│││  │     │   ││  └─ Jahr der Codierung (2-stellig, falls INKLUSIVE_JAHR)
│││  │     │   │└─ Initialen der Eigentümer*in (Anzeige == Barcode-Inhalt; Umlaute roh nur in Modus A)
│││  │     │└─ Hausnummer mod 1000, mit Nullen aufgefüllt ('?' falls nicht auswertbar)
│││  └─ Straßen-Code aus der ADFC-Straßendatenbank
││└─ Unterkennzahl der Stadt im Kreis ('-' für Berlin/Hamburg)
│└─ Kfz-Kennzeichen des (Land-)Kreises (DU = Duisburg)
```

Die EIN ist bewusst so aufgebaut, dass sie jede Person am Rad ablesen kann — es
gibt **keine zentrale Registrierung**, die Codes Eigentümer*innen zuordnet. Weder
diese Anwendung noch die ADFC-Code-Server speichern EINs.

Die EIN-Vorschau im Formular (silberner Gravur-Streifen im Orangen Sticker)
rendert die Punktmatrix-Schrift **nicht als Webfont**, sondern als SVG-Pfade:
`client/src/form/einSvg.ts` setzt die Glyphen-Outlines aus
`client/src/generated/einGlyphs.ts` (generiert via
`scripts/build-ein-glyphs.py` aus der Matrix-Sans-Print in
`scripts/font-src/`). Hintergrund: Browser-Rasterizer hinteten die feinen
Punktzwischenräume je nach Engine/Zoom unterschiedlich (weißer Strich in
Firefox, ungleichmäßige Punktreihen in Chromium) — Pfade umgehen das
vollständig. Die viewBox ist vertikal ein festes Band aus den Font-Metriken
(`EIN_BAND_TOP`/`EIN_BAND_BOTTOM`), damit die Grundzeichen zentriert stehen
und Umlaut-Punkte oben in das Band ragen. Das Layout des ganzen Stickers
(`.ein-box` in `coding.css`) ist an einem Foto des orangefarbenen
Original-Aufklebers („Überkleben“-Etikett) vermessen — per Derotation und
**planaren Subpixel-Kantenfits** (Details in `font-unifizierung-notizen.md`,
Nachtrag 5; die ältere perspektivische Zylinder-Entrollung eines
Silber-Fotos, Nachtrag 4, ergab ein abweichendes Layout und ist überholt):
festes Seitenverhältnis (`--ein-aspect`, ≈ 3,1 — auf Nutzer-Wunsch flacher
als das Foto-Maß ≈ 2,6, mit verkleinertem Logo; Details Nachtrag 5c/5e),
alle Elemente (Logo, Claim, Silberfeld, URL) absolut in Prozent
positioniert — die Proportionen skalieren so als Objekt mit der Box-Breite,
der Code füllt wie im Original fast die ganze Feldbreite.

Ein Klick auf **„Codierauftrag herunterladen“** erzeugt den Auftrag: ein
A4-Dokument in zwei Ausfertigungen („Ausfertigung ADFC“ / „Ausfertigung
Kundin/Kunde“, konfigurierbar als einzelnes Blatt) mit dem vollständigen
Datensatz, der EIN mit 1-D-Barcode (Code128/Code39/Code39ext), einem QR-Code,
der das Formular mit allen Werten erneut lädt, der Eigentumserklärung, der gedruckten Einwilligung zur Aufbewahrung, dem Gebührenblock (inkl. optionaler
Umsatzsteuer), den Zahlungs- und Prüf-Kästchen (Ausweis, Mitgliedsausweis bei
aktivem Mitglied-Toggle, Eigentumsnachweis per Config) sowie den
Unterschriftenlinien. Bei mehreren Fahrrädern/Anhängern enthält **ein** PDF ein
**Seitenpaar je Rad** (bzw. eine Seite je Rad bei „nur eine Seite“); die
Eigentümer-Daten und die EIN (persönliche Nummer, keine Rad-Komponente) sind
auf allen Seiten gleich, Gebührenblock und Carbon-Warnung gehören zum jeweiligen
Rad. Das PDF wird im Browser erzeugt und heruntergeladen — es wird nirgendwo
hochgeladen.

## Architektur

```
┌──────────────── Browser des Besuchers ────────────────┐
│ Vanilla-TS-Formular (Vite-Build, kein Framework)      │
│ • Validierung, EIN, Preis, QR-Encode/Decode           │
│ • jsPDF + bwip-js im LAZY-Chunk → PDF-Download        │
│ • alle Formularwerte verlassen den Browser nie        │
└──────┬────────────────────────────────────────────────┘
       │ fetch — nur drei Aufrufarten:
       │   GET /api/config      Vereinskonfiguration, keine Personendaten
       │   GET /api/streetcode  der getippte Ort + die Straße, sonst nichts
       │   GET statische Dateien  gehasht, immutable, brotli/gzip vorkomprimiert
┌──────▼────────────────────────────────────────────────┐
│ Fastify-Server (ein Node-Prozess)                     │
│ • TypeBox-validierte API, Security-Header,            │
│ • Rate-Limit, Single-Flight, Circuit Breaker          │
│ • SQLite-Cache (node:sqlite — keine nativen Deps)     │
│ • cheerio parst die ISO-8859-1-Seiten des Upstreams   │
│ • stellt den Client + HTML-Fehlerseite aus            │
└──────┬────────────────────────────────────────────────┘
       │ nur bei Cache-Miss — ISO-8859-1-Protokoll:
       │   POST name=<Ort>&str=<Straße>
       │   GET  ?ags=<AGS>;str=<Straße>
┌──────▼────────────────────────────────────────────────┐
│ ADFC-Code-Server (fa-technik-adfc.de, …)              │
│ Straßen-Code-Verzeichnis — der einzige Dritte         │
└───────────────────────────────────────────────────────┘
```

**Stack:** Durchgehend TypeScript (eine Sprache für Server und Client). Fastify +
`@sinclair/typebox` + `@fastify/static` auf dem Server; Vite + Vanilla-TS (kein
React, kein Vue) im Client; `node:sqlite` als Cache (in Node integriert — keine
nativen npm-Module); cheerio für die Upstream-HTML; jsPDF + `@bwip-js/browser`
für das PDF, lazy geladen per dynamischem `import()`: ein Warm-up bei der
ersten Formular-Interaktion, beim Antippen des Download-Buttons
(`pointerdown`) oder beim QR-Prefill lädt den Chunk im Hintergrund, spätestens
lädt der Klick auf „Codierauftrag herunterladen“ ihn nach. Die exakten Versionen stehen in `package.json` und werden über
die Lockfile/Dependabot gepflegt.

### Auflösungspfad (GET /api/streetcode)

Die gemessene Upstream-Latenz beträgt **4–14 Sekunden pro Anfrage** — der gesamte
Server ist darauf gebaut, Upstream-Aufrufe selten zu machen:

| Situation | Verhalten |
|---|---|
| Frischer Cache-Treffer (im Frische-Fenster, `CACHE_MAX_AGE_DAYS`) | Antwort direkt aus SQLite in &lt; 20 ms (Budget), null Upstream-Aufrufe |
| Abgelaufener Cache-Treffer (außerhalb des Frische-Fensters) | **Stale-while-revalidate**: die veraltete Antwort geht sofort raus (`stale: true`), der Upstream-Aufruf revalidiert im Hintergrund (gleiche Single-Flight-, Breaker- und Budget-Regeln) und frischert die Cache-Zeile — die 4–14 s Upstream-Latenz blockiert nie. Nur vollständige Antworten nehmen den Fast-Path (angefragte Straße ohne stale-Zeile → normaler Kaltabruf); stale Straßen-Kandidatenlisten werden nie ausgeliefert |
| Gleiche Suche erneut, andere Schreibweise | eine Cache-Zeile — Schlüssel werden getrimmt, Whitespace zusammengezogen, casefoldet und `ß`→`ss` gefaltet (`fold()`) |
| N gleichzeitige identische Suchen | **ein** Upstream-Aufruf — Single-Flight `Map<key, Promise>` dedupliziert |
| Ort bereits aufgelöst (AGS bekannt) | GET-Follow-up nur für die Straße — eine Kalt-Suche (Ort+Straße) kostet genau **einen** Round-Trip |
| Upstream ausgefallen | veralteter Cache-Treffer wird mit `stale: true` ausgeliefert (kein Cache-Schreiben) — **unbegrenzt oft**, bei jedem Fehlschlag; nach `BREAKER_FAILURE_THRESHOLD` aufeinanderfolgenden Fehlern überspringt ein Circuit Breaker den Upstream für die in `BREAKER_COOLDOWN_MS` konfigurierte Cool-off-Phase |
| Alles schlägt fehl | 502 `upstream_unavailable` |

Die **Stale-Fallback-Garantie** ist eine bewusst eingebaute Invariante: Selbst wenn
der ADFC-Server nicht erreichbar ist, lösen sich bereits gesehene Orte/Straßen
weiter auf (die Purge-Alter liegen per Guard-Validierung strikt über dem
Frische-Fenster — Konfigurationen, die das verletzen, starten nicht).

## Datenschutz von Anfang an

Das ist der Kern des Projekts. Diese Fakten sind die Grundlage der mitgelieferten
Datenschutzerklärung
([`client/public/impressum_datenschutz.html`](client/public/impressum_datenschutz.html)):

**Was niemals einen Server erreicht** — alle Formularwerte (Name, Anschrift mit
Hausnummer, Fahrraddaten inkl. Rahmennummern), die EIN und das PDF werden
ausschließlich im Browser der Besucher*in verarbeitet:

- Das Formular-Element hat **kein `action`, kein `method`** — es kann gar nichts
  übertragen werden.
- Die einzigen Netzwerkaufrufe des Clients sind `GET /api/config`,
  `GET /api/streetcode?…` und statische Dateien — allesamt an denselben Ursprung:
  Der Browser kontaktiert selbst niemanden außer diesem Server. Keine Cookies, kein
  `localStorage`/`sessionStorage`/`indexedDB`, kein Tracking. (Eine
  Drittbeteiligung gibt es dennoch — serverseitig: Bei einem Cache-Miss fragt dieser
  Server im Namen der Besucher*in den Code-Server des ADFC-Bundesverbands ab, mit
  nichts als Ort und Straße; Details im Block „Was an den Dritten geht“ unten.)
- Das PDF entsteht im Browser und landet direkt im Download-Ordner.
- Der QR-Code auf dem PDF (für das erneute Aufrufen des Formulars ohne Neuetippen)
  kodiert alle Formularwerte im **URL-Fragment** (`#v=…`) — Browser übertragen
  Fragmente nie, auch das Scannen des QR-Codes sendet keine Daten über das Netz.
  Die Rahmennummer-Zeilen stehen als wiederholte `rahmenNr`/`nrPos`-Parameter-
  Paare im Fragment (beide Werte je Zeile, auch leere — so bleiben die Paare
  positionsweise zugeordnet); ältere Links mit genau einem Paar dekodieren zu
  einer Zeile. Bei mehreren Fahrrädern/Anhängern bleiben Eigentümer-Felder und
  das erste Rad auf den flachen Parameternamen (ältere App-Versionen lesen sie
  weiter), jedes weitere Rad bekommt den indizierten Präfix `b{i}_`
  (`b1_marke`, `b1_rahmenNr`, …, maximal `MAX_BIKES` = 3). (Für die
  Kompatibilität mit älteren URLs versteht der Decoder
  zusätzlich Query-Parameter-URLs; ein altes `typ=Anhänger` wird auf den
  Anhänger-Toggle gemappt. Bei aktiviertem Anhänger-Toggle kodiert der QR-Code
  die ausgeblendeten Fahrrad-Felder nicht mit — sie sind ab `readForm`
  maskiert, siehe oben.)

**Was diesen Server erreicht** — genau die getippten Ort- und Straße-Zeichenketten
(je max. 100 Zeichen; bei Follow-ups zusätzlich der öffentliche AGS-Schlüssel) und
— nur im RAM — die Besucher-IP für das Minuten-Fenster des Rate-Limits.

**Was der Server speichert** — eine SQLite-Datei mit drei Tabellen
(`city_lookup`, `street_lookup`, `upstream_budget`): gefaltete Ort-/Straße-Schlüssel
und die aufgelösten Codes, plus ein Tageszähler für echte Upstream-Aufrufe
(`day`, `count` — ein Aggregat, kein Bezug zu einer Person). Keine Namen, keine
Hausnummern, keine IPs, keine EINs. Aufbewahrung zeitlich begrenzt über die
Purge-Regler der `.env` (`CACHE_TYPO_DAYS` für Varianten-Zeilen,
`CACHE_PURGE_MAX_AGE_DAYS` für kanonische und Listen-Zeilen; der Tageszähler hält
7 Tage), erzwungen durch Purge beim Start + Intervall-Timer.

**Was der Server protokolliert** — nur JSON-Zeilen mit festen Feldern
(`{ts, lvl, msg, state, status, durMs, upstream}`); das Upstream-Feld ist ein URL-
*Index*, nie die URL mit Parametern. Nie protokolliert: Query-Parameter, die
gesuchten Zeichenketten, IPs, User-Agents, Formulardaten.

**Was an den Dritten geht** — der ADFC-Code-Server (`fa-technik-adfc.de`, betrieben
vom Fachausschuss Technik des ADFC-Bundesverbands) erhält nur die Ort- und
Straße-Zeichenketten (ISO-8859-1-kodiert, gemäß Upstream-Protokoll) und die IP des
VPS — nie Name, Hausnummer oder Fahrraddaten der Besucher*in. Die Aufruffrequenz
wird durch Cache, Single-Flight, Debounce und Circuit Breaker minimiert. Keine
Cookies, keine Session. Serverstandort Deutschland, verifiziert — keine
Drittlandübermittlung.

**Betriebliche Datenschutz-Eigenschaften** — überhaupt keine Cookies, damit auch
kein Consent-Banner. Die gedruckte Einwilligung zur Aufbewahrung (10 Jahre, § 257
HGB / § 147 AO) steht auf dem PDF selbst, zusammen mit der Eigentumserklärung — ein
Offline-Prozess des örtlichen Kreisverbands.

## Sicherheitspraktiken

- **Strenge CSP** auf jeder Antwort: `default-src 'self'; img-src 'self' data:;
  style-src 'self'; script-src 'self'` — plus `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`. Keine Inline-Scripts und
  kein Inline-Styling (alles Styling in `coding.css`; Größen-Klassen statt Inline-
  Styles — abgesichert durch Tests gegen den echten Server, da der Vite-Dev-Server
  keine CSP sendet).
- **Vollständig selbst gehostete Assets** — keine CDNs, keine externen Fonts, kein
  Tracking. Die gebaute Seite lädt genau ein Same-Origin-Modul-Script. Fonts liegen
  als WOFF2-Subsets bei (variable Roboto, wght 100–900: latin ~51 kB immer,
  greek-cyrillic ~59 kB nur bei Bedarf via `unicode-range`; Lizenztexte in
  `client/public/fonts/`, Subset-Ranges im CSS-Kommentar von `coding.css`).
  Das PDF bettet dieselbe Familie als statische TTF-Subsets ein (lazy erst
  beim Download, ~88 kB pro Schnitt, per Brotli halbiert ausgeliefert).
- **Eingabevalidierung auf jeder Ebene**: TypeBox-Schemata auf der API; ein
  Fail-Fast-Startup-Guard für `.env` (siehe unten); realistische `maxlength`-Grenzen
  auf jedem Feld; überall sichere DOM-APIs — **kein `innerHTML` mit Nutzerdaten** im
  Client.
- **Rate-Limiting** (In-Memory-Fixed-Window pro IP über zwei Fenster,
  `RATE_LIMIT_PER_MINUTE` und `RATE_LIMIT_PER_HOUR`; `0` = aus), ein
  **persistiertes Tagesbudget** für echte Upstream-Aufrufe
  (`UPSTREAM_BUDGET_PER_DAY` — überlebt Neustarts, Cache-Treffer zählen nicht) und
  ein **Circuit Breaker** schützen den 4–14 s langsamen Upstream vor Missbrauch.
- **Kleine Angriffsfläche per Konstruktion**: keine Konten, keine Sessions, keine
  Cookies, kein serverseitiges Formular-Handling, kein Datei-Upload. Die
  PDF-Erzeugung läuft im Browser der Besucher*in — ein feindseliger Input kann
  schlimmstenfalls den eigenen Tab der angreifenden Person betreffen.
- **Supply Chain**: `npm audit`-Befunde werden über `overrides` in
  `package.json` auf gepatchte Versionen gepinnt (glob, minimatch, parse5-
  Familie). Verbleibende Befunde sitzen in der dom-Familie von cheerio
  (css-what, domutils, htmlparser2 u. a.) und sind upstream-seitig derzeit
  nicht kompatibel patchbar — cheerio-select@2.1.0 pinnt css-select@5 und
  importiert eine in css-select@7 entfernte API; das Risiko ist begründet
  akzeptiert, denn geparst wird ausschließlich HTML vom festen ADFC-Upstream
  mit festen Selektoren (kein Nutzer-HTML). jsPDF wurde für die
  Injection-/ReDoS-Fixes auf die aktuelle Hauptversion migriert; die genutzte
  API-Oberfläche berührt keine der angreifbaren Pfade — kein `doc.html`, keine
  AcroForms, nur selbst gerenderte Data-URLs als Bilder); Dependabot für npm,
  das Docker-Basisimage und GitHub Actions — jede Änderung läuft durch die
  komplette Suite in CI.
- **Container-Härtung**: mehrstufiger Build, Non-Root-Benutzer (feste uid/gid
  1000), `HEALTHCHECK` auf `/healthz`, Port nur auf `127.0.0.1` veröffentlicht —
  von außen ist die Anwendung ausschließlich über den vorhandenen 
  Reverse-Proxy erreichbar (TLS-Terminierung, Weiterleitung an den Container).

## Modernes Client-Design

Das Formular ist Vanilla TypeScript, gebaut mit Vite — bewusst kein UI-Framework
für ein einseitiges Formular. Es ist vollständig reaktiv:

- **Kein Submit, kein „Überprüfen“-Button.** Die Validierung läuft live beim
  Tippen; Meldungen folgen dem Touched/Eager-Muster (erscheinen nach dem ersten
  Blur oder einer Listenauswahl, danach sofort bei jedem Tastendruck neu — der
  Fehler verschwindet in dem Moment, in dem er behoben ist). Ein leeres Formular
  zeigt nichts.
- **Auflösung des Straßen-Codes im Hintergrund**: 800 ms Debounce nach der letzten
  Eingabe (sofort bei Blur/Datalist-Auswahl), mit Dirty-Tracking — ein
  unveränderter Wert löst nie eine neue Abfrage aus. Während einer 4–14 s
  laufenden Upstream-Suche zeigt das Feld einen Busy-Spinner und **keine voreilige
  Fehlermeldung** — die Person tippt unterdessen weiter.
- **„Codierauftrag herunterladen“-Gating live berechnet** bei jedem Input — die Schaltfläche wird
  erst frei, wenn die EIN vollständig, Ort+Straße aufgelöst und keine
  Validierungsfehler vorhanden sind. Ein ungültiges PDF ist unmöglich zu erzeugen.
- **QR-Neuladen mit Auto-Resolve**: Das Öffnen einer PDF-QR-URL füllt das gesamte
  Formular beim Laden vor, validiert es, füllt die EIN-Box und aktiviert die
  Schaltfläche — ganz ohne Klicks.
- **Mehrere Rahmennummern**: Der Rahmennummer-Block besteht aus bis zu fünf
  dynamischen Zeilen „Rahmennummer | Position Rahmennummer“ — das **+** in der
  letzten Zeile fügt eine weitere hinzu (ab dem Limit deaktiviert), das **−**
  entfernt Zeilen ab der zweiten wieder. Die Zeilen sind `display:contents`-
  Wrapper, deren Zellen direkt im Formular-Grid liegen und mit den Spalten
  darüber fluchten. Im PDF erscheinen die ausgefüllten Zeilen in EINER
  gemeinsamen Vollbreiten-Box „Rahmennummer (Anbringung)“ unter den
  Fahrrad-Daten (Zeilenordnung dort: Marke/Modell/Farbe → Typ/Rahmenform/
  Schaltung → Rahmennummern): Die Nummern stehen als Fließtext
  hintereinander, mit „, “ getrennt, und brechen zwischen den Einträgen
  in die nächste Zeile um, wenn eine Zeile voll ist — die Box wächst pro
  umgebrochener Zeile nach unten (`pdfRahmennummerBox` in
  `client/src/pdf/pdf.ts`); ganz leere Zeilen werden weder gedruckt noch
  in den Fehlerbericht aufgenommen. Der Rechtstext im PDF bleibt bei seiner festen
  Position, solange die Datenboxen reichen, und rückt bei Bedarf mit
  (adaptive Position über `legalShift` in `client/src/pdf/pdf.ts`).
- **Mehrere Fahrräder/Anhänger**: Über das **+** in der Aktionszeile am
  Abschnittsende entstehen bis zu drei („MAX_BIKES“) eigenständige
  „Fahrrad/Anhänger“-Abschnitte — jeder mit eigener `h2.section-divider`-
  Überschrift, eigenen Toggles (Anhänger/Pedelec/Akku je Eintrag, Fahrrad und
  Anhänger können sich mischen) und eigenen Rahmennummer-Zeilen; das **−**
  entfernt Abschnitte ab dem zweiten wieder, der erste bleibt immer stehen.
  Die Abschnitte sind wie die Rahmennummer-Zeilen `display:contents`-Wrapper
  (`.bike-section`), deren Zellen direkt im Formular-Grid liegen; gelesen
  werden die Werte über `data-field` innerhalb des Abschnitts
  (`readForm` in `client/src/values.ts`). Im PDF erhält jedes Rad ein eigenes
  Seitenpaar (`buildPdf` in `client/src/pdf/pdf.ts`).
- **Live-Preiszeile** (``Codiergebühr: Fahrrad (Nadelmarkierung) + Akku (2 Sicherheitsetiketten): 7,50 € (Mitglied)``),
  deutsche Formatierung über `Intl.NumberFormat('de-DE')`, bei jeder relevanten
  Änderung neu berechnet. Bei mehreren Einträgen zeigt die Zeile die
  **Gesamtsumme** (``Codiergebühr gesamt: 45,00 € (3 Fahrräder/Anhänger, Nichtmitglied)``),
  der Gebührenblock im PDF dagegen je Seitenpaar die Gebühr des eigenen Rads
  (`computeBikePrice`/`pdfFeeLines` je `BikeEntry` in `client/src/values.ts`). Die Zeile nennt das Codierverfahren: Aluminium- und
  Stahlrahmen erhalten die konfigurierte Rahmen-Markierung (Nadelmarkierung
  und/oder Gravurmarkierung über `CODIER_NADELMARKIERUNG`/
  `CODIER_GRAVURMARKIERUNG`), Carbon-Rahmen und Akkus erhalten ausschließlich
  Sicherheitsetiketten (Klebecodierung, Anzahl über `ETIKETTEN_ANZAHL`,
  Standard 2). Ohne angebotene Klebecodierung (`CODIER_KLEBECODIERUNG=false`)
  ist „Akku codieren“ ausgeblendet, und ein angewählter Carbon-Rahmen führt
  statt zum Auftrag zur Fehlermeldung „Carbon-Rahmen können leider nicht
  codiert werden“ — ohne Preis, mit gesperrtem PDF-Download. Darunter steht als Zusatzinfo der Preis je weiterem
  Sicherheitsetikett („Jedes weitere Sicherheitsetikett: …“ — die Hälfte des
  Etikettengrundpreises, für den aktuellen Mitgliedsstatus); die Zeile
  erscheint nur, wenn tatsächlich Sicherheitsetiketten verwendet werden, also
  bei Carbon-Rahmen oder Akku (bei mehreren Einträgen genügt einer); die
  Etikett-Zusatzinfo bleibt der Seite vorbehalten. Bei Carbon-Rahmen steht
  über dem Gebührenblock der Ausfertigung ADFC zusätzlich in Rot „Achtung
  Carbon-Rahmen: Keine ‹Rahmen-Methode› anbringen“ (`carbonWarningText`, je
  Rad ausgewertet, Methodenname wie konfiguriert) — die Kundenausfertigung
  bleibt ohne diesen Hinweis.
- **Fehlerbericht per E-Mail**: Der Link „Fehler per E-Mail melden“ neben der
  Versionszeile entwirft eine E-Mail mit den Formulareingaben (Textfelder und
  Toggles, **ohne** Vor-/Nachname und Hausnummer; bei mehreren
  Fahrrädern/Anhängern ein Block „--- Fahrrad/Anhänger n ---“ je Eintrag), der Version und der Seiten-URL
  — ein reiner `mailto:`-Link, abgeschickt wird erst im Mailprogramm. Der
  Empfänger steht in `FEHLER_EMAIL_ADRESSE` (unabhängig von `ZEIGE_EMAIL` und
  `EMAIL_ADRESSE`); ohne den Schlüssel geht der Bericht an die Projektadresse
  `175566747+adfcdu@users.noreply.github.com`. `ZEIGE_FEHLER_EMAIL=false`
  blendet den Link aus (Standard: `true`).
- **Datalists** (natives `<input list>`) für Ort, Straße, Typ, Rahmenform, Schaltung
  und Position der Rahmennummer; die Auswahl eines Ort-Kandidaten übernimmt dessen
  AGS und löst die Straße neu auf; die Auswahl eines Straßen-Kandidaten fragt mit
  dem exakten kanonischen Namen erneut.
- **Modernes Feld-Styling**: eigene Toggle-Switches (44×24 px, die semantischen
  Checkboxen bleiben unangetastet), 40-Pixel-Eingabefelder mit 16-Pixel-Schrift
  (verhindert den iOS-Focus-Zoom), Fokus-Ringe, Hover-Zustände — CSP-kompatibles,
  reines CSS.
- **Selbstanpassendes Logo**: eine canvas-gemessene binäre Suche bricht lange
  Kreisverband-Namen in bis zu 3 ausbalancierte Zeilen um, statt sie
  wegzuschrumpfen.
- **Lazy-PDF-Chunk**: jsPDF + bwip-js laden per dynamischem `import()` — Warm-ups
  bei der ersten Formular-Interaktion, beim Antippen des Buttons (`pointerdown`),
  beim QR-Prefill und im Leerlauf auf guten Verbindungen ohne Data-Saver
  (`shouldWarmOnIdle` in `client/src/form/pdfWarmup.ts`) ziehen den Chunk im
  Hintergrund nach, spätestens der Klick auf „Codierauftrag herunterladen“.
  Das initiale Bundle enthält null PDF-Bytes (in CI geprüft durch
  `scripts/check-bundle.mjs`); die ungenutzten jsPDF-Optionals (html2canvas,
  DOMPurify, canvg) kürzt ein Build-Alias in `vite.config.ts` auf einen Stub weg.
  Der Warm-up lädt auch das ADFC-Logo vor, das die PDF-Erzeugung sonst seriell
  nachladen würde (`loadLogo` in `client/src/pdf/pdf.ts`).
- **Vorkomprimierte Assets**: `scripts/precompress.mjs` (Teil von `npm run
  build`) legt `.br`/`.gz`-Siblings neben die Text-Assets, der Server liefert
  sie per `preCompressed` aus — der ~596 kB-PDF-Chunk überträgt sich so als
  ~168 kB brotli statt roh.

## Der PDF-Auftrag

`client/src/pdf/pdf.ts` rendert das Auftragslayout in exakten Millimeter-Koordinaten
(A4 hochkant) — diese Implementierung ist die Referenz für das Dokument: Kopfband,
Ausfertigungs-Labels, EIN-Wertezeile
mit 1-D-Barcode und jsPDF-gezeichnetem Label, QR-Code mit Ruhezone und Rahmen,
Datenboxen, Eigentumserklärung, Aufbewahrungs-Einwilligung, Gebührenblock
(Betrag mit Mitgliedsstatus, Codierverfahren je Position, optionale
MwSt-Zeilen), Zahlungs-/Prüf-Kästchen (Ausweis, Mitgliedsausweis bei aktivem
Mitglied-Toggle, Eigentumsnachweis per Config), Unterschriftenlinien und ein
Version-/Footer-Band am Seitenende — dessen Unterkante denselben 10-mm-Rand
zur Seitenkante hält wie der obere Rand über dem QR-Code, die
Unterschriftenlinien mit unverändertem Abstand darüber. Der Gebührenrahmen
wächst mit den umbrochenen Zeilen; die Kästchen darunter rücken mit, damit
nichts überlappt. Die Rahmen des rechten Blocks (Prüf-, Gebühren- und
Zahlungs-Kästchen) sind kompakt gesetzt (geringere Zeilen- und Innenabstände).
Rechter Block und Rechtstext links beginnen auf beiden Ausfertigungen fix bei
179 mm — der Rechtstext auf gleicher Höhe wie die erste Box des Blocks
(Prüfrahmen bzw. Gebührenrahmen); ein langer Datenblock schiebt beide
gemeinsam nach unten. Die Carbon-Warnung steht vertikal mittig in der Lücke
zwischen Datenblock und Block.

Das PDF bettet **Roboto** ein (statische TTF-Subsets 400/700, Identity-H, lazy
erst beim Download geladen) statt der Base-14-Schrift Helvetica — es druckt
damit alle Zeichen, die das Formular annimmt (Latin Extended-A/B, Griechisch,
Kyrillisch, € …). Was nicht druckbar ist (CJK, Emoji, polytonisches
Griechisch), blockiert bereits die Formular-Validierung mit deutscher Meldung;
`client/src/generated/fontCoverage.ts` (generiert aus der Font-cmap via
`scripts/build-fonts.py`) ist dafür die einzige Wahrheit.

Barcode-Details:

- **EIN-Code (1-D-Barcode oder QR)**: `code128` / `code39` / `code39ext` via
  bwip-js (der `C39E+`-Konfigurations-Alias mappt auf `code39ext` + Prüfzeichen);
  mit `BARCODE_TYP=QR` ersetzt ein QR-Code die Balken — gleiche EIN als Inhalt,
  in Balkenhöhe über dem unveränderten EIN-Label. Standard ist
  `BARCODE_TYP=CODE128` mit `UMLAUTE_IM_BARCODE=true` (Modus A): Die deutsche
  Tastatur inklusive ÄÖÜäöüß bleibt roh erhalten (Umlaute via FNC4 kodiert bei
  `code128`, nativ als UTF-8 bei `qr`) — alles andere wird längenerhaltend
  transliteriert. Bei `code39`/`code39ext` und mit `UMLAUTE_IM_BARCODE=false`
  (Modus B) gilt die ASCII-Tastatur als Whitelist, also werden auch die Umlaute
  transliteriert (`ß→s`, `Ä→A`, `€→E`, Latin-Extended, vietnamesische
  Diakritika), sodass der Code nie länger als die EIN wird. Die EIN hat feste
  Länge (16 Zeichen: Kennz 2 + AGS 2 + Straße 5 + HNr 3 + Initialen 2 + Jahr 2);
  die Initialen sind immer genau zwei Zeichen (Anfangsbuchstabe Vorname +
  Nachname, `ß` bleibt `ß`). Barcode-Inhalt und EIN-Anzeige (PDF wie Formular)
  folgen derselben Modus-Regel und sind daher immer identisch — die frühere rote
  Warnzeile („manuell am Codiergerät eingeben“) ist entfallen.
- **QR-Code (Reload-URL)**: ECC-Level M mit 4-Modul-Ruhezone; ein dreistufiger
  Kapazitäts-Wächter hält die Erzeugung robust — überschreitet ein pathologischer
  Payload M, wird einmal mit ECC L erneut versucht (deckt alle realistischen Worst
  Cases bei den Feld-Maxlengths ab); schlägt auch das fehl, rendert die Seite
  **ohne** QR-Code und Hinweis, statt den Download scheitern zu lassen.
  Beim Öffnen eines Reload-Links werden Werte mit inzwischen nicht druckbaren
  Zeichen still verworfen (die Felder bleiben leer); alle Freitext-Eingaben
  werden NFC-normalisiert, damit Formular, QR-Reload, EIN und PDF dieselben
  Codepoints verarbeiten.

## Server-API

| Endpunkt | Zweck |
|---|---|
| `GET /api/streetcode?city&street[&ags]` | Ort/Straße → Codes. Zustände: `single`, `street_candidates`, `city_candidates`, `not_found`, `upstream_unavailable` (502), `rate_limited` (429), `invalid_request` (400). Das optionale `ags` (8-stellig) überspringt die Ortsauflösung. Kandidatenlisten werden serverseitig deterministisch sortiert — die Reihenfolge ist Teil des API-Vertrags. |
| `GET /api/config` | eingefrorene, validierte öffentliche Teilmenge der `.env` (Preise, Schalter, Kontaktdaten, Barcode-Einstellungen, `zeitzone`, `version`) — einmal beim Start gebaut; der Client sieht nie rohe Umgebungsvariablen. |
| `GET /healthz` | Liveness-Sonde (`200 ok`) — Grundlage des Docker-Healthchecks. |
| alles andere | der gebaute Client aus `client/dist` (gehashte Assets immutable und brotli/gzip-vorkomprimiert, `index.html` no-cache); unbekannte Nicht-API-Pfade erhalten eine beim Start gerenderte deutsche HTML-Fehlerseite (404/500) mit Kontaktzeilen je Konfiguration. |

Alle Texte für Nutzer*innen sind deutsch und leben im Client; das JSON trägt nur
Zustände und Flags. Cache-Treffer, Stale-Antworten und Auflösungs-Flags
(`normalizedCity` / `normalizedStreet` für die ``geändert von „X“``-Meldungen) sind
Teil der Antwort-Semantik.

## Konfiguration

Eine einzige `.env`-Datei ist die komplette Konfigurationsoberfläche (Docker
`env_file`; Vorlage in [`.env.example`](.env.example) — jeder Schlüssel ist dort
kommentiert). Sie umfasst das Erscheinungsbild der
Instanz (Kreisverband, Logo-Text, URLs, Hinweis-Banner, Kontakt-Schalter), das Gebührensystem
(Mitglieder-/Nichtmitglieder-Preise, Anhänger- und Akku-Zuschläge, Anzahl der
Sicherheitsetiketten im Grundpreis, Umsatzsteuer),
PDF-Optionen (eine vs. zwei Ausfertigungen, Bar-/Kartenzahlung), die
Codier-Methoden (`CODIER_NADELMARKIERUNG`/`CODIER_GRAVURMARKIERUNG` — Verfahrens-Text
für Aluminium-/Stahlrahmen, mindestens eine muss aktiv sein;
`CODIER_KLEBECODIERUNG` — schaltet Carbon-Rahmen und Akku-Codierung frei),
Carbon-Rahmen
(`ZEIGE_CARBONRAHMEN` — Feld, Preisberechnung und PDF-Zeile gemeinsam), Barcode-Typ und
Jahr-in-der-EIN sowie die Infrastruktur: Port, `TZ` (IANA-Zeitzone — validiert; sie
bestimmt das EIN-Jahr und den PDF-Zeitstempel, *nie* die Browser-Zone der
Besucher*in), Upstream-URLs, Cache-Regler, Circuit-Breaker
(`BREAKER_FAILURE_THRESHOLD`, `BREAKER_COOLDOWN_MS`), Rate-Limit.

`server/src/config/parseConfig.ts` ist ein **Fail-Fast-Startup-Guard**: jeder
Schlüssel wird validiert, **alle** Fehler werden zusammen gemeldet (auf Deutsch,
nach Schlüssel sortiert) und der Prozess beendet sich mit Exit-Code 1 — ein
defekter Container ist sofort in `docker logs` sichtbar. Warnungen (z. B.
`ZEIGE_UMSATZSTEUER=true` ohne Preise) sind bewusst nicht fatal: Der Guard fährt
einen Container wegen einer Warnung nie herunter — er schafft stattdessen
Sichtbarkeit in `docker logs`. Quer-Regeln werden erzwungen (Kontaktdaten nur
erforderlich, wenn ihr Schalter an ist; alle sechs Preise nur gemeinsam;
Cache-Purge-Alter müssen strikt über dem Frische-Fenster liegen — sonst würde der
Stale-Fallback zerstört). Konfigurationsänderungen sind eine reine
`.env`-Bearbeitung + Container-Neustart — kein Rebuild.

## Deployment

Ein Container auf dem vorhandenen VPS des Kreisverbands, hinter dem vorhandenen
Reverse-Proxy (TLS-Terminierung); Updates sind immer ein neues Image:

- `Dockerfile`: mehrstufiger Build auf dem gepinnten `node:<minor>-slim`
  Basisimage, Non-Root-Benutzer,
  `HEALTHCHECK`; das SQLite-Volume (`./data:/data`) ist **zwingend** — ohne es
  würde jedes Release den Cache und mit ihm die Stale-Fallback-Garantie löschen.
  Einmalig: `mkdir -p data && chown -R 1000:1000 data`.
- `compose.yaml`: nur `127.0.0.1:8080:8080`; der Reverse-Proxy leitet per
  `reverse_proxy 127.0.0.1:8080` an den Container weiter.
- **CI** (`.github/workflows/ci.yml`): Push/PR → `npm ci` → Lint (eslint + tsc für
  Server *und* Client) → alle Tests → Build mit Bundle-Check → Docker-Image-Build.
  Ein Tag `vX.Y.Z` baut und pusht zusätzlich `linux/amd64` nach GHCR
  (`ghcr.io/adfcdu/codierauftrag`), und **der Tag ist die Version**: er wird als
  `__APP_VERSION__` eingebrannt und erscheint im PDF-Footer, in der Versionszeile
  der Seite und als `v=` in jeder generierten QR-URL.
- **Dependabot**: wöchentlich für npm, das Docker-Basisimage und Actions.
- **Kein externer Cron**: der Cache-Purge läuft beim Start + per Intervall-Timer
  innerhalb der Anwendung.

## Lokale Entwicklung

Benötigt wird genau die im `engines`-Feld (`package.json`) gepinnte Node-Version
— inklusive des Minors (Begründung siehe oben).

**Für IDE- und Agent-Shells (wichtig):** Erbt die Shell ein `LD_LIBRARY_PATH`,
das auf das gebündelte `libstdc++` einer IDE zeigt (z. B.
`~/.vscode-oss/extensions/*/bin/_internal`), startet **kein** Node mehr — jeder
Aufruf bricht still mit `version 'GLIBCXX_3.4.30' not found` ab, oft ohne
sichtbare Ausgabe. Das betrifft **jeden** Node-Aufruf: `npm ci`, `npm test`,
`npm run lint`, `npm run build` und den Serverstart. Abhilfe: die Variable für
den Aufruf entfernen.

```bash
env -u LD_LIBRARY_PATH -u LD_PRELOAD npm test
# oder kurz (leerer Wert genügt, mit System-libstdc++ funktioniert Node damit):
LD_LIBRARY_PATH= npm test
```

In einer normalen Terminal-Shell ohne dieses Erbe kann das Präfix entfallen.

```bash
# Setup und Checks (in IDE-/Agent-Shells mit dem Präfix von oben):
npm ci            # Installation (~3 s)
npm test          # komplette Test-Suite (rund 30 s)
npm run lint      # eslint + tsc --noEmit (Server + Client)
npm run build     # tsc + vite build + Bundle-Check + Precompress (.br/.gz für statische Assets)

# den echten Server lokal starten:
mkdir -p data
[ -f .env ] || sed 's|CACHE_DB_PATH=/data/|CACHE_DB_PATH=./data/|' .env.example > .env
# → .env nur anlegen, wenn nicht vorhanden; eine bestehende .env nicht überschreiben,
#   sondern an die eigene Instanz anpassen (KREIS_VERBAND, Preise, Kontakt …).

npm run build
( setsid env -u LD_LIBRARY_PATH -u LD_PRELOAD node --env-file=.env dist/app.js \
  </dev/null > data/server.log 2>&1 & )
ss -ltnp | grep 8080 | grep -oP 'pid=\K[0-9]+' | head -1 > data/server.pid
# → http://localhost:8080  (kalte Suchen treffen den echten ADFC-Upstream: 4–14 s, dann Cache)

# Start verifizieren: `tail -1 data/server.log` muss frisch `listening` zeigen
# (nicht `listen-failed`), und `ss -ltnp | grep 8080` muss dieselbe PID nennen
# wie data/server.pid.

# den Server wieder stoppen — nur per exakter PID, nie per Muster:
kill "$(cat data/server.pid)"
```

Stolperfallen, die man kennen sollte:

- **Nach jedem Build den Server neu starten** — Vite leert `client/dist/` und der
  laufende Static-Server hält veraltete Referenzen (die Seite lädt ihre Chunks dann
  stillschweigend nicht). Per `data/server.pid` beenden, nie per Muster.
- **Jeden Restart verifizieren** — schlägt er still fehl (Port 8080 hält ein
  alter, nicht in der PID-Datei erfasster Prozess), antwortet `/healthz` weiter
  vom alten Server, und CSS-Änderungen rendern sogar durch; nur das Log sagt die
  Wahrheit: `tail -1 data/server.log` muss frisch `listening` zeigen (nicht
  `listen-failed`), und `ss -ltnp | grep 8080` muss dieselbe PID nennen wie
  `data/server.pid`. Sonst den Port-Halter per exakter PID beenden und neu starten.
- **Die Subshell-Doppelgabelung beim Start ist Absicht** — ein plaines
  `nohup node … &` blockiert aufrufende Werkzeuge (die warten auf die
  Prozessgruppe, bis in einen Timeout laufen); `setsid` detacht in eine eigene
  Session, `</dev/null` trennt stdin, und die umschließende Subshell beendet sich
  sofort statt die Detach-Session auszuhalten. Weil `setsid` forkt, wäre `$!`
  die PID des Wrappers — deshalb die Listener-PID per `ss` in
  `data/server.pid` schreiben und nicht per `$!`.
- **Gegen diesen Server testen, nicht nur gegen Vite dev** — nur der echte Server
  sendet die CSP; Inline-Style-Verstöße sind in dev unsichtbar.
- Das Formular wird zur Laufzeit per JS gebaut; der Seitenquelltext zeigt nur die
  Hülle.

## Repository-Struktur

```
codierauftrag/
├─ server/src/
│  ├─ config/parseConfig.ts     # .env-Startup-Guard (fail-fast, deutsche Fehler)
│  ├─ services/                 # Upstream (Parsen+Transport+Breaker), Cache (SQLite),
│  │                            # budget (persistiertes Tagesbudget), fold
│  │                            # (Schlüssel-Normalisierung), rateLimit, logger
│  ├─ routes/                   # /api/streetcode, /api/config
│  ├─ errorPage.ts              # beim Start gerenderte deutsche HTML-Fehlerseite
│  └─ app.ts                    # Fastify-Bootstrap: Guard → Cache → Routen → listen
├─ server/test/                 # Unit-/Integrationstests + Fixtures (14 Upstream-Mitschnitte,
│                               # ~30 Env-Fixtures, 11 PDF-Fixtures)
├─ client/
│  ├─ src/                      # values, ein, qr, form/-Wiring, main-Bootstrap
│  ├─ src/pdf/                  # LAZY-Chunk: pdf.ts Auftragslayout + barcodes.ts
│  └─ public/                   # coding.css, Bilder, impressum_datenschutz.html
├─ Dockerfile / compose.yaml / .env.example
└─ .github/                     # ci.yml (Test → Build → Image → GHCR), dependabot.yml
```

Die mitgelieferte Datenschutzerklärung
([`client/public/impressum_datenschutz.html`](client/public/impressum_datenschutz.html))
wurde aus den im Abschnitt [Datenschutz von Anfang an](#datenschutz-von-anfang-an)
dokumentierten Fakten geschrieben.

## Nicht-Ziele

Keine Konten, keine Sessions, keine Cookies, keine serverseitige Speicherung von
Formulardaten, kein Tracking, keine externen CDNs/Fonts, kein Zweitdienst
(Redis/Postgres), kein i18n (nur Deutsch), kein Dark Mode. Alles, was
personenbezogene Daten auf einen Server bringen würde, ist bewusst außerhalb des
Projekts.
