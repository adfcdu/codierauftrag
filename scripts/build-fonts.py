#!/usr/bin/env python3
"""Font pipeline for the codierauftrag app (Roboto unification, phase 1).

Source: scripts/font-src/Roboto-var.ttf — Roboto [wdth,wght] variable font,
version 3.015; 2026, google/fonts (ofl/roboto), SIL OFL 1.1. Pinned by the
committed file (sha256 in scripts/font-src/README.md). No network access.

Artifacts (all committed):
  client/public/fonts/Roboto-var-latin.woff2           variable wght 100-900, LATIN ranges, hinted
  client/public/fonts/Roboto-var-greek-cyrillic.woff2  variable wght 100-900, GREEK+CYRILLIC, hinted
  client/public/fonts/Roboto-Regular.subset.ttf        static wght=400, UNION range, unhinted (jsPDF)
  client/public/fonts/Roboto-Bold.subset.ttf           static wght=700, UNION range, unhinted (jsPDF)
  client/src/generated/fontCoverage.ts                 printable codepoint ranges (generated)

Hinting policy: web woff2 keep hinting (parity with the previous static subsets,
browser rendering); PDF TTFs unhinted (jsPDF renders vectors, hinting is dead weight).

The printable set (coverage) is derived from the SOURCE cmap intersected with the
UNION range — range endpoints alone do not guarantee glyph coverage (e.g. U+052F
is inside the Cyrillic block but missing from Roboto). The gate below verifies
that every artifact's cmap matches its expected slice of the coverage exactly.

Usage:
  python3 scripts/build-fonts.py build   # regenerate all artifacts
  python3 scripts/build-fonts.py check   # verify committed artifacts + gate matrix

Requires: fontTools with brotli (woff2). Tested with fontTools 4.69.
"""

from __future__ import annotations

import io
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts' / 'font-src' / 'Roboto-var.ttf'
FONTS_DIR = ROOT / 'client' / 'public' / 'fonts'
COVERAGE_TS = ROOT / 'client' / 'src' / 'generated' / 'fontCoverage.ts'

# ── Unicode ranges ────────────────────────────────────────────────────────────
# LATIN = the range the previous static woff2 subsets already covered, plus
# U+2264 (≤): the subsetter's glyph closure pulls it into the artifacts anyway
# (verified by the gate), so it is listed explicitly instead of accidentally.
LATIN = [
    (0x0020, 0x007E), (0x00A0, 0x02FF), (0x1E00, 0x1EFF), (0x2000, 0x206F),
    (0x20A0, 0x20CF), (0x2122, 0x2122), (0x2212, 0x2212), (0x2248, 0x2248),
    (0x2260, 0x2260), (0x2264, 0x2264), (0x2265, 0x2265),
]
GREEK = [(0x0370, 0x03FF)]
CYRILLIC = [(0x0400, 0x052F)]
UNION = LATIN + GREEK + CYRILLIC

LAYOUT_FEATURES = ['kern', 'liga', 'clig', 'calt', 'ccmp', 'locl', 'mark', 'mkmk', 'rlig']

# ── Gate matrix (plan section 7.1) ────────────────────────────────────────────
# Required characters must be printable; expected-absent characters document the
# known limitations (blocked at form input in phase 5, changelog entry in phase 6).
REQUIRED = {
    'Deutsch': 'ÄÖÜäöüß',
    'WinAnsi-Extras': 'ŠšŽžŒœŸ€„“–—…',
    'Türkisch': 'ŞşĞğİıÇç',
    'Polnisch': 'ŁłŃńŚśŹźŻżĄąĘę',
    'Weitere EU': 'ČčĚěŘřŮůŐőŰűĐđĀāĒēĪīŪūĽľ',
    'Capital sharp s': 'ẞ',
    'Griechisch (monotonisch)': 'ΑΒΓΔαβγδάέήίόύώ',
    'Kyrillisch': 'АБВГДЖЗИІабвгджзиі',
}
EXPECTED_ABSENT = {
    'polytonisches Griechisch U+1F00': 'ἀ',
    'CJK U+5C71': '山',
    'Emoji U+1F6B2': '🚲',
    'Pfeil U+2192': '→',
    'kombinierendes U+0308': '̈',
    'Kyrillisch U+052F': '\u052F',
}


def in_ranges(cp: int, ranges: list[tuple[int, int]]) -> bool:
    return any(lo <= cp <= hi for lo, hi in ranges)


