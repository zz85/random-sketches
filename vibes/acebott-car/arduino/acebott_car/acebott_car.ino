// ACEBOTT QD001 car, Shield V2.0: web controller, IR remote, sensors and auto-stop. Needs only the esp32 core (3.x).
#include <WiFi.h>
#include <ESPmDNS.h>
#include <MD5Builder.h>
#include <esp_http_server.h>
#include "core.h"
#include "page.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Copy secrets.example.h to secrets.h and fill it in"
#endif

static const char *NAME = "acebott";
static const uint32_t WEB_HOLD = 500, IR_HOLD = 250;  // the car stops this many ms after the last order
static const int IR_SPEED = 70, LEDS[] = {2, 12}, LINE[] = {35, 36, 39}, SERVO = 25, TRIG = 13, ECHO_PIN = 14, IR = 4, BUZZER = 33;

struct Note { uint16_t hz, ms; };
static const Note HORN[] = {{880, 300}, {0, 0}}, READY[] = {{262, 100}, {392, 150}, {0, 0}},
  TUNE1[] = {{262, 250}, {262, 250}, {392, 250}, {392, 250}, {440, 250}, {440, 250}, {392, 500}, {0, 0}},
  TUNE2[] = {{330, 180}, {330, 180}, {330, 360}, {330, 180}, {330, 180}, {330, 360}, {330, 180}, {392, 180}, {262, 180}, {294, 180}, {330, 500}, {0, 0}},
  TUNE3[] = {{262, 120}, {330, 120}, {392, 120}, {523, 240}, {392, 120}, {523, 400}, {0, 0}};
static const Note *const TUNES[] = {TUNE1, TUNE2, TUNE3};

// Everything the web server and the control task share. Take the lock to touch it.
static SemaphoreHandle_t lock_;
struct Lock { Lock() { xSemaphoreTake(lock_, portMAX_DELAY); } ~Lock() { xSemaphoreGive(lock_); } };
static struct { int motors[4] = {0}; const char *by = ""; uint32_t since = 0, hold = 0, sent = 0; int led = 0, servo = 90, cm = -1; const Note *song = nullptr; bool fresh = false; } car;

static void writeMotors() {
  uint8_t b[20];
  for (int i = 0; i < 4; i++) packet(i + 1, car.motors[i], b + i * 5);
  Serial2.write(b, sizeof b); car.sent = millis();
}
static void drive(int x, int y, int r, int speed, const char *by, uint32_t hold) {
  int m[4]; mix(x, y, r, speed, m);
  car.by = m[0] || m[1] || m[2] || m[3] ? by : ""; car.since = millis(); car.hold = hold;
  if (memcmp(m, car.motors, sizeof m)) { memcpy(car.motors, m, sizeof m); writeMotors(); }
}
static void halt() { drive(0, 0, 0, 0, "", 0); }
static void lights(int on) { car.led = !!on; for (int p : LEDS) digitalWrite(p, car.led); }
static void servo(int angle) { car.servo = angle; ledcWrite(SERVO, (500 + angle * 2000 / 180) * 65535L / 20000); }
static void play(const Note *song) { car.song = song; car.fresh = true; }

// Interrupts only note the time; the control task does the rest.
static QueueHandle_t keys; static Nec nec; static volatile uint32_t echoUp = 0, echoLong = 0;
static void IRAM_ATTR onIr() { const int k = nec.edge(micros()); if (k >= 0) { const int v = k | (nec.again ? 256 : 0); BaseType_t w = pdFALSE; xQueueSendFromISR(keys, &v, &w); portYIELD_FROM_ISR(w); } }
static void IRAM_ATTR onEcho() { const uint32_t t = micros(); if (digitalRead(ECHO_PIN)) echoUp = t; else echoLong = t - echoUp; }

