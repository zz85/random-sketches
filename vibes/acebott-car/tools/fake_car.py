# python3 -I tools/fake_car.py PORT [password]   runs micropython/car.py on a computer, with pretend hardware, on 127.0.0.1 only.
# Prints what the hardware does, one JSON per line. Reads lines: "ir KEY", "again", "echo CM", "silent", "md5".
import sys, os, json, time, types, threading, asyncio, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
say = lambda **k: print(json.dumps({"t": round(time.monotonic() * 1000), **k}), flush=True)
time.ticks_ms = lambda: int(time.monotonic() * 1000); time.ticks_us = lambda: int(time.monotonic() * 1e6)
time.ticks_diff = lambda a, b: a - b; time.ticks_add = lambda a, b: a + b; time.sleep_us = lambda n: None
pins, last = {}, {}
class Pin:
    OUT, IN, IRQ_RISING, IRQ_FALLING = 1, 2, 1, 2
    def __new__(c, n, mode=0):
        p = pins.setdefault(n, object.__new__(c)); p.n = n; p.v = getattr(p, "v", 0); return p
    def value(self, *v):
        if not v: return self.v
        if v[0] != self.v and self.n in (2, 12): say(led=self.n, on=v[0])
        self.v = v[0]
    def irq(self, f, edges): self.f = f
class PWM:
    def __init__(self, pin, freq, duty): self.n, self.f, self.d = pin.n, freq, duty
    def freq(self, f): self.f = f
    def duty(self, d): self.d = d; say(pwm=self.n, hz=self.f, duty=d)
class ADC:
    ATTN_11DB = 3
    def __init__(self, pin): self.n = pin.n
    def atten(self, a): pass
    def read(self): return self.n * 100
class UART:
    def __init__(self, n, baudrate, tx, rx): assert (n, baudrate, tx, rx) == (2, 9600, 17, 16)
    def write(self, b):
        assert len(b) % 5 == 0
        now = {b[i]: [b[i + 1], b[i + 2]] for i in range(0, len(b), 5) if b[i + 3:i + 5] == b"\r\n"}
        if now != last: last.clear(); last.update(now); say(motors=[now[i] for i in (1, 2, 3, 4)])
class WLAN:
    def __init__(self, kind): self.kind = kind
    def active(self, *v): pass
    def config(self, **k): say(wifi=self.kind, config=sorted(k))
    def connect(self, *a): pass
    def isconnected(self): return True
    def ifconfig(self): return ("127.0.0.1",) * 4
sys.modules["machine"] = types.SimpleNamespace(Pin=Pin, PWM=PWM, ADC=ADC, UART=UART)
sys.modules["network"] = types.SimpleNamespace(WLAN=WLAN, AP_IF="ap", STA_IF="sta", hostname=lambda n: None)
port, password = int(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else ""
src = open(os.path.join(HERE, "../micropython/car.py"), encoding="ascii").read()
def put(a, b):
    global src
    assert src.count(a) == 1, a; src = src.replace(a, b)
put('WIFI_NAME = ""', 'WIFI_NAME = "test"'); put('CAR_PASSWORD = ""', "CAR_PASSWORD = " + repr(password)); put('HOST, PORT = "0.0.0.0", 80', 'HOST, PORT = "127.0.0.1", %d' % port)
env = {"__name__": "main"}
def falls(gaps):    # falling edges, this many microseconds apart
    t = time.ticks_us() + 10 ** 6 * falls.n; falls.n += 1
    for g in [0] + gaps: t += g; env["car"].remote.edge(t)
falls.n = 1
def listen():
    for line in sys.stdin:
        w = line.split()
        if w[0] == "ir":
            k = int(w[1], 16); bits = [(b >> i) & 1 for b in (0, 255, k, 255 - k) for i in range(8)]
            falls([13500] + [2250 if b else 1125 for b in bits])
        elif w[0] == "again": falls([11250])
        elif w[0] == "echo": c = env["car"]; c.echo.v, now = 1, time.ticks_us; c.on_echo(c.echo); c.echo.v = 0; c.echo_up -= int(w[1]) * 58; c.on_echo(c.echo); time.sleep(.2); say(cm=c.cm)
        elif w[0] == "silent": time.sleep(.5); say(cm=env["car"].cm)
        elif w[0] == "md5": say(md5=all(env["md5_slow"](b"x" * n) == hashlib.md5(b"x" * n).digest() for n in range(0, 200)))
    os._exit(0)
threading.Thread(target=listen, daemon=True).start()
exec(compile(src, "car.py", "exec"), env)
