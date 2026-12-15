// Live Swiggy MCP access (Food server). Read-only tools only.
import { writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';

const MCP_URL = 'https://mcp.swiggy.com/food';
const ALLOWED = new Set(['get_addresses', 'search_restaurants', 'get_restaurant_menu']);

// OAuth state (client registration, tokens, PKCE verifier) persisted so login survives restarts.
class FileAuthProvider {
  constructor(root, redirectUrl) {
    this.file = path.join(root, '.mcp-auth.json');
    this.redirect = redirectUrl;
    this.state_ = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : {};
    this.authUrl = null;
  }
  get redirectUrl() { return this.redirect; }
  get clientMetadata() {
    return { client_name: 'Campus Run prototype', redirect_uris: [this.redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
  }
  async save() { await writeFile(this.file, JSON.stringify(this.state_), { mode: 0o600 }); }
  clientInformation() { return this.state_.client; }
  async saveClientInformation(c) { this.state_.client = c; await this.save(); }
  tokens() { return this.state_.tokens; }
  async saveTokens(t) { this.state_.tokens = t; await this.save(); }
  async saveCodeVerifier(v) { this.state_.verifier = v; await this.save(); }
  codeVerifier() { return this.state_.verifier; }
  redirectToAuthorization(url) { this.authUrl = url.toString(); }
  async invalidateCredentials(scope) {
    if (scope === 'all' || scope === 'tokens') delete this.state_.tokens;
    if (scope === 'all' || scope === 'client') delete this.state_.client;
    await this.save();
  }
  get hasTokens() { return Boolean(this.state_.tokens); }
}

// Parses menu text like: "  - Dal tadka - ₹239 | Veg, Bestseller [image: https://...] (ID: 184898646)"
export function parseMenuText(text) {
  const items = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*-\s+(.+?)\s+-\s+₹(\d+(?:\.\d+)?)\s*\|\s*(.*?)\s*(?:\[image:\s*([^\]]+)\])?\s*\(ID:\s*(\d+)\)/);
    if (!m) continue;
    const item = { id: m[5], name: m[1], appPrice: Number(m[2]), veg: /\bVeg\b/.test(m[3]) && !/Non-veg/i.test(m[3]) };
    if (m[4]) item.imageUrl = m[4].trim();
    if (/Bestseller/i.test(m[3])) item.bestseller = true;
    items.set(m[5], item);
  }
  return [...items.values()];
}

export function createMcp(root, port) {
  const provider = new FileAuthProvider(root, `http://localhost:${port}/auth/callback`);
  const transport = () => new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: provider });

  async function connect() {
    const client = new Client({ name: 'campus-run', version: '0.1.0' });
    await client.connect(transport());
    return client;
  }

  // Returns the Swiggy login URL to send the user to.
  async function loginUrl() {
    provider.authUrl = null;
    try { (await connect()).close(); return null; } catch (e) {
      if (e instanceof UnauthorizedError && provider.authUrl) return provider.authUrl;
      throw e;
    }
  }

  async function finishLogin(code) { await transport().finishAuth(code); }

  async function call(client, name, args) {
    if (!ALLOWED.has(name)) throw new Error(`Tool not allowed: ${name}`);
    const res = await client.callTool({ name, arguments: args });
    if (res.isError) throw new Error(`${name} failed: ${res.content?.[0]?.text ?? 'unknown error'}`);
    return res;
  }

  const textOf = (res) => res.content?.map((c) => c.text ?? '').join('\n') ?? '';
  const jsonOf = (res) => {
    if (res.structuredContent) return res.structuredContent;
    const t = textOf(res);
    return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  };

  async function fetchLive({ addressMatch, partnerName }) {
    const client = await connect();
    const mcpLog = [];
    const timed = async (tool, args, summarize) => {
      const t0 = Date.now();
      const res = await call(client, tool, args);
      mcpLog.push({ tool, ms: Date.now() - t0, summary: summarize(res) });
      return res;
    };
    try {
      const addrsRes = await timed('get_addresses', {}, (r) => `${(jsonOf(r).addresses ?? []).length} saved addresses`);
      const addrs = jsonOf(addrsRes).addresses ?? [];
      const addr = addrs.find((a) => new RegExp(addressMatch, 'i').test(`${a.addressLine} ${a.addressTag ?? ''}`));
      if (!addr) throw new Error(`No saved address matches "${addressMatch}". Add your campus address in the Swiggy app.`);

      const seen = new Map();
      for (const query of ['biryani', 'chinese', 'restaurant']) {
        const sr = await timed('search_restaurants', { addressId: addr.id, query }, (r) => `query="${query}" → ${(jsonOf(r).restaurants ?? []).length} found`);
        const found = jsonOf(sr).restaurants ?? [];
        found.forEach((r) => seen.set(r.id, r));
      }
      const restaurants = [...seen.values()].map((r) => ({
        id: r.id, name: r.name, cuisines: r.cuisines, avgRating: r.avgRating, distanceKm: r.distanceKm,
        deliveryTimeRange: r.deliveryTimeRange, costForTwo: r.costForTwo, availabilityStatus: r.availabilityStatus,
        imageUrl: r.imageUrl,
        partner: r.name === partnerName,
      }));
      const partner = restaurants.find((r) => r.partner);
      if (!partner) throw new Error(`${partnerName} not found in live search results.`);

      const menu = new Map();
      for (let page = 1; page <= 25; page++) {
        const mr = await timed('get_restaurant_menu', { addressId: addr.id, restaurantId: partner.id, page }, (r) => `page ${page} → ${parseMenuText(textOf(r)).length} dishes`);
        const text = textOf(mr);
        parseMenuText(text).forEach((i) => menu.set(i.id, i));
        if (!/Use page=\d+/.test(text)) break;
      }
      return { addressLabel: addr.addressTag ?? 'saved address', restaurants, partnerId: partner.id, menu: [...menu.values()], mcpLog };
    } finally {
      client.close();
    }
  }

  return { provider, loginUrl, finishLogin, fetchLive };
}