def load_source() -> TTFont:
    return TTFont(SRC)


def build_artifact(ranges: list[tuple[int, int]], *, wght: int | None, flavor: str | None,
                   hinting: bool) -> TTFont:
    """Instance (optional) + subset one artifact from the source font."""
    font = load_source()
    limits = {'wdth': 100}
    if wght is not None:
        limits['wght'] = wght
    instantiateVariableFont(font, limits, inplace=True)
    # Save/reload round-trip: mirrors the CLI pipeline (instancer → file → pyftsubset)
    # and materializes lazy tables that otherwise break gvar subsetting in-process.
    buf = io.BytesIO()
    font.save(buf)
    buf.seek(0)
    font = TTFont(buf)
    options = subset.Options()
    options.hinting = hinting
    options.layout_features = LAYOUT_FEATURES
    options.name_IDs = ['*']
    options.name_legacy = True
    options.name_languages = ['*']
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=[cp for cp in range(0x110000) if in_ranges(cp, ranges)])
    subsetter.subset(font)
    if flavor:
        font.flavor = flavor
    return font


def coverage_codepoints() -> list[int]:
    """Printable set: source cmap intersected with the UNION range."""
    cmap = load_source().getBestCmap()
    return sorted(cp for cp in cmap if in_ranges(cp, UNION))


