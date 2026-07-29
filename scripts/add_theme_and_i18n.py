#!/usr/bin/env python3
"""
Injects dark-mode CSS + the theme/i18n scripts + navbar toggle buttons
into every authenticated app view (the ones that already load
/js/common/utils.js). Run once from the project root:

    python3 scripts/add_theme_and_i18n.py
"""
import re
from pathlib import Path

VIEWS = Path(__file__).resolve().parent.parent / 'views'

DARK_CSS = """
[data-theme="dark"]{
  --ink:#E8ECE6;
  --ink-soft:#9FAC9B;
  --paper:#11241A;
  --card:#16301F;
  --forest:#3F8F63;
  --forest-2:#5CBD86;
  --gold:#F4C430;
  --rust:#E2703F;
  --line:#2A4634;
  --shadow:0 1px 2px rgba(0,0,0,.35), 0 8px 24px rgba(0,0,0,.35);
}
[data-theme="dark"] .navbar{ background:#0E2016; }
[data-theme="dark"] input, [data-theme="dark"] select, [data-theme="dark"] textarea{
  background:var(--card); color:var(--ink); border-color:var(--line);
}
"""

BOOT_SNIPPET = """<script>
  // Applied before first paint to avoid a flash of the light theme.
  (function(){try{
    var t = localStorage.getItem('hlsplit_theme');
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  }catch(e){}})();
  </script>
"""

TOGGLE_BUTTONS = (
    '<button type="button" class="bell" data-theme-toggle aria-label="Toggle dark mode" '
    'style="border:none; font-size:1rem;">\U0001F319</button>\n'
    '        <button type="button" class="bell" data-lang-toggle aria-label="Switch to Hindi" '
    'style="border:none; font-family:var(--font-mono); font-size:.72rem; font-weight:600;">'
    '\u0939\u093f\u0902</button>\n        '
)

ROOT_BLOCK_RE = re.compile(r'(:root\{.*?\n\})', re.DOTALL)
UTILS_SCRIPT_RE = re.compile(r'(\s*<script src="/js/common/utils\.js"></script>)')
HEAD_OPEN_RE = re.compile(r'(<head>\s*\n)')
NAV_RIGHT_RE = re.compile(
    r'(<div class="nav-right">\s*\n\s*)(<a href="notifications\.html")'
)


def process(path: Path) -> bool:
    html = path.read_text(encoding='utf-8')
    original = html

    # 1) dark-mode CSS, right after the :root block
    if '[data-theme="dark"]' not in html:
        html = ROOT_BLOCK_RE.sub(lambda m: m.group(1) + '\n' + DARK_CSS, html, count=1)

    # 2) no-FOUC boot snippet, right after <head>
    if 'hlsplit_theme' not in html.split('</head>')[0]:
        html = HEAD_OPEN_RE.sub(lambda m: m.group(1) + '  ' + BOOT_SNIPPET, html, count=1)

    # 3) theme.js + i18n.js scripts, right after utils.js
    if '/js/common/theme.js' not in html:
        html = UTILS_SCRIPT_RE.sub(
            lambda m: m.group(1)
            + '\n  <script src="/js/common/theme.js"></script>'
            + '\n  <script src="/js/common/i18n.js"></script>',
            html,
            count=1,
        )

    # 4) toggle buttons in the navbar, right before the notifications bell
    if 'data-theme-toggle' not in html:
        html = NAV_RIGHT_RE.sub(lambda m: m.group(1) + TOGGLE_BUTTONS + m.group(2), html, count=1)

    if html != original:
        path.write_text(html, encoding='utf-8')
        return True
    return False


def main():
    changed = []
    for path in sorted(VIEWS.glob('*.html')):
        html = path.read_text(encoding='utf-8')
        if '/js/common/utils.js' not in html:
            continue  # public pages (login/register/index/about/contact/404) — out of scope for now
        if process(path):
            changed.append(path.name)
    print(f'Updated {len(changed)} files:')
    for name in changed:
        print(' -', name)


if __name__ == '__main__':
    main()