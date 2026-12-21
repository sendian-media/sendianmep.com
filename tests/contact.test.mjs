import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleContact } from '../src/lib/contact.mjs';

const env = { CONTACT_ENABLED: 'true', CONTACT_ALLOWED_ORIGINS: 'https://sendianmep.com', HUBSPOT_PORTAL_ID: '12345', HUBSPOT_CONTACT_FORM_ID: '12345678-1234-1234-1234-123456789abc', CONTACT_PRIVACY_TEXT: 'Approved test text', FORMS_ABUSE_PROTECTION_CONFIRMED: 'true' };
const body = { name: 'Test User', email: 'test@example.invalid', message: 'Test enquiry', consent: true, privacyText: 'Approved test text', website: '' };
const request = (data = body, options = {}) => new Request('https://sendianmep.com/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://sendianmep.com', ...options.headers }, body: typeof data === 'string' ? data : JSON.stringify(data) });
const deps = (overrides = {}) => ({ env, fetch: async () => new Response('{}', { status: 200 }), ...overrides });

test('accepts valid consent and saves to HubSpot before optional notification', async () => {
  const calls = [];
  const configured = { ...env, MAILJET_API_KEY: 'test', MAILJET_API_SECRET: 'test', MAILJET_FROM_EMAIL: 'sender@example.invalid', MAILJET_NOTIFICATION_TO: 'recipient@example.invalid' };
  const response = await handleContact(request(), deps({ env: configured, fetch: async (url, options) => { calls.push({ url, options }); return new Response(url.includes('mailjet') ? JSON.stringify({ Messages: [{ Status: 'success' }] }) : '{}', { status: 200 }); } }));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /^https:\/\/api\.hsforms\.com\//);
  assert.match(calls[1].url, /^https:\/\/api\.mailjet\.com\//);
  assert.equal(JSON.parse(calls[0].options.body).legalConsentOptions.consent.text, env.CONTACT_PRIVACY_TEXT);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Mailjet accepts multiple configured recipients without Redis', async () => {
  const configured = { ...env, MAILJET_API_KEY: 'test', MAILJET_API_SECRET: 'test', MAILJET_FROM_EMAIL: 'sender@example.invalid', MAILJET_NOTIFICATION_TO: 'one@example.invalid, two@example.invalid' };
  let notification;
  const response = await handleContact(request(), deps({ env: configured, fetch: async (url, options) => {
    if (url.includes('mailjet')) notification = JSON.parse(options.body);
    return Response.json(url.includes('mailjet') ? { Messages: [{ Status: 'success' }] } : {});
  } }));
  assert.equal(response.status, 200);
  assert.deepEqual(notification.Messages[0].To, [{ Email: 'one@example.invalid' }, { Email: 'two@example.invalid' }]);
});

test('invalid, oversized, forged-origin, and honeypot requests make no provider calls', async () => {
  let calls = 0;
  const d = deps({ fetch: async () => { calls++; return new Response(); } });
  for (const [req, status] of [
    [request({ ...body, consent: false }), 400],
    [request({ ...body, privacyText: 'wrong' }), 400],
    [request({ ...body, email: ['bad'] }), 400],
    [request({ ...body, unknown: 'x' }), 400],
    [request('{bad'), 400],
    [request({ ...body, message: 'x'.repeat(17000) }), 413],
    [request(body, { headers: { Origin: 'https://elsewhere.invalid' } }), 403],
    [request(body, { headers: { 'Content-Type': 'text/plain' } }), 415],
    [request({ ...body, website: 'spam' }), 200],
  ]) assert.equal((await handleContact(req, d)).status, status);
  assert.equal(calls, 0);
});

test('fails closed for missing configuration or unconfirmed hosting abuse controls', async () => {
  let calls = 0;
  const provider = async () => { calls++; return new Response(); };
  assert.equal((await handleContact(request(), deps({ env: {}, fetch: provider }))).status, 403);
  assert.equal((await handleContact(request(), deps({ env: { ...env, FORMS_ABUSE_PROTECTION_CONFIRMED: 'false' }, fetch: provider }))).status, 503);
  assert.equal((await handleContact(request(), deps({ env: { ...env, HUBSPOT_CONTACT_FORM_ID: '' }, fetch: provider }))).status, 503);
  assert.equal(calls, 0);
});

test('CRM failure prevents notification; notification failure preserves accepted result', async () => {
  let calls = 0;
  const configured = { ...env, MAILJET_API_KEY: 'a', MAILJET_API_SECRET: 'b', MAILJET_FROM_EMAIL: 'sender@example.invalid', MAILJET_NOTIFICATION_TO: 'recipient@example.invalid' };
  let response = await handleContact(request(), deps({ env: configured, fetch: async () => { calls++; return new Response('', { status: 500 }); } }));
  assert.equal(response.status, 502); assert.equal(calls, 1);
  calls = 0;
  response = await handleContact(request(), deps({ env: configured, fetch: async () => { calls++; return new Response('', { status: calls === 1 ? 200 : 500 }); } }));
  assert.equal(response.status, 200); assert.equal(calls, 2);
});
