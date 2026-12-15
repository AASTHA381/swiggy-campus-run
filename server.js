import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcp } from './mcp.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3100);
const ADDRESS_MATCH = process.env.CAMPUS_ADDRESS_MATCH ?? 'Jadcherla';
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const readJson = async (f) => JSON.parse(await readFile(path.join(root, 'data', f), 'utf8'));

const mcp = createMcp(root, PORT);
let cache = null;

// Live restaurants and app prices from the Swiggy Food MCP, merged with the printed campus prices.
export function mergeLive(snapshot, campus, live) {
  const menu = live.menu
    .filter((m) => campus.prices[m.name.toLowerCase()] !== undefined)
    .map((m) => ({ ...m, campusPrice: campus.prices[m.name.toLowerCase()] }));
  // Keep secondary partner restaurant (Pista House) from snapshot so multi-restaurant pooling works in live mode too.
  const menus = { ...snapshot.menus, [live.partnerId]: menu };
  const ids = new Set(Object.values(menus).flat().map((m) => m.id));
  const keep = (list) => list.map((s) => ({ ...s, items: s.items.filter((id) => ids.has(id)) })).filter((s) => s.items.length);
  const partnerIds = new Set([...(snapshot.partnerIds ?? []), live.partnerId]);
  const liveById = new Map(live.restaurants.map((r) => [r.id, r]));
  const restaurants = live.restaurants.map((r) => ({ ...r, partner: partnerIds.has(r.id) }));
  for (const r of snapshot.restaurants) {
    if (r.partner && !liveById.has(r.id)) restaurants.splice(1, 0, r);
  }
  return {
    ...snapshot,
    source: 'live',
    addressLabel: live.addressLabel,
    partnerId: live.partnerId,
    restaurants,
    menus,
    mcpLog: live.mcpLog ?? [],
    seedStudents: keep(snapshot.seedStudents),
    joinWaves: (snapshot.joinWaves ?? []).map(keep).filter((w) => w.length),
  };
}

// Hand-captured from the Swiggy Food MCP on 7 Dec 2026 (see data/mcp-snapshot.json). No timings: none were recorded.
const SNAPSHOT_MCP_LOG = [
  { tool: 'get_addresses', summary: 'Saved campus address: NMIMS University, Jadcherla', mode: 'captured' },
  { tool: 'search_restaurants', summary: 'query="biryani" → 4 kitchens kept (9.7–11.0 km)', mode: 'captured' },
  { tool: 'get_restaurant_menu', summary: '#1234390 + #1385917 → 25 dishes with app prices', mode: 'captured' },
];

async function campusRunData() {
  const snapshot = await readJson('mcp-snapshot.json');
  const campus = await readJson('campus-prices.json');
  if (!mcp.provider.hasTokens) return { ...snapshot, source: 'snapshot', needsLogin: true, mcpLog: SNAPSHOT_MCP_LOG };
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.data;
  try {
    const live = await mcp.fetchLive({ addressMatch: ADDRESS_MATCH, partnerName: campus.restaurantName });
    cache = { at: Date.now(), data: mergeLive(snapshot, campus, live) };
    return cache.data;
  } catch (e) {
    console.error('Live MCP failed:', e.message);
    return { ...snapshot, source: 'snapshot', liveError: e.message, mcpLog: SNAPSHOT_MCP_LOG };
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/campus-run') {
        if (url.searchParams.get('refresh') === '1') cache = null;
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(await campusRunData()));
      }
      if (url.pathname === '/auth/login') {
        const target = await mcp.loginUrl();
        res.writeHead(302, { location: target ?? '/' });
        return res.end();
      }
      if (url.pathname === '/auth/callback') {
        const code = url.searchParams.get('code');
        if (!code) { res.writeHead(400); return res.end('Missing code'); }
        await mcp.finishLogin(code);
        cache = null;
        res.writeHead(302, { location: '/' });
        return res.end();
      }
      const rel = url.pathname === '/' ? 'index.html' : url.pathname === '/driver' ? 'driver.html' : url.pathname.slice(1);
      const file = path.join(root, 'public', rel);
      if (!file.startsWith(path.join(root, 'public'))) { res.writeHead(403); return res.end('Forbidden'); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch (e) {
      console.error(e);
      res.writeHead(e.code === 'ENOENT' ? 404 : 500);
      res.end(e.code === 'ENOENT' ? 'Not found' : `Error: ${e.message}`);
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer().listen(PORT, () => console.log(`Campus Run prototype: http://localhost:${PORT}`));
}