def compress_ranges(cps: list[int]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for cp in cps:
        if out and cp == out[-1][1] + 1:
            out[-1] = (out[-1][0], cp)
        else:
            out.append((cp, cp))
    return out


def render_coverage_ts(cps: list[int]) -> str:
    ranges = compress_ranges(cps)
    lines = [
        '// GENERATED by scripts/build-fonts.py — do not edit by hand.',
        '// Source: scripts/font-src/Roboto-var.ttf (Roboto v3.015, SIL OFL 1.1).',
        '// Printable set = source cmap ∩ UNION range (latin + greek + cyrillic).',
        '// Single source of truth for form input validation (phase 5) and the PDF gate.',
        '',
        '/** Inline codepoint ranges of every character the app can print (PDF) and render (form). */',
        'export const PRINTABLE_RANGES: readonly (readonly [number, number])[] = [',
    ]
    for lo, hi in ranges:
        lines.append(f'  [0x{lo:04X}, 0x{hi:04X}],')
    lines += [
        '];',
        '',
        '/** True when the codepoint is printable in the PDF and renderable in the form font. */',
        'export function isPrintableCodePoint(cp: number): boolean {',
        '  let lo = 0;',
        '  let hi = PRINTABLE_RANGES.length - 1;',
        '  while (lo <= hi) {',
        '    const mid = (lo + hi) >> 1;',
        '    const [a, b] = PRINTABLE_RANGES[mid];',
        '    if (cp < a) hi = mid - 1;',
        '    else if (cp > b) lo = mid + 1;',
        '    else return true;',
        '  }',
        '  return false;',
        '}',
        '',
        '/** First codepoint of `text` that is not printable, or null when all are. */',
        'export function firstUnprintableCodePoint(text: string): number | null {',
        '  for (const ch of text) {',
        '    const cp = ch.codePointAt(0)!;',
        '    if (!isPrintableCodePoint(cp)) return cp;',
        '  }',
        '  return null;',
        '}',
        '',
    ]
    return '\n'.join(lines)


ARTIFACTS = [
    # (path, ranges, wght, flavor, hinting, expected fvar axis or None)
    (FONTS_DIR / 'Roboto-var-latin.woff2', LATIN, None, 'woff2', True, 'wght'),
    (FONTS_DIR / 'Roboto-var-greek-cyrillic.woff2', GREEK + CYRILLIC, None, 'woff2', True, 'wght'),
    (FONTS_DIR / 'Roboto-Regular.subset.ttf', UNION, 400, None, False, None),
    (FONTS_DIR / 'Roboto-Bold.subset.ttf', UNION, 700, None, False, None),
]


def cmd_build() -> int:
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    COVERAGE_TS.parent.mkdir(parents=True, exist_ok=True)
    for path, ranges, wght, flavor, hinting, _axis in ARTIFACTS:
        font = build_artifact(ranges, wght=wght, flavor=flavor, hinting=hinting)
        font.save(path)
        print(f'built {path.relative_to(ROOT)} ({path.stat().st_size} bytes)')
    cps = coverage_codepoints()
    COVERAGE_TS.write_text(render_coverage_ts(cps), encoding='utf-8')
    print(f'built {COVERAGE_TS.relative_to(ROOT)} ({len(cps)} codepoints)')
    return run_gate()


def run_gate() -> int:
    """Gate: required matrix present, expected-absent missing, artifact cmaps exact."""
    failures: list[str] = []
    coverage = set(coverage_codepoints())

    for label, chars in REQUIRED.items():
        for ch in chars:
            if ord(ch) not in coverage:
                failures.append(f'gate: Pflichtzeichen {ch!r} ({label}) fehlt in der Coverage')
    for label, ch in EXPECTED_ABSENT.items():
        if ord(ch) in coverage:
            failures.append(f'gate: {label} unerwartet in der Coverage enthalten')

    for path, ranges, _wght, _flavor, _hinting, axis in ARTIFACTS:
        if not path.exists():
            failures.append(f'gate: Artefakt fehlt: {path.relative_to(ROOT)}')
            continue
        font = TTFont(path)
        cmap = set(font.getBestCmap().keys())
        expected = {cp for cp in coverage if in_ranges(cp, ranges)}
        if cmap != expected:
            missing = expected - cmap
            extra = cmap - expected
            failures.append(
                f'gate: {path.name}: cmap weicht ab (+{len(extra)} extra, -{len(missing)} fehlend)'
            )
        has_fvar = 'fvar' in font
        if axis and not has_fvar:
            failures.append(f'gate: {path.name}: Variable-Font-Achse {axis} fehlt')
        if not axis and has_fvar:
            failures.append(f'gate: {path.name}: unerwartete fvar-Tabelle (muss statisch sein)')
        if axis and has_fvar:
            axes = {a.axisTag: (a.minValue, a.maxValue) for a in font['fvar'].axes}
            if axes.get(axis) != (100.0, 900.0):
                failures.append(f'gate: {path.name}: Achse {axis} ist {axes.get(axis)}, erwartet (100, 900)')

    expected_ts = render_coverage_ts(coverage_codepoints())
    if COVERAGE_TS.exists() and COVERAGE_TS.read_text(encoding='utf-8') != expected_ts:
        failures.append('gate: fontCoverage.ts entspricht nicht der Regeneration')

    if failures:
        for f in failures:
            print('FAIL', f)
        return 1
    print(f'gate OK: {len(coverage)} druckbare Codepoints, '
          f'{sum(len(v) for v in REQUIRED.values())} Pflichtzeichen nachgewiesen, '
          f'{len(EXPECTED_ABSENT)} bekannte Lücken dokumentiert, '
          f'{len(ARTIFACTS)} Artefakte cmap-exakt')
    return 0


def cmd_check() -> int:
    """Verify committed artifacts semantically match a fresh regeneration."""
    failures: list[str] = []
    for path, ranges, wght, flavor, hinting, _axis in ARTIFACTS:
        if not path.exists():
            failures.append(f'check: Artefakt fehlt: {path.relative_to(ROOT)}')
            continue
        fresh = build_artifact(ranges, wght=wght, flavor=flavor, hinting=hinting)
        committed = TTFont(path)
        if fresh.getBestCmap() != committed.getBestCmap():
            failures.append(f'check: {path.name}: cmap der committeten Datei weicht von der Regeneration ab')
        fresh_metrics = (fresh['head'].unitsPerEm, fresh['OS/2'].sCapHeight,
                         fresh['hhea'].ascent, fresh['hhea'].descent)
        committed_metrics = (committed['head'].unitsPerEm, committed['OS/2'].sCapHeight,
                             committed['hhea'].ascent, committed['hhea'].descent)
        if fresh_metrics != committed_metrics:
            failures.append(f'check: {path.name}: Metriken weichen ab ({committed_metrics} != {fresh_metrics})')
    if COVERAGE_TS.exists():
        if COVERAGE_TS.read_text(encoding='utf-8') != render_coverage_ts(coverage_codepoints()):
            failures.append('check: fontCoverage.ts weicht von der Regeneration ab')
    else:
        failures.append('check: fontCoverage.ts fehlt')
    if failures:
        for f in failures:
            print('FAIL', f)
        return 1
    print('check OK: committete Artefakte entsprechen der Regeneration (cmap + Metriken)')
    return run_gate()


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if command == 'build':
        sys.exit(cmd_build())
    if command == 'check':
        sys.exit(cmd_check())
    print(__doc__)
    sys.exit(2)
