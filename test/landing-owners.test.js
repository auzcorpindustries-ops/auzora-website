// test/landing-owners.test.js — landing page owner photos and hero reps, plus the
// published demo number (design:2026-12-28-sonello-landing-owner-photos).

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');
const html = read('index.html');
const contact = html.slice(html.indexOf('<section id="contact"'));

describe('landing page owner photos', () => {
  test('each owner photo exists and is used exactly once', () => {
    for (const f of ['hero-owner', 'shop-counter', 'doctor', 'lawyer', 'plumbers']) {
      expect(html.split(`/assets/owners/${f}.webp`)).toHaveLength(2);
      expect(fs.existsSync(path.join(repoRoot, 'assets/owners', `${f}.webp`))).toBe(true);
    }
    expect(contact).toContain('/assets/owners/plumbers.webp');
  });

  test('hero shows Josh on the booking card and Tiffany on the call link', () => {
    const hero = html.slice(html.indexOf('<h1 class="sn-h1"'), html.indexOf('</header>'));
    expect(hero).toContain('Josh booked an appointment');
    expect(hero).toContain('Call and talk to Tiffany, 24/7');
    for (const f of ['josh-face', 'tiffany-face']) {
      expect(hero).toContain(`/assets/voices/${f}.webp`);
      expect(fs.existsSync(path.join(repoRoot, 'assets/voices', `${f}.webp`))).toBe(true);
    }
  });

  test('every phone link and printed number is (469) 306-9784', () => {
    const links = [...html.matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1]);
    expect(links).toHaveLength(2);
    expect(new Set(links)).toEqual(new Set(['+14693069784']));
    expect(html.split('(469) 306-9784')).toHaveLength(3);
    expect(html + read('docs-md/account-tiers.md')).not.toMatch(/\(817\) 618-85/);
  });

  test('contact form keeps its action, field names and SMS consent', () => {
    expect(contact).toContain('action="/api/leads" method="post"');
    for (const n of ['name', 'business', 'phone', 'email', 'notes', 'sms_consent']) {
      expect(contact).toContain(`name="${n}"`);
    }
    expect(contact).toContain('Reply STOP to opt out');
  });
});
