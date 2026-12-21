const MAX_BYTES = 16_384;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEYS = new Set(['name', 'email', 'message', 'consent', 'privacyText', 'website']);
const json = (data, status) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function readBody(request) {
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BYTES)) throw new RangeError();
  if (!request.body) throw new SyntaxError();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export async function handleContact(request, { env, fetch: providerFetch }) {
  if (request.method !== 'POST') return json({ message: 'Method not allowed.' }, 405);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json({ message: 'Unsupported content type.' }, 415);
  const origins = (env.CONTACT_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('origin');
  if (!origin || !origins.includes(origin)) return json({ message: 'Request origin not allowed.' }, 403);
  if (env.CONTACT_ENABLED !== 'true' || !/^\d+$/.test(env.HUBSPOT_PORTAL_ID || '') || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(env.HUBSPOT_CONTACT_FORM_ID || '') || !env.CONTACT_PRIVACY_TEXT || env.FORMS_ABUSE_PROTECTION_CONFIRMED !== 'true') {
    return json({ message: 'The contact form is unavailable. Please email us directly.' }, 503);
  }
  let data;
  try { data = await readBody(request); }
  catch (error) { return json({ message: error instanceof RangeError ? 'Request too large.' : 'Invalid request.' }, error instanceof RangeError ? 413 : 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some((key) => !KEYS.has(key)) || Object.values(data).some((value) => typeof value !== 'string' && typeof value !== 'boolean')) return json({ message: 'Invalid request.' }, 400);
  if (typeof data.website !== 'string') return json({ message: 'Invalid request.' }, 400);
  if (data.website.trim()) return json({ message: 'Thank you.' }, 200);
  const { consent, privacyText } = data;
  if (typeof data.name !== 'string' || typeof data.email !== 'string' || typeof data.message !== 'string' || consent !== true || privacyText !== env.CONTACT_PRIVACY_TEXT) return json({ message: 'Please check the form and privacy agreement.' }, 400);
  const name = data.name.trim(), email = data.email.trim(), message = data.message.trim();
  if (!name || name.length > 200 || !email || email.length > 254 || !EMAIL.test(email) || !message || message.length > 5000 || /[\x00-\x1f\x7f]/.test(name + email) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message)) return json({ message: 'Please check the form fields.' }, 400);
  const fields = [{ name: 'firstname', value: name }, { name: 'email', value: email }, { name: 'message', value: message }];
  let result;
  try {
    result = await providerFetch(`https://api.hsforms.com/submissions/v3/integration/submit/${env.HUBSPOT_PORTAL_ID}/${env.HUBSPOT_CONTACT_FORM_ID}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields, legalConsentOptions: { consent: { consentToProcess: true, text: env.CONTACT_PRIVACY_TEXT, communications: [] } } }),
      signal: AbortSignal.timeout(10_000), redirect: 'error',
    });
  } catch { return json({ message: 'We could not confirm your submission. Please contact us directly before retrying.' }, 502); }
  if (!result.ok) return json({ message: 'We could not confirm your submission. Please contact us directly before retrying.' }, 502);
  const notification = [env.MAILJET_API_KEY, env.MAILJET_API_SECRET, env.MAILJET_FROM_EMAIL, env.MAILJET_NOTIFICATION_TO];
  const recipients = (env.MAILJET_NOTIFICATION_TO || '').split(',').map((email) => email.trim());
  if (notification.every(Boolean) && EMAIL.test(env.MAILJET_FROM_EMAIL) && recipients.every((email) => EMAIL.test(email))) {
    try {
      const response = await providerFetch('https://api.mailjet.com/v3.1/send', {
        method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.MAILJET_API_KEY}:${env.MAILJET_API_SECRET}`).toString('base64')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ Messages: [{ From: { Email: env.MAILJET_FROM_EMAIL, Name: env.MAILJET_FROM_NAME || 'Sendian MEP' }, To: recipients.map((Email) => ({ Email })), Subject: 'Sendian MEP website enquiry', TextPart: `Name: ${name}\nEmail: ${email}\n\n${message}` }] }),
        signal: AbortSignal.timeout(10_000), redirect: 'error',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.Messages?.length || body.Messages.some((item) => item.Status !== 'success')) console.error('Contact notification failed after CRM acceptance.');
    } catch { console.error('Contact notification failed after CRM acceptance.'); }
  }
  return json({ message: 'Your enquiry was submitted.' }, 200);
}
