// Cloudflare entry point.
//  - Game files in /public are served directly by Cloudflare's static assets.
//  - /ws opens a WebSocket to a room. Each room is one Durable Object, so everyone
//    in the same room talks to the same little server that runs the game loop.
import { DurableObject } from 'cloudflare:workers';
import { Room } from './room.js';
import { CLOSE } from '../public/js/shared/config.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';          // no I or O, they look like 1 and 0
const CODE = /^[A-HJ-NP-Z]{4}$/;
const ROOM_TTL = 6 * 3600 * 1000;                     // a room code stays valid this long after its last visitor
const randomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => LETTERS[b % LETTERS.length]).join('');

// Room creation limit. Every new room costs part of the daily allowance all players share; joining is never limited.
// The first limit is per visitor. Many Indian phones share one IP address, so a visitor is the address plus the
// browser's id (if the page sends ?dev=) or else its User-Agent. Both are easy to fake, so a looser limit covers the address.
const PER_VISITOR = 5, PER_IP = 20;                   // a minute; keep the same as "ratelimits" in wrangler.jsonc
const seen = new Map();                               // stand-in counter, used when Cloudflare's limiter is missing or fails
async function under(limiter, key, max) {
  if (limiter) try { return (await limiter.limit({ key })).success; } catch (_) {}
  const now = Date.now(); let e = seen.get(key);
  if (!e || now - e.at >= 60000) {
    if (seen.size >= 2000) seen.clear();
    seen.set(key, e = { at: now, n: 0 });
  }
  return ++e.n <= max;
}
// An IPv6 visitor owns a whole /64 network, so only that first half counts.
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.toLowerCase().split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  while (b !== undefined && head.length + tail.length < 8) head.push('0');
  return [...head, ...tail].slice(0, 4).map(h => h.replace(/^0+(?=.)/, '')).join(':');
}
async function mayCreate(request, url, env) {
  const ip = network(request.headers.get('CF-Connecting-IP') || ''), dev = url.searchParams.get('dev') || '';
  const who = /^[\w-]{8,64}$/.test(dev) ? dev : (request.headers.get('User-Agent') || '').slice(0, 300);
  // Visitor first: someone already over their own limit doesn't use up the share of others on the same address.
  return await under(env.CREATE_VISITOR, 'v ' + ip + ' ' + who, PER_VISITOR) && under(env.CREATE_IP, 'ip ' + ip, PER_IP);
}
// A browser can't read why a WebSocket was refused, so accept it, say why, and close it.
function refuse(server, code, why, m) { server.send(JSON.stringify({ t: 'error', m })); server.close(code, why); }

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      // Only pages served from this same address may open game connections,
      // so other websites can't spend this game's free allowance from their visitors' browsers.
      const origin = request.headers.get('Origin');
      if (origin) { let host = ''; try { host = new URL(origin).host; } catch (_) {} if (host !== url.host) return new Response('Forbidden', { status: 403 }); }
      let code = (url.searchParams.get('room') || '').toUpperCase();
      if (url.searchParams.get('create') === '1') {
        if (!await mayCreate(request, url, env)) {
          const { 0: client, 1: server } = new WebSocketPair();
          server.accept();
          refuse(server, CLOSE.tooMany, 'too many rooms', 'Too many new rooms just now. Wait a minute and try again, or join a friend\'s room.');
          return new Response(null, { status: 101, webSocket: client });
        }
        // Pick a fresh code that no live room is using.
        code = '';
        for (let i = 0; i < 6 && !code; i++) {
          const c = randomCode(), res = await env.ROOMS.get(env.ROOMS.idFromName(c)).fetch('https://room/claim', { method: 'POST' });
          if (res.ok) code = c;
        }
        if (!code) return new Response('Could not create a room, try again', { status: 503 });
      } else if (!CODE.test(code)) {
        return new Response('Room codes are 4 letters', { status: 400 });
      }
      const to = new URL(request.url); to.search = '?room=' + code;
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(to, request));
    }
    if (url.pathname === '/healthz') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
    return env.ASSETS.fetch(request);
  }
};

export class KiteRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.claimedAt = 0;   // set when this code was created in this run of the object
    this.alive = 0;       // last visit we saved, so a restart (deploy) can bring the room back
  }

  // Once a code has expired, wipe its record, so old rooms never fill up the free storage.
  async alarm() {
    const alive = Math.max(this.alive, (await this.ctx.storage.get('alive')) || 0), busy = this.room && (this.room.players.size || this.room.conns.size);
    if (busy || Date.now() - alive < ROOM_TTL) { await this.ctx.storage.setAlarm((busy ? Date.now() : alive) + ROOM_TTL + 60000); return; }
    this.room = null; this.alive = this.claimedAt = 0;
    await this.ctx.storage.deleteAll();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/claim') {
      const busy = (this.room && (this.room.players.size || this.room.conns.size)) || Date.now() - this.claimedAt < 60000;
      if (busy) return new Response('in use', { status: 409 });
      this.claimedAt = this.alive = Date.now();
      this.room = null;
      await this.ctx.storage.put('alive', this.alive);
      await this.ctx.storage.setAlarm(this.alive + ROOM_TTL + 60000);
      return new Response('ok');
    }

    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const code = url.searchParams.get('room') || '';
    if (!this.room) {
      if (!this.alive) this.alive = (await this.ctx.storage.get('alive')) || 0;
      if (!this.alive || Date.now() - this.alive > ROOM_TTL) {
        refuse(server, CLOSE.noRoom, 'no such room', `No room called ${code}. Check the code, or create a new room.`);
        return new Response(null, { status: 101, webSocket: client });
      }
      // Created in this run, or brought back after Cloudflare restarted the object (for example a deploy).
      this.room = new Room(code, { restored: !this.claimedAt });
    }
    if (Date.now() - this.alive > 10 * 60000) { this.alive = Date.now(); this.ctx.storage.put('alive', this.alive); }
    const conn = this.room.connect({ send: s => server.send(s), close: (c, r) => server.close(c, r) });
    server.addEventListener('message', e => conn.onMessage(typeof e.data === 'string' ? e.data : ''));
    server.addEventListener('close', () => { conn.onClose(); try { server.close(1000, 'bye'); } catch (_) {} });
    server.addEventListener('error', () => conn.onClose());
    return new Response(null, { status: 101, webSocket: client });
  }
}
