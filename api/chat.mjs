import { answer } from '../lib/rag.mjs';
import { tokenFrom } from '../lib/gateway.mjs';
export const config = { maxDuration: 60 };
export async function POST(request) {
  let body; try { body = await request.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const q = String(body?.question || '').trim().slice(0, 1000);
  if (!q) return Response.json({ error: 'Pergunta vazia' }, { status: 400 });
  const token = tokenFrom(request);
  if (!token) return Response.json({ error: 'IA não configurada: defina AI_GATEWAY_API_KEY ou rode na Vercel (OIDC).' }, { status: 500 });
  try { return Response.json(await answer(q, Array.isArray(body.history) ? body.history : [], token)); }
  catch (e) { console.error(e); return Response.json({ error: 'Falha ao consultar a IA. Tente novamente.', detail: String(e.message).slice(0, 300) }, { status: 502 }); }
}
