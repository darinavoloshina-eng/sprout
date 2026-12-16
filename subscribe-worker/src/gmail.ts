// gmail.ts
// Sends approved outreach pitches through the founder's own Gmail (so they
// sit in her Sent folder and replies land in her inbox), from her
// hello@gardenwise.io "Send mail as" address, and checks a pitch's thread
// for a reply before a follow-up is drafted.
//
// GMAIL_OAUTH is a secret: {client_id, client_secret, refresh_token} for
// the gmail.send and gmail.readonly scopes, made once on her Mac.

export interface GmailEnv {
  GMAIL_OAUTH?: string;
  /** e.g. "Darina <hello@gardenwise.io>" (wrangler.toml). Must be a verified "Send mail as" address in Gmail. */
  GMAIL_FROM?: string;
}

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function token(env: GmailEnv): Promise<string> {
  if (!env.GMAIL_OAUTH) throw new Error('Gmail is not connected');
  const o = JSON.parse(env.GMAIL_OAUTH) as { client_id: string; client_secret: string; refresh_token: string };
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: o.client_id, client_secret: o.client_secret, refresh_token: o.refresh_token, grant_type: 'refresh_token' }),
  });
  if (!res.ok) throw new Error(`Gmail sign-in ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64 = (text: string) => b64url(new TextEncoder().encode(text)).replace(/-/g, '+').replace(/_/g, '/');
/** A header value that may hold non-ASCII (an accent in a name, curly quotes). */
const header = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);
const clean = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();

export interface Sent { id: string; threadId: string; messageId: string | null }

/** Sends a plain-text email; with `replyTo`, as a reply in that thread. */
export async function gmailSend(
  env: GmailEnv, to: string, subject: string, body: string,
  replyTo?: { threadId: string; messageId: string | null },
): Promise<Sent> {
  const access = await token(env);
  const from = env.GMAIL_FROM ?? 'hello@gardenwise.io';
  const lines = [
    `From: ${header(clean(from))}`,
    `To: ${clean(to)}`,
    `Subject: ${header(clean(subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    ...(replyTo?.messageId ? [`In-Reply-To: ${replyTo.messageId}`, `References: ${replyTo.messageId}`] : []),
    '',
    b64(body.replace(/\r?\n/g, '\r\n')).replace(/(.{76})/g, '$1\r\n'),
  ];
  const raw = b64url(new TextEncoder().encode(lines.join('\r\n')));
  const res = await fetch(`${API}/messages/send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw, ...(replyTo ? { threadId: replyTo.threadId } : {}) }),
  });
  if (!res.ok) throw new Error(`Gmail send ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const sent = (await res.json()) as { id: string; threadId: string };
  // The Message-ID header, so a follow-up threads properly in their inbox too.
  let messageId: string | null = null;
  try {
    const m = await fetch(`${API}/messages/${sent.id}?format=metadata&metadataHeaders=Message-ID`, { headers: { Authorization: `Bearer ${access}` } });
    const j = (await m.json()) as { payload?: { headers?: { name: string; value: string }[] } };
    messageId = j.payload?.headers?.find((h) => h.name.toLowerCase() === 'message-id')?.value ?? null;
  } catch { /* threads by threadId anyway */ }
  return { ...sent, messageId };
}

/** True when someone other than the founder has written in this thread. */
export async function gmailHasReply(env: GmailEnv, threadId: string): Promise<boolean> {
  const access = await token(env);
  const res = await fetch(`${API}/threads/${threadId}?format=metadata&metadataHeaders=From`, { headers: { Authorization: `Bearer ${access}` } });
  if (!res.ok) throw new Error(`Gmail thread ${res.status}`);
  const t = (await res.json()) as { messages?: { labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } }[] };
  return (t.messages ?? []).some((m) => !(m.labelIds ?? []).includes('SENT'));
}

/** The address Gmail will actually send from, to check the alias works. */
export async function gmailSendAs(env: GmailEnv): Promise<{ sendAsEmail: string; verificationStatus?: string; isDefault?: boolean }[]> {
  const access = await token(env);
  const res = await fetch(`${API}/settings/sendAs`, { headers: { Authorization: `Bearer ${access}` } });
  if (!res.ok) throw new Error(`Gmail settings ${res.status}`);
  return ((await res.json()) as { sendAs: { sendAsEmail: string; verificationStatus?: string; isDefault?: boolean }[] }).sendAs;
}
