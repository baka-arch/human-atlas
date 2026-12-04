#!/usr/bin/env python3
"""Check every page cited in app/allen-remedies.ts against the 1899 scan PDF.

Usage: python3 scripts/verify-allen-1899-pages.py <path/to/keynotescharacte00alle.pdf>

The PDF (Internet Archive item keynotescharacte00alle) is not committed. Its text layer
is extracted with pdftotext, one page per PDF leaf; printed page N is leaf N + 6, which
the folios on 275 leaves confirm. Each characteristic line is matched by word bigrams
against its cited page and the neighbouring pages. A line passes when its cited page (or,
for a line that runs over a page break, the cited page plus the next) holds the most bigrams.
"""
import re, subprocess, sys

OFFSET = 6
TS = 'app/allen-remedies.ts'


def words(text):
    return re.findall(r'[a-z]{3,}', text.lower())


def bigrams(text):
    w = words(text)
    return set(zip(w, w[1:]))


def main(pdf):
    raw = subprocess.run(['pdftotext', pdf, '-'], check=True, capture_output=True, text=True).stdout
    leaves = raw.split('\f')
    pages = {n: bigrams(leaves[n + OFFSET - 1]) for n in range(1, len(leaves) - OFFSET + 1)}
    vocab = {n: set(words(leaves[n + OFFSET - 1])) for n in range(1, len(leaves) - OFFSET + 1)}
    agree = []
    folio = sum(1 for i, leaf in enumerate(leaves)
                if (m := re.fullmatch(r'\s*(\d{1,3})\s*', ([l for l in leaf.split('\n') if l.strip()] or [''])[-1]))
                and int(m.group(1)) == i + 1 - OFFSET)
    src = open(TS, encoding='utf8').read()
    lines = re.findall(r"symptom:'((?:[^'\\]|\\.)*)',kind:H,source:p\('(\d+)'\)", src)
    ok = weak = bad = 0
    failures = []
    for text, page in lines:
        page = int(page)
        w = words(text.replace("\\'", "'"))
        if w:
            seen = vocab.get(page, set()) | vocab.get(page + 1, set())
            agree.append(sum(x in seen for x in w) / len(w))
        b = bigrams(text.replace("\\'", "'"))
        if len(b) < 3:
            weak += 1
            continue
        score = {n: len(b & pages.get(n, set())) for n in range(page - 2, page + 3)}
        here = score[page] + score[page + 1] * (score[page] < len(b))
        best = max(score, key=score.get)
        if best == page or here >= score[best]:
            ok += 1
        else:
            bad += 1
            failures.append(f'p. {page} (best match p. {best}): {text[:70]}')
    print(f'Folios matching leaf-{OFFSET}: {folio}. Lines checked: {ok + bad}, page confirmed: {ok}, '
          f'mismatched: {bad}, too short to test: {weak}.')
    low = sum(a < 0.85 for a in agree)
    print(f'Word agreement with the PDF text layer on the cited page(s): mean {sum(agree) / len(agree):.1%}, '
          f'lines under 85%: {low} of {len(agree)}.')
    for f in failures[:40]:
        print('  ' + f)
    return 1 if bad else 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
