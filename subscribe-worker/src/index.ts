// index.ts
// The GardenWise app's one small server. Two jobs:
//
//  1. POST /  — the mailing list. Every opt-in and opt-out is recorded in
//     the subscribers table here, which is the list itself. Occasional
//     news emails to it are sent by hand for now.
//  2. The weekly reminder email — /garden, /confirm, /unsubscribe, and
//     the hourly cron. See reminders.ts.

import { OutreachEnv, handleOutreachMark, handleOutreachReview, maybeRunOutreach, runOutreach } from './outreach';
import { gmailSendAs } from './gmail';
import {
  Env,
  corsHeaders,
  handleCalculatorSignup,
  handleTrack,
  handleOpen,
  handleClick,
  handleDeleteGarden,
  handleEmailLink,
  handleSyncGarden,
  handleTestEmail,
  json,
  runScheduled,
  sendEmail,
} from './reminders';
import { ReportEnv, buildAndSendReport, maybeSendWeeklyReport } from './report';
import { buildAndSendFbPosts, maybeSendFbPosts } from './fbposts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function handleSubscribe(request: Request, env: Env): Promise<Response> {
  let body: { email?: unknown; optIn?: unknown; source?: unknown; ref?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) {
    return json({ ok: false, error: 'Invalid email' }, 400);
  }
  // Older app builds only ever call this to opt in, without the field.
  const optIn = body.optIn !== false;
  // Where the signup came from: the app, or the landing page's launch
  // waitlist (docs/index.html). Anything else is treated as the app. A
  // website signup can carry a ref from the link the visitor arrived by
  // (gardenwise.io/?ref=instagram → gardenwise-website-instagram).
  const ref = typeof body.ref === 'string' && /^[a-z0-9_-]{1,32}$/.test(body.ref) ? body.ref : null;
  const source =
    body.source === 'website' ? (ref ? `gardenwise-website-${ref}` : 'gardenwise-website') : 'gardenwise-app';

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO subscribers (email, opted_in, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET opted_in = excluded.opted_in, updated_at = excluded.updated_at`
  )
    .bind(email, optIn ? 1 : 0, source, now, now)
    .run();

  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (url.pathname === '/confirm' || url.pathname === '/unsubscribe') {
      return handleEmailLink(request, url, env);
    }
    if (url.pathname === '/test-email' && request.method === 'POST') {
      return handleTestEmail(request, env);
    }
    if (url.pathname === '/report-now' && request.method === 'POST') {
      // Sends the Monday report right now, for testing; not recorded, so
      // the real one still goes out on Monday.
      const renv = env as ReportEnv;
      if (!renv.REPORT_TOKEN || request.headers.get('Authorization') !== `Bearer ${renv.REPORT_TOKEN}`) {
        return json({ ok: false, error: 'Not found' }, 404);
      }
      const result = await buildAndSendReport(renv, (to, mail) => sendEmail(env, to, { ...mail, subject: `[Test] ${mail.subject}` }), false);
      return json({ ok: true, ...result });
    }
    if (url.pathname === '/fb-posts-now' && request.method === 'POST') {
      // This week's Facebook-group posts right now, for testing; not recorded.
      const renv = env as ReportEnv;
      if (!renv.REPORT_TOKEN || request.headers.get('Authorization') !== `Bearer ${renv.REPORT_TOKEN}`) {
        return json({ ok: false, error: 'Not found' }, 404);
      }
      const result = await buildAndSendFbPosts(renv, (to, mail) => sendEmail(env, to, { ...mail, subject: `[Test] ${mail.subject}` }), false);
      return json({ ok: true, ...result });
    }
    if (url.pathname === '/outreach-now' && request.method === 'POST') {
      // This week's outreach drafts right now, for testing; not recorded.
      const oenv = env as OutreachEnv;
      if (!oenv.REPORT_TOKEN || request.headers.get('Authorization') !== `Bearer ${oenv.REPORT_TOKEN}`) {
        return json({ ok: false, error: 'Not found' }, 404);
      }
      const result = await runOutreach(oenv, (to, mail) => sendEmail(env, to, { ...mail, subject: `[Test] ${mail.subject}` }), false);
      return json({ ok: true, ...result });
    }
    if (url.pathname === '/outreach/review') {
      return handleOutreachReview(request, url, env as OutreachEnv);
    }
    if (url.pathname === '/outreach/gmail-check' && request.method === 'POST') {
      const oenv = env as OutreachEnv;
      if (!oenv.REPORT_TOKEN || request.headers.get('Authorization') !== `Bearer ${oenv.REPORT_TOKEN}`) return json({ ok: false, error: 'Not found' }, 404);
      try { return json({ ok: true, from: oenv.GMAIL_FROM, sendAs: (await gmailSendAs(oenv)).map((a) => ({ email: a.sendAsEmail, status: a.verificationStatus, isDefault: a.isDefault })) }); }
      catch (e) { return json({ ok: false, error: (e as Error).message }); }
    }
    if (url.pathname === '/outreach/mark') {
      return handleOutreachMark(request, url, env as OutreachEnv);
    }
    if (url.pathname === '/t' && request.method === 'POST') return handleTrack(request, env);
    if (url.pathname === '/o') return handleOpen(url, env);
    if (url.pathname === '/c') return handleClick(url, env);
    if (url.pathname === '/calculator' && request.method === 'POST') {
      return handleCalculatorSignup(request, env);
    }
    if (url.pathname === '/garden') {
      if (request.method === 'POST') return handleSyncGarden(request, env);
      if (request.method === 'DELETE') return handleDeleteGarden(request, env);
      return json({ ok: false, error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/' && request.method === 'POST') {
      return handleSubscribe(request, env);
    }
    return json({ ok: false, error: 'Not found' }, 404);
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduled(env));
    ctx.waitUntil(
      maybeSendWeeklyReport(env as ReportEnv, (to, mail) => sendEmail(env, to, mail)).catch((err) => console.error('weekly report failed', err)),
    );
    ctx.waitUntil(
      maybeSendFbPosts(env as ReportEnv, (to, mail) => sendEmail(env, to, mail)).catch((err) => console.error('fb posts failed', err)),
    );
    ctx.waitUntil(
      maybeRunOutreach(env as OutreachEnv, (to, mail) => sendEmail(env, to, mail)).catch((err) => console.error('outreach failed', err)),
    );
  },
};
