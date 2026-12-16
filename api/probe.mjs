import { probe } from '../lib/gateway.mjs';
import { tokenFrom } from '../lib/gateway.mjs';
export const config = { maxDuration: 60 };
export async function GET(request) {
  const k = new URL(request.url).searchParams.get('k');
  if (!process.env.PROBE_KEY || k !== process.env.PROBE_KEY) return new Response('not found', { status: 404 });
  const m = (new URL(request.url).searchParams.get('m') || '').split(',').filter(Boolean);
  return Response.json(await probe(tokenFrom(request), m));
}