// Same buttons as ACEBOTT's own IR program: arrows drive and turn, 1 and 3 slide.
static void onKey(int key, bool again) {
  switch (key) {
    case 0x46: drive(0, 100, 0, IR_SPEED, "ir", IR_HOLD); break;
    case 0x15: drive(0, -100, 0, IR_SPEED, "ir", IR_HOLD); break;
    case 0x44: drive(0, 0, -100, IR_SPEED, "ir", IR_HOLD); break;
    case 0x43: drive(0, 0, 100, IR_SPEED, "ir", IR_HOLD); break;
    case 0x0C: drive(-100, 0, 0, IR_SPEED, "ir", IR_HOLD); break;
    case 0x5E: drive(100, 0, 0, IR_SPEED, "ir", IR_HOLD); break;
    case 0x40: halt(); break;
    case 0x16: if (!again) lights(!car.led); break;  // *
    case 0x0D: if (!again) play(HORN); break;        // #
  }
}

// Its own task, so the car stops in time whatever the network does.
static void control(void *) {
  uint32_t ping = 0, noteEnd = 0; bool sounding = false;
  for (;; vTaskDelay(pdMS_TO_TICKS(10))) {
    Lock l; int k;
    while (xQueueReceive(keys, &k, 0)) onKey(k & 255, k & 256);
    const uint32_t now = millis();
    if (*car.by && now - car.since >= car.hold) halt();
    if (now - car.sent >= 200) writeMotors();  // again, in case a byte was lost
    if (car.fresh || (sounding && (int32_t)(now - noteEnd) >= 0)) {
      car.fresh = false;
      if (car.song && car.song->hz) { ledcChangeFrequency(BUZZER, car.song->hz, 10); ledcWrite(BUZZER, 512); noteEnd = now + car.song->ms; car.song++; sounding = true; }
      else { ledcWrite(BUZZER, 0); car.song = nullptr; sounding = false; }
    }
    if (now - ping >= 150) {
      const int cm = echoLong / 58; echoLong = 0; car.cm = cm >= 2 && cm <= 400 ? cm : -1; ping = now;
      digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
    }
  }
}

static std::string md5hex(const std::string &s) { MD5Builder m; m.begin(); m.add((const uint8_t *)s.data(), s.size()); m.calculate(); return m.toString().c_str(); }
static std::string nonce() { char s[33]; for (int i = 0; i < 4; i++) snprintf(s + i * 8, 9, "%08lx", (unsigned long)esp_random()); return s; }
static Gate *gate;

static std::string header(httpd_req_t *q, const char *name) {
  const size_t n = httpd_req_get_hdr_value_len(q, name); if (!n || n > 1000) return "";
  std::string s(n + 1, 0); httpd_req_get_hdr_value_str(q, name, &s[0], n + 1); s.resize(n); return s;
}
static esp_err_t reply(httpd_req_t *q, const char *status, const char *type, const char *body) {
  httpd_resp_set_status(q, status); httpd_resp_set_type(q, type);
  return httpd_resp_send(q, body, HTTPD_RESP_USE_STRLEN);
}
static esp_err_t serve(httpd_req_t *q) {
  httpd_resp_set_hdr(q, "Cache-Control", "no-store"); httpd_resp_set_hdr(q, "X-Frame-Options", "DENY"); httpd_resp_set_hdr(q, "X-Content-Type-Options", "nosniff");
  const bool post = q->method == HTTP_POST; const int ok = gate->check(post ? "POST" : "GET", q->uri, header(q, "Authorization"));
  if (ok != 1) {
    const std::string ask = gate->challenge(ok == -1); httpd_resp_set_hdr(q, "WWW-Authenticate", ask.c_str());
    return reply(q, "401 Unauthorized", "text/plain", "Password needed");
  }
  const char *mark = strchr(q->uri, '?'), *args = mark ? mark + 1 : ""; const std::string path(q->uri, mark ? mark - q->uri : strlen(q->uri));
  const auto bad = [q] { return reply(q, "400 Bad Request", "text/plain", "Bad request"); };
  if (q->content_len) return bad();
  if (!post && path == "/") return reply(q, "200 OK", "text/html; charset=utf-8", PAGE);
  if (post ? path != "/drive" && path != "/set" : path != "/state") return reply(q, "404 Not Found", "text/plain", "Not found");
  if (post && header(q, "X-Car") != "1") return reply(q, "403 Forbidden", "text/plain", "Forbidden");  // other websites cannot send this header
  char out[160]; int x, y, r, s = 0, v; bool fine = true;  // never talk to the network while holding the lock: the auto-stop needs it
  {
    Lock l;
    if (path == "/drive") {
      if (!number(args, "x", x) || !number(args, "y", y) || !number(args, "r", r) || ((x || y || r) && !number(args, "s", s))) fine = false;
      else if (x || y || r) drive(limit(x, -100, 100), limit(y, -100, 100), limit(r, -100, 100), limit(s, 0, 100), "web", WEB_HOLD);
      else if ((number(args, "all", v) && v) || !strcmp(car.by, "web")) halt();  // letting go of a button does not stop the remote's driver
    } else if (path == "/set") {
      if (number(args, "led", v)) lights(v);
      if (number(args, "servo", v)) servo(limit(v, 0, 180));
      if (number(args, "horn", v)) play(HORN);
      if (number(args, "tune", v)) { if (v < 1 || v > 3) fine = false; else play(TUNES[v - 1]); }
    }
    char cm[12] = "null"; if (car.cm >= 0) snprintf(cm, sizeof cm, "%d", car.cm);
    snprintf(out, sizeof out, "{\"cm\":%s,\"line\":[%d,%d,%d],\"led\":%d,\"servo\":%d,\"by\":\"%s\"}", cm, analogRead(LINE[0]), analogRead(LINE[1]), analogRead(LINE[2]), car.led, car.servo, car.by);
  }
  return fine ? reply(q, "200 OK", "application/json", out) : bad();
}

