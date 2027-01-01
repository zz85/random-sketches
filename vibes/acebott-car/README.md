# ACEBOTT QD001 (ESP32 car, Shield V2.0): notes

Researched 2027-01-01 from community repos and ACEBOTT's docs on GitHub. The ACECODE IR method below
**works on our car**. Nothing else here has been run on it yet,
including our own programs. "Verified" below means the linked
project's author says they tested it.

## Status

- **Solved: the IR remote works** using the web version of ACECODE.
- Original symptom: the IR receiver's light blinked, but the car didn't move. New firmware plus an IR
  program fixed it, so the cause was the software on the car, not the remote, motors or power.
- Shield: **V2.0**.

### How to get the IR remote working

1. Open [ACECODE](https://acebott.com/acecode/) and connect the car over USB.
2. Update the car's firmware from the web page.
3. Open the **IR test** or **IR integration** tutorial sample.
4. Upload it to the car.

## Our own programs

Two versions of the same thing: our controller page on home Wi-Fi, the IR remote, sensors and auto-stop.
Use one. They don't work with the ACEBOTT app.

| | `micropython/car.py` | `arduino/acebott_car/` |
|---|---|---|
| Upload with | ACECODE (if it accepts pasted Python) or Thonny | Arduino IDE or `arduino-cli`, over USB |
| Needs | ACEBOTT's MicroPython firmware, which ACECODE installs | esp32 core 3.x, no other libraries |
| Tested | With pretend hardware on a computer | Compiles for the ESP32; motor, remote and password code tested on a computer |

![The controller on a phone](smoke_phone.png)

**MicroPython (try this first)**

1. Copy `micropython/car.py` to `micropython/my_car.py` (git ignores `my_*.py`). Fill in `WIFI_NAME`,
   `WIFI_PASSWORD` and `CAR_PASSWORD` at the top.
2. Thonny: choose the ESP32 MicroPython interpreter, open the file and press Run. Once it works, save it
   on the car as `main.py` so it starts by itself. First save a copy of any `main.py` already there.
3. Raise the wheels, with batteries in and the switch on. Open the address it prints, or
   `http://acebott.local/`. The user name is `car`, the password is `CAR_PASSWORD`.

**Arduino**

1. Copy `secrets.example.h` to `secrets.h` (git ignores it) and fill it in.
2. In this folder:
   ```bash
   FQBN=esp32:esp32:esp32:UploadSpeed=115200
   arduino-cli compile --fqbn $FQBN arduino/acebott_car
   arduino-cli upload -p $PORT --fqbn $FQBN arduino/acebott_car
   arduino-cli monitor -p $PORT --config baudrate=115200
   ```
3. Going back to ACECODE needs its firmware update again.

**How it behaves**

- It stops 0.5 s after the last order from the page, or 0.25 s after the last one from the remote.
- Remote: arrows drive and turn, 1 and 3 slide, OK stops, `*` lights, `#` horn.
- If it can't join the home Wi-Fi within 20 s, it makes its own network, `ACEBOTT-car`, with `CAR_PASSWORD`.
- Without a `CAR_PASSWORD` of 8 to 63 characters the web page stays off, and only the remote works.
- The page uses HTTP Digest, so the password itself isn't sent. Nothing is encrypted beyond the Wi-Fi
  itself. Never forward a router port to the car.
- There is no obstacle braking: distance is only shown.

**Changing it:** edit `controller.html` or `micropython/car.src.py`, then `node tools/build.mjs`. Tests:
`node --test` and `node smoke.js`.

## Hardware

V1.x and V2.0 shields drive the motors differently, so firmware for the wrong version may show IR
activity but never move the wheels.

- **V1.1:** 74HC595 shift register and L298N, driven from ESP32 GPIOs.
- **V2.0:** a separate motor controller, reached over UART2.

USB powers the ESP32 but not the motors. The motors need the 18650 batteries and the switch on.

### Pins (V2.0)

| Part | GPIO |
|---|---|
| Motor UART RX / TX | 16 / 17 |
| IR receiver | 4 |
| Ultrasonic trigger / echo | 13 / 14 |
| Line sensors left / centre / right | 35 / 36 / 39 |
| Servo | 25 |
| Second servo (optional) | 26 |
| Buzzer | 33 |
| LEDs | 2, 12 |
| Shooter (optional) | 32 |

### Motor protocol (V2.0)

`Serial2`, 9600 baud, 8N1. Five bytes per motor:

```
[motor 1-4] [direction 1 or 2] [speed] 0x0D 0x0A
```

- Speed is 0 (stop) or about 40-100.
- Motors 3 and 4 are mirrored. Forward is direction 1 for motors 1-2 and direction 2 for motors 3-4.

| Move | M1 | M2 | M3 | M4 |
|---|---|---|---|---|
| Forward | + | + | + | + |
| Back | - | - | - | - |
| Strafe left | - | + | + | - |
| Strafe right | + | - | - | + |
| Spin left | - | - | + | + |
| Spin right | + | + | - | - |

`+` means that wheel drives forward, after allowing for the mirroring.

### IR remote codes

NEC protocol, address `0x00`.

| Button | Code | Button | Code |
|---|---|---|---|
| Up | `0x46` | 1 | `0x0C` |
| Down | `0x15` | 3 | `0x5E` |
| Left | `0x44` | 0 | `0x19` |
| Right | `0x43` | * | `0x16` |
| OK | `0x40` | # | `0x0D` |

## App protocol

I found no official spec. This comes from two community projects, one of them a sketch written for
the ACEBOTT app. The factory firmware may differ.

- The car creates its own Wi-Fi network: `ESP32-CAR` or similar, password `12345678`.
- TCP to `192.168.4.1`, port `100`, one client at a time.
- No login or encryption.

Each packet is 13 bytes:

```
FF 55 0A 00 00 00 00 00 00 [action] [device] 00 [value]
```

| Action | Meaning |
|---|---|
| `01` | Manual control (uses device and value) |
| `03` | Standby / stop |
| `04`, `05` | Line tracking 1, 2 |
| `06` | Avoid obstacles |
| `07` | Follow |

| Device | Meaning | Value |
|---|---|---|
| `0C` | Motors | See below |
| `0D` | Speed | 0-255; below about 150 may not move the car |
| `02` | Servo | 0-180 degrees (reported not to work in the acebott-qd001-pro firmware) |
| `03` | Play tune | 1-4 |
| `05` | LEDs | 0 or 1 |
| `08` | Shooter | Ignored |

| Motor value | Move | Motor value | Move |
|---|---|---|---|
| `00` | Stop | `06` | Diagonal back-left |
| `01` | Forward | `07` | Diagonal front-right |
| `02` | Back | `08` | Diagonal back-right |
| `03` | Strafe left | `09` | Spin left |
| `04` | Strafe right | `0A` | Spin right |
| `05` | Diagonal front-left | | |

Examples:

```
Forward    FF 55 0A 00 00 00 00 00 00 01 0C 00 01
Stop       FF 55 0A 00 00 00 00 00 00 01 0C 00 00
Speed 180  FF 55 0A 00 00 00 00 00 00 01 0D 00 B4
```

### Command numbers in ACEBOTT's own V2 program

From the ACECODE copy bundled in the Android app (ACEBOTT 2.2.6), sample `4.4.2APPControlCar2`. The
program checks `ACB_CAR_V2.val` against these numbers:

| Value | Meaning | Value | Meaning |
|---|---|---|---|
| 63 | Forward | 65 | Backward |
| 61 | Strafe left | 62 | Strafe right |
| 64 | Spin anticlockwise | 66 | Spin clockwise |
| 60 | Stop | 58 | Speed (value in `Car_Speed`) |
| 82 | LEDs on | 83 | LEDs off |
| 84-87 | Buzzer tunes | 81 | Slider (value in `SliderAngle`) |
| 67 | Round track | 59 | Figure-8 track |
| 68 | Follow | 69 | Avoid obstacles |

**These don't match the community byte values above.** The library on the car may translate the packet
bytes into these numbers, or the newer protocol may differ. The byte parsing is in
`libs/ACB_CAR_V2` on the car, which isn't in the app bundle.

To settle it, either read that library off the car, or have a laptop pose as the car (`192.168.4.1`,
TCP 100) and log what the app sends. Port 100 itself comes from the community projects.

## ACECODE MicroPython (V2)

The bundled ACECODE generates **MicroPython** that runs on ACEBOTT's MicroPython firmware. The web
version's "update firmware" step probably installs that, but this is unconfirmed.

```python
from libs import ACB_CAR_V2, ACB_WIFI

ACB_CAR_V2.forward(speed)     # backward, left, right, clockwise, anticlockwise
ACB_CAR_V2.stop()
ACB_WIFI.AP_Mode(name, password, 1)    # car hosts its own network
ACB_WIFI.STA_Mode(name, password)      # car joins an existing network
ACB_WIFI.Get_IP_Address()
ACB_CAR_V2.startAppServer()   # then call ACB_CAR_V2.RXpack_func() in the loop
```

- Web pages are served with `ACB_Web` and `microdot`.
- Sample `4.3WebControlCar` already drives the car from a web page (`/Car?move=f`, `b`, `l`, `r`, `tl`,
  `tr`, `s`). Its buttons only handle touch, so they won't work with a mouse. It has no auto-stop.
- Sample `4.2.1IRremoteCar` stops the car 100 ms after the last IR command.

Wireless updates are not built yet. With MicroPython they only need to replace a Python file instead of the
whole firmware.

## Software options

### V2.0 shield

| Project | IR | ACEBOTT app | Desktop | Notes |
|---|---|---|---|---|
| [estape11/acebott](https://github.com/estape11/acebott/blob/HEAD/README_en.md) | Yes | No | No | Motor/IR tests and backup scripts; no Wi-Fi |
| [acebott-qd001-pro](https://github.com/Emmanuelprime/acebott-qd001-pro) | None seen | Likely, unconfirmed | Python library and GUI | WASD driving; MIT licensed |
| [ACEBOTT_ESP32_Car_Controll](https://github.com/ahmed4050/ACEBOTT_ESP32_Car_Controll) | Not listed as a feature | No | Browser | Joins home Wi-Fi through a setup page; PlatformIO |
| [SMART-CAR-QD001](https://github.com/pepeangell5/SMART-CAR-QD001) | Separate sketch | Separate sketch | No | Includes Arduino libraries and PDF manuals (Spanish) |
| [Song_IRRemote_Car_V2](https://github.com/narong-udsindustry/Song_IRRemote_Car_V2) | Yes | No | No | Arduino IDE; needs ACEBOTT's libraries |
| [awesome-acebott](https://github.com/sebastianfurth/awesome-acebott) | Experimental | Yes | Calibration page only | Needs the QD003 camera kit |

Flashing any of these replaces the one before it.

### ACECODE (official)

[ACECODE](https://acebott.com/acecode/) is ACEBOTT's own block-coding tool. The web version can update
the car's firmware and upload programs, including working IR samples (see Status).

- The desktop guide shows an Upload mode with a Manual Editing tab for Arduino or Python code. Not yet
  checked in the web version.
- Each upload replaces the current program. Home Wi-Fi has to be part of the uploaded program.
- Updating the firmware or uploading may overwrite the factory firmware. A backup made afterwards
  saves whatever is on the car then, not the original.
- [bobbyvacco/acebott](https://github.com/bobbyvacco/acebott) is a MicroPython IR program made for
  ACECODE or Thonny. Its shield version isn't confirmed, so it may not drive a V2.0 car.

### V1.x shield (not ours)

- [kent-hervey/ACEBOTT-Robot](https://github.com/kent-hervey/ACEBOTT-Robot): V1.1, IR, ESP-IDF
- [Song_IRRemote_Car_V1](https://github.com/narong-udsindustry/Song_IRRemote_Car_V1): V1, IR, Arduino IDE

### Recommendation

1. Use web ACECODE for IR driving (works on our car).
2. For desktop driving and Python scripting, try acebott-qd001-pro.
3. Keep estape11 as a fallback: backup scripts, motor test and standalone IR firmware.

## Flashing (macOS)

Run this on the computer the car plugs into.

### 1. Install the tools

```bash
brew install arduino-cli
URL=https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index --additional-urls $URL
arduino-cli core install esp32:esp32@3.3.8 --additional-urls $URL
arduino-cli lib install IRremote@4.7.1
git clone https://github.com/estape11/acebott.git && cd acebott
```

### 2. Find the port

Switch the car off and plug in USB.

```bash
ls /dev/cu.*
PORT=/dev/cu.usbserial-XXXX   # use the actual port
```

If nothing new appears, try a USB cable that carries data, then the CH340 driver.

### 3. Back up the factory firmware (about 5 minutes)

```bash
scripts/backup-flash.sh $PORT
```

**Don't continue until it prints `OK:`.** estape11 reports that ACEBOTT's Dropbox code link is dead,
so this may be the only way back. Keep the file private and out of git: it may contain saved Wi-Fi
passwords.

### 4. Test the motors

Raise the wheels off the ground, fit charged batteries and switch on.

```bash
FQBN=esp32:esp32:esp32:UploadSpeed=115200
arduino-cli compile --fqbn $FQBN firmware/hwtest_motores_ir
arduino-cli upload -p $PORT --fqbn $FQBN firmware/hwtest_motores_ir
arduino-cli monitor -p $PORT --config baudrate=115200
```

After 10 seconds each wheel should spin briefly forward in turn. Remote presses should then print
`IR GPIO4: ... flancos`.

| Result | Check |
|---|---|
| No wheels spin | Batteries, switch, shield seating |
| One wheel doesn't spin | That motor's plug |
| One wheel spins backwards | That motor's wiring is probably reversed |

### 5. Install IR driving

```bash
arduino-cli compile --fqbn $FQBN firmware/acecar
arduino-cli upload -p $PORT --fqbn $FQBN firmware/acecar
```

Hold a button to drive; the car stops about 0.3 s after release. Up/Down drive, Left/Right strafe,
1/3 spin, OK stops.

### Restore the factory firmware

```bash
scripts/restore-flash.sh $PORT
```

Keep the upload speed at 115200; estape11 found 460800 fails on this board.

## Using home Wi-Fi

The app firmware I read only runs its own network, so joining home Wi-Fi means reflashing. The ESP32
needs 2.4 GHz.

**Option 1: keep app compatibility (preferred).** In the acebott-qd001-pro firmware:

```cpp
WiFi.mode(WIFI_AP_STA);                // was WIFI_AP
WiFi.softAP(ssid, password, 5);        // keep the car's own network
WiFi.begin("HOME_WIFI", "HOME_PASS");  // also join home Wi-Fi
```

The app should still connect through the car's network. Python uses the car's home address:
`AcebottCar(ip="<car's home IP>")`. Don't commit real Wi-Fi credentials.

**Option 2: least coding.** ACEBOTT_ESP32_Car_Controll has a Wi-Fi setup page and a browser joystick
at `http://CarAI-XXXX.local`. The ACEBOTT app won't work with it.

**Option 3: no flashing.** Keep the computer online over Ethernet and join the car's network over Wi-Fi.

### Safety

- Anyone on the same network can drive the car. Change the default password, use a trusted or guest
  network, and never port-forward it.
- With option 1 the car may keep driving if Wi-Fi drops mid-move. Add a stop timeout of about 500 ms
  and have the controller resend commands while driving.

## Open questions

- Does the ACEBOTT app work with the acebott-qd001-pro firmware?
- Does web ACECODE have the Manual Editing tab, and does it include `ACB_SmartCar_V2.h`?
- Can ACECODE restore the original factory firmware?
- Can the app connect to an IP other than `192.168.4.1`? It has an IP settings page, but that may be for
  other kits only.
- Does the V2 app protocol match the community byte values?
- Can `libs/ACB_CAR_V2` be read off the car?
- Does the app resend commands while the joystick is held? If not, an auto-stop would interrupt it.

Possible next project: one firmware with the app protocol, home Wi-Fi, IR and auto-stop. I found no
existing V2.0 firmware confirmed to do IR and normal app driving together without the QD003 camera.

## Other references

- [estape11 hardware notes](https://github.com/estape11/acebott/blob/HEAD/docs/HARDWARE.md) (Spanish)
- [acebott-qd001-pro protocol notes](https://github.com/Emmanuelprime/acebott-qd001-pro#communication-protocol)
- [App sketch](https://github.com/pepeangell5/SMART-CAR-QD001/blob/HEAD/CAR-SHIELD-QD001_APP/CAR-SHIELD-QD001_APP.ino)
- [ACEBOTT QD001 docs](https://github.com/ACEBOTTteam/acebott-docs-master/blob/HEAD/_sources/kit/Explorer%20Series/QD001.rst.txt)
