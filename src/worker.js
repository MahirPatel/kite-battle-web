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

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/claim') {
      const busy = (this.room && (this.room.players.size || this.room.conns.size)) || Date.now() - this.claimedAt < 60000;
      if (busy) return new Response('in use', { status: 409 });
      this.claimedAt = this.alive = Date.now();
      this.room = null;
      await this.ctx.storage.put('alive', this.alive);
      return new Response('ok');
    }

    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const code = url.searchParams.get('room') || '';
    if (!this.room) {
      if (!this.alive) this.alive = (await this.ctx.storage.get('alive')) || 0;
      if (!this.alive || Date.now() - this.alive > ROOM_TTL) {
        server.send(JSON.stringify({ t: 'error', m: `No room called ${code}. Check the code, or create a new room.` }));
        server.close(CLOSE.noRoom, 'no such room');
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
