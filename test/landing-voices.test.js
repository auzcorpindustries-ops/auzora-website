// test/landing-voices.test.js — landing page voice representatives
// (design:2026-12-27-sonello-landing-voice-reps).

const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const section = html.slice(html.indexOf('<section id="voices"'), html.indexOf('<section id="why"'));
const VOICES = ['liz', 'bobby', 'tiffany', 'josh'];

describe('landing page voice representatives', () => {
  test.each(VOICES)('%s has a business chip, a portrait, a preview clip and a profile', (id) => {
    expect(section.split(`data-voice-pick="${id}"`)).toHaveLength(3); // chip + portrait
    expect(section).toContain(`src="/assets/voices/${id}.webp"`);
    expect(section).toContain(`data-voice-audio="${id}"`);
    expect(html).toMatch(new RegExp(`${id}: \\{ name: '`));
    expect(fs.existsSync(path.join(repoRoot, 'assets/voices', `${id}.webp`))).toBe(true);
  });

  test('exactly one voice is selected on load, and the play button matches it', () => {
    const pressed = [...section.matchAll(/data-voice-pick="(\w+)" aria-pressed="true"/g)].map((m) => m[1]);
    expect(pressed).toEqual(['bobby', 'bobby']);
    expect(section).toContain('id="sn-voice-play" type="button" data-voice="bobby"');
  });

  test('discloses AI voices and keeps old avatars and stock faces off the page', () => {
    expect(section).toContain('Every voice is AI. Portraits are illustrative.');
    expect(html).not.toContain('/assets/avatars/');
    expect(html).not.toContain('randomuser.me');
  });
});
