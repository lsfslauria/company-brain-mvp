import { status } from '../lib/rag.mjs';
export async function GET() { return Response.json(await status()); }
