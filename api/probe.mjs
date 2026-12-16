import crypto from 'node:crypto';
import { probe, tokenFrom } from '../lib/gateway.mjs';
export const config = { maxDuration: 60 };
function keyMatches(given, expected) {
  if (!given || !expected) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export async function GET(request) {
  const url = new URL(request.url);
  const k = request.headers.get('x-probe-key') || url.searchParams.get('k');
  if (!keyMatches(k, process.env.PROBE_KEY)) return new Response('not found', { status: 404 });
  const m = (url.searchParams.get('m') || '').split(',').filter(Boolean);
  return Response.json(await probe(tokenFrom(request), m));
}
