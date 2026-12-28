// test/landing-portal.test.js — landing page client portal section
// (design:2026-12-28-sonello-landing-client-portal).

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

describe('landing page client portal section', () => {
  test('sits between the voices and why sections', () => {
    const at = (id) => html.indexOf(`<section id="${id}"`);
    expect(at('portal')).toBeGreaterThan(at('voices'));
    expect(at('why')).toBeGreaterThan(at('portal'));
  });

  test('shows the monitor and two phone screenshots, each once, with alt text', () => {
    for (const f of ['monitor', 'phone-dashboard', 'phone-schedule']) {
      expect(html.split(`/assets/portal/${f}.webp`)).toHaveLength(2);
      expect(fs.existsSync(path.join(repoRoot, 'assets/portal', `${f}.webp`))).toBe(true);
      expect(html).toMatch(new RegExp(`/assets/portal/${f}\\.webp" alt="[^"]{20,}"`));
    }
  });
});
