// test/portal-lead-call-history-browser.test.js — BROWSER-LEVEL proof for the
// Lead Details modal Call History block (ticket zeus_1797548974247_3a7e7843,
// CALL-3 of the Captured Leads series).
//
// WHY THIS FILE EXISTS
// The deliverable is UI behaviour: clicking a lead in Captured Leads opens the
// existing lead timeline modal with a Call History section that lists EVERY
// call (initial + subsequent), newest first, each with its own date/time and
// summary, collapsible per call so earlier summaries stay reachable; a call
// whose analysis has not landed shows "Summary pending"; the modal's existing
// action buttons, closing-tasks chips and audit trail keep rendering. None of
// that can be proven by string matching, so this suite drives a REAL Chromium
// (Playwright) against the working tree with the portal API mocked at the
// network layer — offline and deterministic.
//
// The timeline fixtures mirror the REAL backend shape (atlas-ai
// activityLogService + postCallAnalysis, CALL-1): a flat newest-first array
// where each call lands as lead_interaction/lead_created + call_analyzed
// entries sharing the call's Twilio SID, and the analysis entry carries
// details.summary / details.started_at / details.call_sid.
//
// Playwright is declared in devDependencies. Where it (or its Chromium build)
// is not installed the suite SKIPS with a loud message rather than failing.

'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { URL } = require('url');

jest.setTimeout(120000);

const repoRoot = path.join(__dirname, '..');

// ── Playwright resolution ────────────────────────────────────────────────────
function resolvePlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_PKG,
    'playwright',
    '@playwright/test',
    process.env.HOME ? path.join(process.env.HOME, 'Projects/atlas-ai/node_modules/playwright') : null,
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* next candidate */ }
  }
  return null;
}

const playwright = resolvePlaywright();
const chromium = playwright && playwright.chromium ? playwright.chromium : null;

function chromiumInstalled() {
  if (!chromium) return false;
  try {
    const exe = chromium.executablePath();
    return !!exe && fs.existsSync(exe);
  } catch (e) {
    return false;
  }
}

const browserReady = chromiumInstalled();

if (!browserReady) {
  // eslint-disable-next-line no-console
  console.warn(
    '\n[portal-lead-call-history-browser] SKIPPING the call-history browser suite — ' +
    (chromium ? 'Playwright is installed but its Chromium build is not.\n' : 'Playwright is not installed.\n') +
    '  Install with:  npm i -D playwright && npx playwright install chromium\n' +
    '  (or point PLAYWRIGHT_PKG at an existing playwright install).\n'
  );
}

const describeBrowser = browserReady ? describe : describe.skip;

// ── Fixtures ─────────────────────────────────────────────────────────────────
const ORIGIN_TOKEN = 'browser-smoke-portal-token';

const CLIENT = {
  business_name: 'Acme Leads Co',
  tutorial_completed: true, // suppress the first-run tutorial overlay
  webhook_url: '',
  outbound_window: { mode: '247' },
};

// A two-call lead, timeline NEWEST FIRST exactly as the backend serves it.
//   Call 2 (Dec 17): lead_interaction (SID CA2) + call_analyzed (SID CA2, summary)
//   Call 1 (Dec 14): lead_created (no SID — the new-lead path logs it before
//                    the analysis writes) + call_analyzed (SID CA1, summary)
// Plus two NON-call events (sms) that must NOT appear as call entries.
const TWO_CALL_TIMELINE = [
  {
    log_id: 'act_1', event_type: 'sms_sent', workflow_id: 'triggered_sms', status: 'success',
    timestamp: '2026-12-17T16:00:00Z', details: { phone: '5125550101' },
  },
  {
    log_id: 'act_2', event_type: 'call_analyzed', workflow_id: 'post_call_analysis', status: 'success',
    timestamp: '2026-12-17T15:05:00Z',
    details: { call_sid: 'CA2', started_at: '2026-12-17T15:00:00Z', sentiment: 'positive',
      summary: 'Second call — the caller wants pricing for two locations.' },
  },
  {
    log_id: 'act_3', event_type: 'lead_interaction', workflow_id: 'inbound_call', status: 'success',
    timestamp: '2026-12-17T15:01:00Z',
    details: { phone: '5125550101', call_sid: 'CA2', interaction_count: 2 },
  },
  {
    log_id: 'act_4', event_type: 'call_analyzed', workflow_id: 'post_call_analysis', status: 'success',
    timestamp: '2026-12-14T10:06:00Z',
    details: { call_sid: 'CA1', started_at: '2026-12-14T10:00:00Z', sentiment: 'neutral',
      summary: 'Initial call — asked about business hours and services offered.' },
  },
  {
    log_id: 'act_5', event_type: 'lead_created', workflow_id: 'inbound_call', status: 'success',
    timestamp: '2026-12-14T10:01:00Z',
    details: { phone: '5125550101', source: 'inbound_call' },
  },
];

