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
