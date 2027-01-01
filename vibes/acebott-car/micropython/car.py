# ACEBOTT QD001 car, Shield V2.0: web controller, IR remote, sensors and auto-stop, in MicroPython.
# Made by tools/build.mjs from micropython/car.src.py and controller.html: change those, not car.py.

# ---- Fill these in. Keep the filled-in copy off the internet. ----
WIFI_NAME = ""          # your 2.4 GHz Wi-Fi. Empty: the car makes its own network
WIFI_PASSWORD = ""
CAR_PASSWORD = ""       # you choose it, 8 to 63 characters. Opens the controller (user name: car) and the car's own network
# ------------------------------------------------------------------

import time, os, network
from machine import Pin, PWM, ADC, UART
try:
    import asyncio
except ImportError:
    import uasyncio as asyncio
try:
    import hashlib
except ImportError:
    import uhashlib as hashlib

CAR_NAME = "acebott"
HOST, PORT = "0.0.0.0", 80   # the Wi-Fi is the only network here, and every request needs the password
WEB_HOLD, IR_HOLD = 500, 250   # the car stops this many ms after the last order
IR_SPEED = 70

PAGE = b"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#14181d">
<link rel="icon" href="data:,">
<title>Car</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;min-height:100vh;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 20px max(14px,env(safe-area-inset-left));background:#14181d;color:#e9edf1;font:16px/1.35 system-ui,sans-serif;-webkit-user-select:none;user-select:none}
main{max-width:920px;margin:auto;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
header{display:flex;justify-content:space-between;align-items:center;max-width:920px;margin:0 auto 12px}
h1{font-size:20px;margin:0}
#link{font-size:14px;color:#ff9d8a}#link.on{color:#8fe3b0}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:420px;width:100%;margin:auto}
button{font:inherit;color:inherit;background:#28303a;border:0;border-radius:12px;min-height:48px;padding:0 12px;cursor:pointer}
.pad button{min-height:0;height:clamp(64px,13vh,96px);touch-action:none;font-size:26px}
.pad button.minor{background:#1e242c;color:#9fabb8;font-size:20px}
.pad .stop{background:#b3392c;font-size:17px;font-weight:600}
button:active,button.on{background:#f2b632;color:#14181d}
.pad .stop:active{background:#ff6a58}
button:focus-visible,input:focus-visible{outline:3px solid #7cc4ff;outline-offset:2px}
.side{display:grid;gap:16px;align-content:start}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px}
label{display:grid;grid-template-columns:1fr auto;gap:4px;font-size:15px}
input{grid-column:1/3;width:100%;height:32px;margin:0;accent-color:#f2b632}
.bar{height:10px;border-radius:5px;background:#28303a;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:#7cc4ff}
.bar.near i{background:#ff6a58}
.line{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13px;color:#9fabb8}
b{font-weight:600;font-variant-numeric:tabular-nums;color:#e9edf1}
.keys{font-size:13px;color:#9fabb8;margin:0;display:none}
@media(min-width:680px){main{grid-template-columns:1.1fr 1fr;align-items:center}}
@media(hover:hover){.keys{display:block}}
@media(max-height:480px){header{margin-bottom:6px}.pad button{height:18vh}.side{gap:8px}}
</style>
<header><h1>Car</h1><span id="link" role="status">Connecting</span></header>
<main>
<div class="pad">
<button class="minor" data-go="-1,1,0" aria-label="Forward and left">&#8598;</button>
<button data-go="0,1,0" aria-label="Forward">&#8593;</button>
<button class="minor" data-go="1,1,0" aria-label="Forward and right">&#8599;</button>
<button data-go="-1,0,0" aria-label="Slide left">&#8592;</button>
<button class="stop" id="stop">Stop</button>
<button data-go="1,0,0" aria-label="Slide right">&#8594;</button>
<button class="minor" data-go="-1,-1,0" aria-label="Back and left">&#8601;</button>
<button data-go="0,-1,0" aria-label="Back">&#8595;</button>
<button class="minor" data-go="1,-1,0" aria-label="Back and right">&#8600;</button>
<button data-go="0,0,-1" aria-label="Turn left">&#8634;</button>
<button id="horn" style="font-size:17px">Horn</button>
<button data-go="0,0,1" aria-label="Turn right">&#8635;</button>
</div>
<div class="side">
<label>Speed <b id="speedv">50%</b><input id="speed" type="range" min="10" max="100" step="10" value="50"></label>
<div><label>Distance ahead <b id="cm">-</b></label><div class="bar" id="bar"><i></i></div></div>
<label>Head <b id="servov">90&deg;</b><input id="servo" type="range" min="0" max="180" step="5" value="90"></label>
<div class="row"><button id="led" aria-pressed="false">Lights</button><button data-tune="1">Tune 1</button><button data-tune="2">Tune 2</button><button data-tune="3">Tune 3</button></div>
<div class="line"><span>Line left <b>-</b></span><span>Middle <b>-</b></span><span>Right <b>-</b></span></div>
<p class="keys">Keys: W A S D or arrows to drive, Q and E to turn, Space to stop, L lights, H horn</p>
</div>
</main>
<script>
const $ = (s) => document.querySelector(s), held = new Map(), queue = [];
let sent = false, halt = false, wake = () => {}, led = 0, servoBusy = false;
const KEYS = { KeyW: [0,1,0], ArrowUp: [0,1,0], KeyS: [0,-1,0], ArrowDown: [0,-1,0], KeyA: [-1,0,0], ArrowLeft: [-1,0,0], KeyD: [1,0,0], ArrowRight: [1,0,0], KeyQ: [0,0,-1], KeyE: [0,0,1] };
const want = () => { const v = [0,0,0]; for (const h of held.values()) h.forEach((n, i) => v[i] += n); return v.map((n) => Math.max(-1, Math.min(1, n)) * 100); };
const hold = (id, v) => { held.set(id, v); halt = false; wake(); }, release = (id) => { if (held.delete(id)) wake(); };
const stop = () => { held.clear(); halt = true; document.querySelectorAll('.pad .on').forEach((b) => b.classList.remove('on')); wake(); };
const set = (q) => { queue.push(q); wake(); };
async function ask(path, post) {
const c = new AbortController(), t = setTimeout(() => c.abort(), 1500);
try { const r = await fetch(path, { method: post ? 'POST' : 'GET', headers: post ? { 'X-Car': '1' } : {}, signal: c.signal, cache: 'no-store' }); if (!r.ok) throw Error(r.status); show(await r.json()); return true; }
catch (e) { $('#link').textContent = 'No answer from the car'; $('#link').className = ''; return false; }
finally { clearTimeout(t); }
}
function show(s) {
$('#link').textContent = s.by === 'ir' ? 'Driven by the remote' : 'Connected'; $('#link').className = 'on';
$('#cm').textContent = s.cm === null ? 'nothing near' : s.cm + ' cm';
$('#bar i').style.width = (s.cm === null ? 0 : Math.max(4, 100 - s.cm / 2)) + '%'; $('#bar').classList.toggle('near', s.cm !== null && s.cm < 25);
document.querySelectorAll('.line b').forEach((b, i) => b.textContent = s.line[i]);
led = s.led; $('#led').classList.toggle('on', !!led); $('#led').setAttribute('aria-pressed', !!led);
if (!servoBusy) { $('#servo').value = s.servo; $('#servov').textContent = s.servo + String.fromCharCode(176); }
}
// One request at a time. While a button is held the order is repeated; the car stops by itself when the orders end.
(async () => {
for (;;) {
const v = want(), go = v.some(Boolean); let ok = true, pause = 500;
if (go) { sent = true; ok = await ask(`/drive?x=${v[0]}&y=${v[1]}&r=${v[2]}&s=${$('#speed').value}`, true); pause = 120; }
else if (sent || halt) { ok = await ask('/drive?x=0&y=0&r=0&s=0' + (halt ? '&all=1' : ''), true); if (ok) sent = halt = false; pause = 60; }
else if (queue.length) { ok = await ask('/set?' + queue.shift(), true); pause = 30; }
else if (!document.hidden) ok = await ask('/state');
if (queue.length && ok) pause = Math.min(pause, 30);
if (go && queue.length) await ask('/set?' + queue.shift(), true);
if (String(want()) !== String(v) || halt) continue;
await new Promise((r) => { const t = setTimeout(r, pause); wake = () => { clearTimeout(t); r(); }; }); wake = () => {};
}
})();
document.querySelectorAll('[data-go]').forEach((b) => {
const v = b.dataset.go.split(',').map(Number);
b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); hold(e.pointerId, v); };
b.onpointerup = b.onpointercancel = b.onlostpointercapture = (e) => { b.classList.remove('on'); release(e.pointerId); };
b.onkeydown = (e) => { if (e.code === 'Enter' && !e.repeat) hold('enter', v); }; b.onkeyup = (e) => { if (e.code === 'Enter') release('enter'); };
b.onblur = () => release('enter');
});
addEventListener('keydown', (e) => {
if (e.ctrlKey || e.metaKey || e.altKey) return;
const arrow = e.code.startsWith('Arrow') && e.target.tagName === 'INPUT';
if (KEYS[e.code] && !arrow) { e.preventDefault(); if (!e.repeat) hold(e.code, KEYS[e.code]); }
else if (e.code === 'Space') { e.preventDefault(); stop(); }
else if (e.code === 'KeyL' && !e.repeat) $('#led').click(); else if (e.code === 'KeyH' && !e.repeat) $('#horn').click();
});
addEventListener('keyup', (e) => release(e.code));
addEventListener('blur', () => held.size && stop()); addEventListener('visibilitychange', () => document.hidden && held.size && stop()); addEventListener('contextmenu', (e) => e.target.closest('.pad') && e.preventDefault());
$('#stop').onpointerdown = stop; $('#stop').onclick = stop;
$('#horn').onclick = () => set('horn=1'); $('#led').onclick = () => set('led=' + (led ? 0 : 1));
document.querySelectorAll('[data-tune]').forEach((b) => b.onclick = () => set('tune=' + b.dataset.tune));
$('#speed').oninput = (e) => $('#speedv').textContent = e.target.value + '%';
$('#servo').oninput = (e) => { servoBusy = true; $('#servov').textContent = e.target.value + String.fromCharCode(176); };
$('#servo').onchange = (e) => { set('servo=' + e.target.value); setTimeout(() => servoBusy = false, 800); };
</script>
</html>
"""


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


# x: right, y: forward, r: clockwise, each -100 to 100. Returns motors 1 to 4 (front left, back left, front right, back right).
def mix(x, y, r, speed):
    m = [y + x + r, y - x + r, y - x - r, y + x - r]
    top = max(100, max([abs(v) for v in m]))
    return [int(v * speed / top) for v in m]


# The shield's motor chip: motor, direction, speed (0, or 40 to 100), CR, LF. Motors 3 and 4 are mirrored.
def packet(motor, v):
    turn = 1 if (v > 0) == (motor < 3) else 2
    return bytes([motor, turn, 0 if v == 0 else 41 + min(abs(v), 100) * 59 // 100, 13, 10])


# The remote speaks NEC. Only the time between falling edges matters.
class Remote:
    def __init__(self, on_key):
        self.on_key, self.last, self.n, self.key = on_key, 0, -1, None
        self.data = bytearray(4)
        self.seen = 0

    def edge(self, t):
        d = time.ticks_diff(t, self.last)
        self.last = t
        if 12500 < d < 14800:
            self.n, self.key = 0, None
            self.data[0] = self.data[1] = self.data[2] = self.data[3] = 0
        elif 10300 < d <= 12500:
            self.n = -1
            if self.key is not None and time.ticks_diff(time.ticks_ms(), self.seen) < 200:
                self.seen = time.ticks_ms()
                self.on_key(self.key, True)
        elif self.n >= 0 and 800 < d < 2800:
            if d > 1690:
                self.data[self.n >> 3] |= 1 << (self.n & 7)
            self.n += 1
            if self.n == 32:
                self.n = -1
                a, b, c, e = self.data
                if a == 0 and b == 255 and c ^ e == 255:
                    self.key, self.seen = c, time.ticks_ms()
                    self.on_key(c, False)
        else:       # the pause between two messages: a held key stays known
            self.n = -1


C, D, E, F, G, A, B, C2 = 262, 294, 330, 349, 392, 440, 494, 523
TUNES = {
    1: [(C, 250), (C, 250), (G, 250), (G, 250), (A, 250), (A, 250), (G, 500)],
    2: [(E, 180), (E, 180), (E, 360), (E, 180), (E, 180), (E, 360), (E, 180), (G, 180), (C, 180), (D, 180), (E, 500)],
    3: [(C, 120), (E, 120), (G, 120), (C2, 240), (G, 120), (C2, 400)],
}
# Same buttons as ACEBOTT's own IR program: arrows drive and turn, 1 and 3 slide.
IR_MOVES = {0x46: (0, 100, 0), 0x15: (0, -100, 0), 0x44: (0, 0, -100), 0x43: (0, 0, 100), 0x0C: (-100, 0, 0), 0x5E: (100, 0, 0)}


class Car:
    def __init__(self):
        self.uart = UART(2, baudrate=9600, tx=17, rx=16)
        self.motors, self.by, self.until, self.resend = [0, 0, 0, 0], "", 0, 0
        self.write()
        self.leds = [Pin(2, Pin.OUT), Pin(12, Pin.OUT)]
        self.led = 0
        self.lights(0)
        self.buzzer = PWM(Pin(33), freq=1000, duty=0)
        self.song, self.note_end = [], None
        self.servo_pwm = PWM(Pin(25), freq=50, duty=0)
        self.servo(90)
        self.adc = [ADC(Pin(n)) for n in (35, 36, 39)]
        for a in self.adc:
            a.atten(ADC.ATTN_11DB)
        self.trig, self.echo = Pin(13, Pin.OUT), Pin(14, Pin.IN)
        self.trig.value(0)
        self.cm, self.echo_up, self.echo_new, self.ping_at = None, 0, None, time.ticks_ms()
        self.echo.irq(self.on_echo, Pin.IRQ_RISING | Pin.IRQ_FALLING)
        self.remote = Remote(self.on_key)
        self.ir = Pin(4, Pin.IN)
        self.ir.irq(lambda p: self.remote.edge(time.ticks_us()), Pin.IRQ_FALLING)

    def write(self):
        self.resend = time.ticks_ms()
        self.uart.write(b"".join([packet(i + 1, v) for i, v in enumerate(self.motors)]))

    def drive(self, x, y, r, speed, by, hold):
        m = mix(x, y, r, speed)
        self.by, self.until = by, time.ticks_add(time.ticks_ms(), hold)
        if not any(m):
            self.by = ""
        if m != self.motors:
            self.motors = m
            self.write()

    def stop(self):
        self.drive(0, 0, 0, 0, "", 0)

    def lights(self, on):
        self.led = 1 if on else 0
        for p in self.leds:
            p.value(self.led)

    def servo(self, angle):
        self.angle = angle
        self.servo_pwm.duty((500 + angle * 2000 // 180) * 1023 // 20000)

    def play(self, notes):
        self.song, self.note_end = list(notes), None

    def on_key(self, key, again):
        if key in IR_MOVES:
            x, y, r = IR_MOVES[key]
            self.drive(x, y, r, IR_SPEED, "ir", IR_HOLD)
        elif key == 0x40:
            self.stop()
        elif key == 0x16 and not again:     # *
            self.lights(not self.led)
        elif key == 0x0D and not again:     # #
            self.play([(880, 300)])

    def on_echo(self, pin):
        t = time.ticks_us()
        if pin.value():
            self.echo_up = t
        else:
            self.echo_new = time.ticks_diff(t, self.echo_up)

    # Runs every 20 ms, whatever the network does.
    def tick(self):
        now = time.ticks_ms()
        if any(self.motors) and time.ticks_diff(now, self.until) >= 0:
            self.stop()
        if time.ticks_diff(now, self.resend) >= 200:    # again, in case a byte was lost
            self.write()
        if self.note_end is None or time.ticks_diff(now, self.note_end) >= 0:
            if self.song:
                f, ms = self.song.pop(0)
                self.buzzer.freq(f)
                self.buzzer.duty(512)
                self.note_end = time.ticks_add(now, ms)
            elif self.note_end is not None:
                self.buzzer.duty(0)
                self.note_end = None
        if time.ticks_diff(now, self.ping_at) >= 150:
            us, self.echo_new = self.echo_new, None
            cm = None if us is None else us // 58
            self.cm = cm if cm is not None and 2 <= cm <= 400 else None
            self.ping_at = now
            self.trig.value(1)
            time.sleep_us(10)
            self.trig.value(0)

    def state(self):
        return '{"cm":%s,"line":[%d,%d,%d],"led":%d,"servo":%d,"by":"%s"}' % (
            "null" if self.cm is None else self.cm, self.adc[0].read(), self.adc[1].read(), self.adc[2].read(), self.led, self.angle, self.by)


# ---- HTTP Digest (RFC 7616, MD5, qop=auth): the browser asks for the password and never sends it. ----
def hexed(b):
    return "".join(["%02x" % c for c in b])


MD5_K = (
    "d76aa478e8c7b756242070dbc1bdceeef57c0faf4787c62aa8304613fd469501698098d88b44f7afffff5bb1895cd7be6b901122fd987193a679438e49b40821"
    "f61e2562c040b340265e5a51e9b6c7aad62f105d02441453d8a1e681e7d3fbc821e1cde6c33707d6f4d50d87455a14eda9e3e905fcefa3f8676f02d98d2a4c8a"
    "fffa39428771f6816d9d6122fde5380ca4beea444bdecfa9f6bb4b60bebfbc70289b7ec6eaa127fad4ef308504881d05d9d4d039e6db99e51fa27cf8c4ac5665"
    "f4292244432aff97ab9423a7fc93a039655b59c38f0ccc92ffeff47d85845dd16fa87e4ffe2ce6e0a30143144e0811a1f7537e82bd3af2352ad7d2bbeb86d391")


def md5_slow(msg):      # for older firmware, whose hashlib has no md5
    k = [int(MD5_K[i:i + 8], 16) for i in range(0, 512, 8)]
    turns = ((7, 12, 17, 22), (5, 9, 14, 20), (4, 11, 16, 23), (6, 10, 15, 21))
    h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]
    msg = msg + b"\x80" + bytes((55 - len(msg)) % 64) + (len(msg) * 8).to_bytes(4, "little") + bytes(4)
    for at in range(0, len(msg), 64):
        a, b, c, d = h
        for i in range(64):
            if i < 16:
                f, g = (b & c) | (~b & d), i
            elif i < 32:
                f, g = (d & b) | (~d & c), (5 * i + 1) % 16
            elif i < 48:
                f, g = b ^ c ^ d, (3 * i + 5) % 16
            else:
                f, g = c ^ (b | (~d & 0xffffffff)), (7 * i) % 16
            f = ((f & 0xffffffff) + a + k[i] + int.from_bytes(msg[at + g * 4:at + g * 4 + 4], "little")) & 0xffffffff
            n = turns[i >> 4][i & 3]
            a, d, c, b = d, c, b, (b + ((f << n) | (f >> (32 - n)))) & 0xffffffff
        h = [(u + v) & 0xffffffff for u, v in zip(h, (a, b, c, d))]
    return b"".join([v.to_bytes(4, "little") for v in h])


def md5(text):
    msg = text.encode()
    return hexed(hashlib.md5(msg).digest() if hasattr(hashlib, "md5") else md5_slow(msg))


class Gate:
    def __init__(self, password):
        self.ha1 = md5("car:%s:%s" % (CAR_NAME, password))
        self.nonces = []    # [nonce, highest count used]

    def challenge(self, stale):
        n = hexed(os.urandom(16))
        self.nonces.append([n, 0])
        if len(self.nonces) > 8:
            self.nonces.pop(0)
        return 'WWW-Authenticate: Digest realm="%s", qop="auth", algorithm=MD5, nonce="%s"%s\r\n' % (CAR_NAME, n, ", stale=true" if stale else "")

    # 1: let in. 0: ask for the password. -1: right password, old nonce. -2: wrong password.
    def check(self, method, target, header):
        if header[:7].lower() != "digest ":
            return 0
        p = {}
        for part in header[7:].split(","):
            k, _, v = part.strip().partition("=")
            p[k.lower()] = v.strip('"')
        try:
            nc = int(p["nc"], 16)
            want = md5(":".join([self.ha1, p["nonce"], p["nc"], p["cnonce"], "auth", md5(method + ":" + target)]))
            got = p["response"]
            if p["username"] != "car" or p["realm"] != CAR_NAME or p["uri"] != target or p["qop"] != "auth" or len(got) != len(want):
                return -2
        except (KeyError, ValueError):
            return -2
        diff = 0
        for a, b in zip(got, want):
            diff |= ord(a) ^ ord(b)
        if diff:
            return -2
        for n in self.nonces:
            if n[0] == p["nonce"]:
                if nc > n[1]:
                    n[1] = nc
                    return 1
        return -1


def query(target):
    path, _, q = target.partition("?")
    out = {}
    for kv in q.split("&"):
        k, _, v = kv.partition("=")
        if k:
            out[k] = int(v)
    return path, out


class Web:
    def __init__(self, car, gate):
        self.car, self.gate, self.open = car, gate, 0

    def route(self, method, target, headers):
        try:
            path, q = query(target)
            if method == "GET" and path == "/":
                return "200 OK", "text/html; charset=utf-8", PAGE
            if method == "GET" and path == "/state":
                return "200 OK", "application/json", self.car.state()
            if method != "POST" or path not in ("/drive", "/set"):
                return "404 Not Found", "text/plain", "Not found"
            if headers.get("x-car") != "1":     # other websites cannot send this header
                return "403 Forbidden", "text/plain", "Forbidden"
            if path == "/drive":
                x, y, r = [clamp(q[k], -100, 100) for k in "xyr"]
                if x or y or r:
                    self.car.drive(x, y, r, clamp(q["s"], 0, 100), "web", WEB_HOLD)
                elif q.get("all") or self.car.by == "web":      # letting go of a button does not stop the remote's driver
                    self.car.stop()
            else:
                if "led" in q:
                    self.car.lights(q["led"])
                if "servo" in q:
                    self.car.servo(clamp(q["servo"], 0, 180))
                if "horn" in q:
                    self.car.play([(880, 300)])
                if "tune" in q:
                    self.car.play(TUNES[q["tune"]])
            return "200 OK", "application/json", self.car.state()
        except (KeyError, ValueError):
            return "400 Bad Request", "text/plain", "Bad request"

    async def head(self, reader, buf):
        while b"\r\n\r\n" not in buf:
            if len(buf) > 3000:
                return None, b""
            more = await reader.read(512)
            if not more:
                return None, b""
            buf += more
        i = buf.find(b"\r\n\r\n")
        return buf[:i].decode(), buf[i + 4:]

    async def serve(self, reader, writer):
        self.open += 1
        try:
            rest = b""
            while self.open <= 6:
                text, rest = await asyncio.wait_for(self.head(reader, rest), 8)
                if text is None:
                    break
                lines = text.split("\r\n")
                method, target, _ = lines[0].split(" ")
                headers = {}
                for l in lines[1:]:
                    k, _, v = l.partition(":")
                    headers[k.lower()] = v.strip()
                extra = ""
                body = headers.get("content-length", "0") != "0" or "transfer-encoding" in headers
                ok = self.gate.check(method, target, headers.get("authorization", ""))
                if ok == 1 and not body:
                    status, kind, out = self.route(method, target, headers)
                elif ok == 1:
                    status, kind, out = "400 Bad Request", "text/plain", "Bad request"
                else:
                    if ok == -2:
                        await asyncio.sleep(0.5)
                    status, kind, out = "401 Unauthorized", "text/plain", "Password needed"
                    extra = self.gate.challenge(ok == -1)
                if isinstance(out, str):
                    out = out.encode()
                writer.write(("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\n%sConnection: %s\r\n\r\n" % (status, kind, len(out), extra, "close" if body else "keep-alive")).encode())
                for i in range(0, len(out), 1024):
                    writer.write(out[i:i + 1024])
                    await writer.drain()
                if body:
                    break
        except Exception:       # a broken or slow browser only loses its own connection
            pass
        finally:
            self.open -= 1
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass


async def join():
    ap, sta = network.WLAN(network.AP_IF), network.WLAN(network.STA_IF)
    ap.active(False)
    try:
        network.hostname(CAR_NAME)
    except Exception:
        pass
    if WIFI_NAME:
        sta.active(True)
        for option in ({"dhcp_hostname": CAR_NAME}, {"pm": 0}):     # not in every version
            try:
                sta.config(**option)
            except Exception:
                pass
        print("Joining", WIFI_NAME)
        sta.connect(WIFI_NAME, WIFI_PASSWORD)
        for _ in range(100):
            if sta.isconnected():
                return sta.ifconfig()[0]
            await asyncio.sleep(0.2)
        print("Could not join. Is it 2.4 GHz, and is the password right?")
    sta.active(False)
    ap.active(True)
    ap.config(essid="ACEBOTT-car", authmode=3, password=CAR_PASSWORD)
    print("Made the network ACEBOTT-car")
    return ap.ifconfig()[0]


async def online(car):
    if not 8 <= len(CAR_PASSWORD) <= 63:
        print("The remote works. For the web controller, set CAR_PASSWORD (8 to 63 characters).")
        return
    try:
        ip = await join()
        await asyncio.start_server(Web(car, Gate(CAR_PASSWORD)).serve, HOST, PORT)
        print("Controller: http://%s/ or http://%s.local/ (user name: car)" % (ip, CAR_NAME))
        car.play([(C, 100), (G, 150)])
    except Exception as e:
        print("Network problem:", e)


async def main(car):
    net = asyncio.create_task(online(car))
    while True:
        car.tick()
        await asyncio.sleep(0.02)


car = Car()
try:
    asyncio.run(main(car))
finally:
    car.stop()
    car.write()
    car.buzzer.duty(0)