// A single-call lead whose analysis has NOT landed yet: only the SID-bearing
// lead_interaction exists for the call — its history entry must render one
// row with the pending state (no crash, no empty summary).
const PENDING_TIMELINE = [
  {
    log_id: 'act_9', event_type: 'lead_interaction', workflow_id: 'inbound_call', status: 'success',
    timestamp: '2026-12-17T15:01:00Z',
    details: { phone: '5125550102', call_sid: 'CA9', interaction_count: 1 },
  },
];

// A one-call lead, fully analyzed — the "initial call remains part of history"
// case: exactly ONE history entry, with the initial call's summary.
const SINGLE_TIMELINE = [
  {
    log_id: 'act_20', event_type: 'call_analyzed', workflow_id: 'post_call_analysis', status: 'success',
    timestamp: '2026-12-16T09:06:00Z',
    details: { call_sid: 'CAS', started_at: '2026-12-16T09:00:00Z', sentiment: 'positive',
      summary: 'First and only call — booked a consultation.' },
  },
  {
    log_id: 'act_21', event_type: 'lead_created', workflow_id: 'inbound_call', status: 'success',
    timestamp: '2026-12-16T09:01:00Z',
    details: { phone: '5125550103', source: 'inbound_call' },
  },
];

const LEADS = [
  { lead_id: 'lead_two', name: 'Two Call', phone: '5125550101', captured_at: '2026-12-17T15:01:00Z', outbound_status: 'new', sms_consent_status: 'unknown', sms_can_send: false, sms_consent_label: 'SMS Pending' },
  { lead_id: 'lead_pending', name: 'Pending Analysis', phone: '5125550102', captured_at: '2026-12-17T15:02:00Z', outbound_status: 'new', sms_consent_status: 'unknown', sms_can_send: false, sms_consent_label: 'SMS Pending' },
  { lead_id: 'lead_single', name: 'Single Call', phone: '5125550103', captured_at: '2026-12-16T09:01:00Z', outbound_status: 'new', sms_consent_status: 'unknown', sms_can_send: false, sms_consent_label: 'SMS Pending' },
];

const TIMELINES = {
  lead_two: {
    lead: { lead_id: 'lead_two', name: 'Two Call', phone: '5125550101', email: '', source: 'inbound_call' },
    timeline: TWO_CALL_TIMELINE,
    closing_tasks: { tasks: [{ id: 'book_consult', label: 'Book a consult', status: 'pending' }] },
  },
  lead_pending: {
    lead: { lead_id: 'lead_pending', name: 'Pending Analysis', phone: '5125550102', email: '', source: 'inbound_call' },
    timeline: PENDING_TIMELINE,
    closing_tasks: { tasks: [] },
  },
  lead_single: {
    lead: { lead_id: 'lead_single', name: 'Single Call', phone: '5125550103', email: '', source: 'inbound_call' },
    timeline: SINGLE_TIMELINE,
    closing_tasks: { tasks: [] },
  },
};

// ── Static file server (serves the working tree) ──────────────────────────────
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let pathname;
      try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
      catch (e) { res.writeHead(400); res.end('bad url'); return; }
      const rel = pathname === '/' || pathname === '/portal' ? '/portal.html' : pathname;
      const file = path.resolve(repoRoot, '.' + rel);
      if (!file.startsWith(repoRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      const ct = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
      }[path.extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct });
      fs.createReadStream(file).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// ── Mock portal API ──────────────────────────────────────────────────────────
function createMockApi() {
  let origin = null;
  return {
    setOrigin(v) { origin = v; },
    requests: [],
    timelineCalls: 0,

    isStatic(url) { return !!origin && url.origin === origin; },

    dispatch(method, pathname, headers, rawBody) {
      let body = null;
      if (rawBody) { try { body = JSON.parse(rawBody); } catch (e) { body = rawBody; } }
      const lower = {};
      Object.keys(headers || {}).forEach(k => { lower[k.toLowerCase()] = headers[k]; });
      this.requests.push({ method, pathname, headers: lower, body });

      const tl = pathname.match(/^\/portal\/leads\/([^/]+)\/timeline$/);
      if (method === 'GET' && tl) {
        this.timelineCalls++;
        const payload = TIMELINES[decodeURIComponent(tl[1])];
        if (!payload) return { status: 404, body: { error: 'lead not found' } };
        return { status: 200, body: payload };
      }
      if (method === 'GET' && pathname === '/portal/leads') {
        return { status: 200, body: { leads: LEADS } };
      }
      if (method === 'GET' && pathname === '/portal/entitlements') {
        // Grant manual outbound calls + internal CRM so the modal's Call and
        // Delete actions render the way they do for a provisioned client.
        return { status: 200, body: { plan: 'pro', tier: 'pro', entitlements: { manualOutboundCalls: true, internalCrm: true } } };
      }
      // Everything else the boot fans out to (entitlements, summary, …).
      return { status: 200, body: {} };
    },

    timelineRequests() {
      return this.requests.filter(r => r.method === 'GET' && /\/timeline$/.test(r.pathname));
    },
  };
}

