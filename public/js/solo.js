// Solo play: the real room rules running inside the page, dressed up as a WebSocket so the game cannot tell the difference.
import { Room } from './shared/room.js';

const GAP_MS = 2500;   // the room looks at the clock at least once a second, so a bigger gap means the device was asleep

// Clock for the room. It stands still while the tab is hidden and skips over sleep, so nothing jumps and nobody is dropped.
function pausableClock() {
  let real = performance.now(), t = Date.now(), paused = false;
  const now = () => {
    const r = performance.now(), d = r - real; real = r;
    if (!paused && d > 0 && d < GAP_MS) t += d;
    return t;
  };
  return { now, pause(on) { now(); paused = on; }, get paused() { return paused; } };
}

export function soloSocket() {
  const doc = typeof document === 'undefined' ? null : document, clock = pausableClock();
  const room = new Room('SOLO', { now: clock.now });
  let link = null, deaf = false, stopped = false;

  // Events go out as microtasks: always after the current code, in order, and never slowed down like timers are in a hidden tab.
  const tell = data => queueMicrotask(() => { if (!deaf && ws.onmessage) ws.onmessage({ data }); });
  const finish = (code, reason) => queueMicrotask(() => { ws.readyState = 3; if (ws.onclose) ws.onclose({ code, reason, wasClean: true }); });
  // The page treats a silent connection as lost, so on waking up it hears something before any of its timers run.
  const onVis = () => { clock.pause(!!doc.hidden); if (!doc.hidden && ws.readyState === 1) tell('{"t":"pong","c":0}'); };

  function stop() {
    if (stopped) return;
    stopped = true;
    if (doc) doc.removeEventListener('visibilitychange', onVis);
    if (link) link.onClose();
    room.stopLoop(); room.stopHousekeeping();
    clearTimeout(room.roomT); room.roomT = null;
  }

  const ws = {
    readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null,
    send(s) {
      if (ws.readyState === 0) throw new Error('The solo game is not open yet');
      if (ws.readyState !== 1) return;                       // like a real socket: messages after close go nowhere
      let ping = null; if (s.startsWith('{"t":"ping"')) try { ping = JSON.parse(s); } catch (_) {}
      if (ping) {
        // While the clock stands still the room would count every ping in the same second and call it a flood.
        if (clock.paused) { tell(JSON.stringify({ t: 'pong', c: Number.isFinite(ping.c) ? ping.c : 0 })); return; }
        room.activeAt = clock.now();                         // solo costs nothing, so a long tea break never closes the room
      }
      link.onMessage(s);
    },
    close(code = 1005, reason = '') {
      deaf = true;                                           // nothing more reaches a page that has left
      if (ws.readyState >= 2) return;
      ws.readyState = 2; stop(); finish(code, reason);
    }
  };
  // The room's end of the connection.
  const sock = {
    send: tell,
    close(code = 1005, reason = '') { if (ws.readyState >= 2) return; ws.readyState = 2; finish(code, reason); queueMicrotask(stop); }
  };

  if (doc) { clock.pause(!!doc.hidden); doc.addEventListener('visibilitychange', onVis); }
  queueMicrotask(() => {
    if (ws.readyState !== 0) return;                         // closed before it opened
    link = room.connect(sock); ws.readyState = 1;
    if (ws.onopen) ws.onopen({});
  });
  return ws;
}
