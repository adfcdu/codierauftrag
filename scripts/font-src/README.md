# Font-Quelle (gepinnt)

`Roboto-var.ttf` = **Roboto [wdth,wght] Variable Font, Version 3.015; 2026**.

- Quelle: google/fonts, `ofl/roboto/Roboto[wdth,wght].ttf`
  (https://github.com/google/fonts/blob/main/ofl/roboto/Roboto%5Bwdth,wght%5D.ttf)
- SHA-256: `d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134`
- Lizenz: SIL OFL 1.1, siehe `OFL.txt` in diesem Ordner (Roboto Project Authors,
  kein Reserved Font Name — Subsetting/Einbettung erlaubt).
- Dieselbe Quelle/Version wie die bisherigen woff2-Statics in
  `client/public/fonts/` (metrisch identisch verifiziert: Advance-Widths und
  Glyphen-Outlines der wght=400-Instanz stimmen mit `Roboto-Regular.woff2`
  überein).

Die Datei wird committed, damit die Artefakte offline und reproduzierbar
regeneriert werden können:

```bash
python3 scripts/build-fonts.py build   # Artefakte neu erzeugen
python3 scripts/build-fonts.py check   # committete Artefakte gegen Quelle + Gate prüfen
```

Voraussetzung: fontTools (mit brotli für woff2). Kein Netzwerkzugriff nötig.

---

## Matrix Sans Print SC (EIN-Anzeige als SVG-Pfade)

`MatrixSansPrintSC-Regular.woff2` = **Matrix Sans Print SC Regular, Version 1.800**.

- Quelle: https://github.com/FriedOrange/MatrixSans
- Lizenz: SIL OFL 1.1, siehe `MatrixSansPrint-OFL.txt` in diesem Ordner
  (The Matrix Sans Project Authors, kein Reserved Font Name).
- Verwendung: Die EIN-Anzeige im Formular rendert seit dem SVG-Umbau als
  Pfade statt als Font-Text (Hinting-Artefakte des Font-Rasterizers je nach
  Browser/Zoom). Die Glyphen-Outlines werden daraus offline extrahiert:

```bash
python3 scripts/build-ein-glyphs.py         # client/src/generated/einGlyphs.ts neu erzeugen
python3 scripts/build-ein-glyphs.py --check # committetes Modul gegen Quelle prüfen
```

- Die woff2 liegt bewusst NICHT mehr in `client/public/fonts/` — sie wird zur
  Laufzeit nicht mehr ausgeliefert (kein @font-face mehr), nur noch als
  Generator-Quelle gebraucht.