// Intercept every request the page makes: the local static server goes through,
// /portal|/api is answered by the mock, third-party CDNs are stubbed so the
// offline page still paints.
async function installNetwork(page, api) {
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());

    if (api.isStatic(url)) return route.continue();

    if (url.pathname.startsWith('/portal/') || url.pathname.startsWith('/api/')) {
      const r = api.dispatch(req.method(), url.pathname, req.headers(), req.postData());
      return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.body) });
    }
    if (/(^|\.)unpkg\.com$/.test(url.hostname)) {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: 'window.lucide = { createIcons: function () {} };',
      });
    }
    if (/(^|\.)googleapis\.com$/.test(url.hostname) || /(^|\.)gstatic\.com$/.test(url.hostname)) {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

async function seedAuth(page) {
  await page.addInitScript((args) => {
    try {
      window.sessionStorage.setItem('atlas_token', args.token);
      window.sessionStorage.setItem('atlas_client', JSON.stringify(args.client));
    } catch (e) { /* about:blank frame */ }
  }, { token: ORIGIN_TOKEN, client: CLIENT });
}

async function waitFor(fn, timeoutMs = 15000) {
  const start = Date.now();
  for (;;) {
    if (await fn()) return undefined;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise(r => setTimeout(r, 60));
  }
}

// Read the rendered lead timeline modal as data (structure + text only).
function readTimelineModal(page) {
  return page.evaluate(() => {
    const overlay = document.getElementById('lead-timeline-overlay');
    const content = document.getElementById('timeline-content');
    if (!overlay || !content) return { open: false };
    const calls = Array.from(content.querySelectorAll('.lch-call')).map((d) => ({
      open: d.hasAttribute('open'),
      header: (d.querySelector('summary') || {}).textContent || '',
      summary: (d.querySelector('.lch-summary') || {}).textContent || '',
    }));
    return {
      open: overlay.style.display !== 'none',
      title: (document.getElementById('timeline-lead-name') || {}).textContent || '',
      head: (content.querySelector('.lch-head') || {}).textContent || '',
      calls,
      // existing sections keep rendering
      actionButtons: Array.from(content.querySelectorAll('button')).map(b => b.textContent.trim()),
      closingTaskChips: content.querySelectorAll('.ct-chip').length,
      auditEntries: Array.from(content.querySelectorAll('div')).filter(d => {
        const badge = d.querySelector('span');
        return badge && badge.textContent && /success|failed|pending|info/i.test(badge.textContent) && badge.style.textTransform === 'uppercase';
      }).length,
      emptyState: (content.querySelector('.empty') || {}).textContent || null,
    };
  });
}

// Boot into the portal, open Leads & CRM, then CLICK a lead like a real user
// (the row's onclick="showLeadTimeline('…')" handler) and wait for the modal.
async function openLeadModal(page, baseUrl, leadId) {
  await page.goto(baseUrl + '/portal.html', { waitUntil: 'domcontentloaded' });
  await waitFor(async () => page.evaluate(() =>
    !!document.getElementById('app') && document.getElementById('app').style.display === 'block'));
  await page.evaluate(() => { showPage('leads'); });
  await waitFor(async () => page.evaluate(() =>
    (document.getElementById('ob-lead-list') || {}).innerHTML.includes('<table')));
  // A real click on the lead name cell (the same element a client taps).
  const clicked = await page.evaluate((id) => {
    const el = document.querySelector(`#ob-lead-list [onclick*="showLeadTimeline('${id}')"]`);
    if (!el) return false;
    el.click();
    return true;
  }, leadId);
  if (!clicked) throw new Error(`no clickable lead row for ${leadId}`);
  await waitFor(async () => (await readTimelineModal(page)).open);
  await waitFor(async () => (await readTimelineModal(page)).calls.length > 0 || !!(await readTimelineModal(page)).emptyState);
  return readTimelineModal(page);
}

// ── Suite ────────────────────────────────────────────────────────────────────
describeBrowser('Lead Details modal — Call History block (CALL-3)', () => {
  let server;
  let baseUrl;
  let browser;

  beforeAll(async () => {
    server = await startStaticServer();
    baseUrl = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    if (browser) await browser.close();
    if (server) await new Promise(r => server.close(r));
  });

  async function withPage(api, fn) {
    api.setOrigin(baseUrl);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    try {
      await installNetwork(page, api);
      await seedAuth(page);
      return await fn(page);
    } finally {
      await page.close();
    }
  }

  test('1. a two-call lead renders TWO collapsible history entries, newest first, each with its own summary', async () => {
    const api = createMockApi();
    await withPage(api, async (page) => {
      const modal = await openLeadModal(page, baseUrl, 'lead_two');

      // Clicking the lead really opened the existing modal…
      expect(modal.open).toBe(true);
      expect(modal.title).toBe('Two Call');
      // …and the timeline payload came from the timeline endpoint.
      const reqs = api.timelineRequests();
      expect(reqs.length).toBe(1);
      expect(reqs[0].pathname).toBe('/portal/leads/lead_two/timeline');
      expect(reqs[0].headers['x-portal-token']).toBe(ORIGIN_TOKEN);

      // THE core assertion: two entries for a two-call lead — newest first.
      expect(modal.head).toContain('Call history');
      expect(modal.calls).toHaveLength(2);

      // Newest first: the SECOND call sits on top, expanded, with ITS summary.
      expect(modal.calls[0].header).toContain('Call 2');
      expect(modal.calls[0].header).toMatch(/12\/17\/2026|Dec 17/);
      expect(modal.calls[0].open).toBe(true);
      expect(modal.calls[0].summary).toContain('pricing for two locations');
      expect(modal.calls[0].summary).not.toContain('Initial call');

      // The initial call is still in the history — collapsed, not lost.
      expect(modal.calls[1].header).toContain('Call 1');
      expect(modal.calls[1].header).toMatch(/12\/14\/2026|Dec 14/);
      expect(modal.calls[1].open).toBe(false);
      expect(modal.calls[1].summary).toContain('Initial call');
      expect(modal.calls[1].summary).toContain('business hours');

      // Expanding the collapsed entry really reveals the earlier summary.
      await page.evaluate(() => {
        const older = document.querySelectorAll('#timeline-content .lch-call')[1];
        older.setAttribute('open', 'open');
      });
      const afterExpand = await readTimelineModal(page);
      expect(afterExpand.calls[1].open).toBe(true);
      expect(afterExpand.calls[1].summary).toContain('Initial call');

      // The sms_sent event must NOT have become a call entry.
      expect(modal.calls.some(c => c.summary.includes('SMS'))).toBe(false);
    });
  });

  test('2. summary pending + single-call lead render without breaking the modal', async () => {
    const api = createMockApi();
    await withPage(api, async (page) => {
      const modal = await openLeadModal(page, baseUrl, 'lead_pending');
      expect(modal.open).toBe(true);
      expect(modal.head).toContain('1 call');
      expect(modal.calls).toHaveLength(1);
      expect(modal.calls[0].summary).toBe('Summary pending');
      expect(modal.calls[0].header).toContain('Call 1');
      // pending state does not blank the rest of the modal
      expect(modal.actionButtons.length).toBeGreaterThan(0);
    });

    const api2 = createMockApi();
    await withPage(api2, async (page) => {
      // "initial call remains part of history": one call → exactly one entry
      // carrying the initial call's summary (the SID-less lead_created must
      // NOT double it into two entries).
      const modal = await openLeadModal(page, baseUrl, 'lead_single');
      expect(modal.calls).toHaveLength(1);
      expect(modal.calls[0].summary).toContain('booked a consultation');
      expect(modal.calls[0].header).toContain('Call 1');
    });
  });

  test('3. existing modal sections (actions, closing tasks, audit trail) keep rendering alongside the block', async () => {
    const api = createMockApi();
    await withPage(api, async (page) => {
      const modal = await openLeadModal(page, baseUrl, 'lead_two');

      // Action buttons — the Do-not-call/Call path plus the SMS toggle.
      const btnText = modal.actionButtons.join(' | ');
      expect(btnText).toContain('Call');
      expect(btnText).toContain('Opt In SMS');

      // Closing-task chips survive (fixture carries one pending target).
      expect(modal.closingTaskChips).toBe(1);

      // The raw audit trail still renders below the Call History block —
      // every fixture timeline entry is still visible in the modal body.
      const bodyText = await page.evaluate(() =>
        (document.getElementById('timeline-content') || {}).textContent || '');
      expect(bodyText).toContain('call analyzed');
      expect(bodyText).toContain('sms sent');
      expect(bodyText).toContain('lead interaction');
      expect(bodyText).toContain('lead created');
    });
  });
});
