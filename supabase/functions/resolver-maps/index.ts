// Edge Function: convierte enlaces cortos de Google Maps (maps.app.goo.gl, share.google, goo.gl/maps) en coordenadas.
// Solo la puede usar un usuario con sesión; solo sigue enlaces de dominios de Google.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const OK = /^(maps\.app\.goo\.gl|goo\.gl|share\.google|(www\.|maps\.)?google\.[a-z.]+|g\.co)$/i;

function coords(t: string): [number, number] | null {
  const d = decodeURIComponent(t);
  const pats = [/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /[?&](?:q|ll|query|center|destination)=(-?\d{1,2}\.\d+)[, ](-?\d{1,3}\.\d+)/, /\/place\/(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/];
  for (const p of pats) { const m = d.match(p); if (m) { const la = +m[1], lo = +m[2]; if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) return [la, lo]; } }
  return null;
}

async function resolver(u: string): Promise<[number, number] | null> {
  let url = u;
  for (let i = 0; i < 6; i++) {
    let h: URL; try { h = new URL(url); } catch { return null; }
    if (h.protocol !== 'https:' || !OK.test(h.hostname)) return null;
    const c = coords(url); if (c) return c;
    const r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; resolver)' } });
    const loc = r.headers.get('location');
    if (loc) { url = new URL(loc, url).toString(); continue; }
    const body = (await r.text()).slice(0, 400000); return coords(body);
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: who } = await admin.auth.getUser((req.headers.get('Authorization') || '').replace('Bearer ', ''));
    if (!who?.user) return json({ error: 'Sesión inválida' }, 401);
    const b = await req.json(); const urls: string[] = [...new Set((b.urls || []) as string[])].slice(0, 60);
    const out: Record<string, [number, number] | null> = {};
    for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(async (u) => { try { out[u] = await resolver(u); } catch { out[u] = null; } }));
    return json({ coords: out });
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
