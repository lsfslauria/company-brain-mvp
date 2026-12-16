import { answer } from '../lib/rag.mjs';
import { tokenFrom } from '../lib/gateway.mjs';
export const config = { maxDuration: 60 };
export async function POST(request) {
  let body; try { body = await request.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const q = String(body?.question || '').trim().slice(0, 1000);
  if (!q) return Response.json({ error: 'Pergunta vazia' }, { status: 400 });
  const token = tokenFrom(request);
  if (!token) return Response.json({ error: 'IA não configurada: defina AI_GATEWAY_API_KEY ou rode na Vercel (OIDC).' }, { status: 500 });
  const history = Array.isArray(body?.history)
    ? body.history
        .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-4)
        .map(m => ({ role: m.role, content: m.content.slice(0, 1000) }))
    : [];
  try { return Response.json(await answer(q, history, token)); }
  catch (e) { console.error(e); return Response.json({ error: 'Falha ao consultar a IA. Tente novamente.', detail: String(e.message).slice(0, 300) }, { status: 502 }); }
}
