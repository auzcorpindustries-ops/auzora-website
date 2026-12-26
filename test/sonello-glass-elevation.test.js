// test/sonello-glass-elevation.test.js — Sonello brand audit: glass elevation
// (ticket zeus_1798049152613_95c34587).
//
// Brand Book Rule #10 + Section 7: shadows appear at Level 3 only. Every other
// surface gets its depth from translucency + blur + edge (glass levels 1/2) or
// is solid Level 0. This guard locks the migration so box-shadow cannot creep
// back onto cards / nav / inputs / buttons on the in-scope surfaces.
//
// In-scope files (the ticket's TARGET FILES list):
//   index.html, checkout.html, contact.html, demo.html, admin.html,
//   payment-success.html, styles.css
// portal.html and the docs/* shells are separate surfaces with their own
// tickets and are intentionally out of scope here.

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const TARGETS = [
  'index.html',
  'checkout.html',
  'contact.html',
  'demo.html',
  'admin.html',
  'payment-success.html',
  'styles.css',
];

// Every line containing the literal property `box-shadow` must be the Level 3
// glass shadow (modals / drawer). The token definition `--glass-3-shadow:` and
// transition mentions are handled separately; this regex matches the property
// usage form `box-shadow : ...`.
const BOX_SHADOW_PROP = /box-shadow\s*:/;

describe('Sonello glass elevation (Rule #10: shadows at Level 3 only)', () => {
  test.each(TARGETS)('%s: every box-shadow is --glass-3-shadow (or absent)', (file) => {
    const lines = read(file).split('\n');
    const offenders = lines.filter((l) => BOX_SHADOW_PROP.test(l) && !l.includes('var(--glass-3-shadow)'));
    expect(offenders).toEqual([]);
  });

  test('admin.html keeps exactly one box-shadow — the modal Level 3 shadow', () => {
    const lines = read('admin.html').split('\n').filter((l) => BOX_SHADOW_PROP.test(l));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('var(--glass-3-shadow)');
  });

  test('no dead --shadow token references remain in the migrated pages', () => {
    // index/contact/demo dropped their legacy --shadow token; admin repointed
    // it to none then removed every usage. No target should reference it.
    for (const f of TARGETS) {
      expect(read(f)).not.toMatch(/var\(--shadow\)/);
    }
  });

  test('Level 1 glass tokens are used where glass reads (on coloured grounds)', () => {
    // Hero glass cards on the dark aurora are re-pointed to the brand glass-1
    // token (background + blur + edge), not a raw rgba.
    const index = read('index.html');
    expect(index).toContain('background:var(--glass-1-bg)');
    expect(index).toContain('blur(var(--glass-1-blur))');
    const checkout = read('checkout.html');
    expect(checkout).toContain('var(--glass-1-bg)');
    expect(checkout).toContain('var(--glass-1-blur)');
  });

  test('input focus is border-based (2px), not a box-shadow ring', () => {
    const contact = read('contact.html');
    expect(contact).toContain('border:2px solid var(--color-border-focus)');
    expect(contact).not.toMatch(/box-shadow:\s*0 0 0 3px/);
    const styles = read('styles.css');
    expect(styles).toContain('border: 2px solid var(--color-border-focus)');
    expect(styles).not.toMatch(/box-shadow:\s*0 0 0 3px/);
  });

  test('styles.css loads brand-tokens so glass/focus tokens resolve on docs', () => {
    const styles = read('styles.css');
    expect(styles.startsWith('@import url("/assets/css/brand-tokens.css");')).toBe(true);
  });
});