static void online() {
  const size_t n = strlen(CAR_PASSWORD);
  if (n < 8 || n > 63) { Serial.println("The remote works. For the web controller, set CAR_PASSWORD (8 to 63 characters)."); return; }
  bool home = false; WiFi.setHostname(NAME);
  if (*WIFI_NAME) {
    Serial.println("Joining " WIFI_NAME); WiFi.mode(WIFI_STA); WiFi.setSleep(false); WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
    for (int i = 0; i < 100 && !(home = WiFi.status() == WL_CONNECTED); i++) delay(200);
    if (!home) { Serial.println("Could not join. Is it 2.4 GHz, and is the password right?"); WiFi.disconnect(true); }
  }
  if (!home) {
    WiFi.mode(WIFI_AP);
    if (!WiFi.softAP("ACEBOTT-car", CAR_PASSWORD)) { Serial.println("Could not make a network"); return; }
    Serial.println("Made the network ACEBOTT-car");
  }
  gate = new Gate(md5hex, nonce, NAME, CAR_PASSWORD);
  httpd_config_t c = HTTPD_DEFAULT_CONFIG(); c.stack_size = 8192; c.max_req_hdr_len = 3000; c.lru_purge_enable = true; c.uri_match_fn = httpd_uri_match_wildcard;
  httpd_handle_t server; if (httpd_start(&server, &c) != ESP_OK) { Serial.println("Could not start the web server"); return; }
  for (httpd_method_t m : {HTTP_GET, HTTP_POST}) { httpd_uri_t u = {}; u.uri = "/*"; u.method = m; u.handler = serve; httpd_register_uri_handler(server, &u); }
  MDNS.begin(NAME);
  Serial.printf("Controller: http://%s/ or http://%s.local/ (user name: car)\n", (home ? WiFi.localIP() : WiFi.softAPIP()).toString().c_str(), NAME);
  Lock l; play(READY);
}

void setup() {
  Serial.begin(115200); Serial2.begin(9600, SERIAL_8N1, 16, 17);
  lock_ = xSemaphoreCreateMutex(); keys = xQueueCreate(8, sizeof(int)); writeMotors();
  for (int p : LEDS) pinMode(p, OUTPUT);
  lights(0); pinMode(TRIG, OUTPUT); pinMode(ECHO_PIN, INPUT); pinMode(IR, INPUT);
  ledcAttachChannel(BUZZER, 1000, 10, 0); ledcWrite(BUZZER, 0); ledcAttachChannel(SERVO, 50, 16, 2); servo(90);  // channels 0 and 2 have their own timers
  attachInterrupt(IR, onIr, FALLING); attachInterrupt(ECHO_PIN, onEcho, CHANGE);
  xTaskCreatePinnedToCore(control, "control", 4096, nullptr, 5, nullptr, 1);
  online();
}
void loop() { delay(1000); }
