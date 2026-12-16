import test from 'node:test';
import assert from 'node:assert/strict';
import { POST as chatPost } from '../api/chat.mjs';
import { GET as probeGet } from '../api/probe.mjs';

test('api/chat rejeita JSON inválido, pergunta vazia e ausência de token', async () => {
  const badJson = await chatPost(new Request('http://localhost/api/chat', { method: 'POST', body: '{' }));
  assert.equal(badJson.status, 400);

  const emptyQ = await chatPost(
    new Request('http://localhost/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '   ' }),
    })
  );
  assert.equal(emptyQ.status, 400);

  const oldKey = process.env.AI_GATEWAY_API_KEY;
  const oldOidc = process.env.VERCEL_OIDC_TOKEN;
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;
  try {
    const noToken = await chatPost(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Qual o estoque?' }),
      })
    );
    assert.equal(noToken.status, 500);
  } finally {
    if (oldKey !== undefined) process.env.AI_GATEWAY_API_KEY = oldKey;
    if (oldOidc !== undefined) process.env.VERCEL_OIDC_TOKEN = oldOidc;
  }
});

test('api/probe exige PROBE_KEY válida', async () => {
  const oldProbe = process.env.PROBE_KEY;
  process.env.PROBE_KEY = 'secret-test-key';
  try {
    const denied = await probeGet(new Request('http://localhost/api/probe'));
    assert.equal(denied.status, 404);

    const wrongLen = await probeGet(
      new Request('http://localhost/api/probe', { headers: { 'x-probe-key': 'short' } })
    );
    assert.equal(wrongLen.status, 404);
  } finally {
    if (oldProbe === undefined) delete process.env.PROBE_KEY;
    else process.env.PROBE_KEY = oldProbe;
  }
});
