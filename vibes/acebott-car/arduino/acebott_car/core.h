// The parts that need no hardware, so tools/core_test.cpp can test them on a computer.
#pragma once
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <string>

inline int limit(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

// x: right, y: forward, r: clockwise, each -100 to 100. Motors 1 to 4: front left, back left, front right, back right.
inline void mix(int x, int y, int r, int speed, int out[4]) {
  const int m[4] = {y + x + r, y - x + r, y - x - r, y + x - r};
  int top = 100;
  for (int v : m) if (abs(v) > top) top = abs(v);
  for (int i = 0; i < 4; i++) out[i] = m[i] * speed / top;
}

// The shield's motor chip: motor, direction, speed (0, or 40 to 100), CR, LF. Motors 3 and 4 are mirrored.
inline void packet(int motor, int v, uint8_t out[5]) {
  const int a = limit(abs(v), 0, 100);
  out[0] = motor; out[1] = (v > 0) == (motor < 3) ? 1 : 2; out[2] = v ? 41 + a * 59 / 100 : 0; out[3] = '\r'; out[4] = '\n';
}

// The remote speaks NEC. Only the time between falling edges matters. Returns the key, or -1; `again` while it is held.
struct Nec {
  uint32_t last = 0, data = 0, seen = 0; int n = -1, key = -1; bool again = false;
  int edge(uint32_t t) {
    const uint32_t d = t - last; last = t;
    if (d > 12500 && d < 14800) { n = 0; key = -1; data = 0; return -1; }
    if (d > 10300 && d <= 12500) { n = -1; if (key >= 0 && t - seen < 200000) { seen = t; again = true; return key; } return -1; }
    if (n < 0 || d <= 800 || d >= 2800) { n = -1; return -1; }  // the pause between two messages: a held key stays known
    if (d > 1690) data |= 1UL << n;
    if (++n < 32) return -1;
    n = -1;
    if ((data & 0xffff) != 0xff00 || (((data >> 16) ^ (data >> 24)) & 0xff) != 0xff) return -1;
    seen = t; again = false; return key = (data >> 16) & 0xff;
  }
};

// A whole number from "a=1&b=-2". False if the name is missing or its value is not a number.
inline bool number(const char *query, const char *name, int &out) {
  const size_t n = strlen(name);
  for (const char *p = query; p && *p; p = strchr(p, '&') ? strchr(p, '&') + 1 : nullptr) {
    if (strncmp(p, name, n) || p[n] != '=') continue;
    char *end; const long v = strtol(p + n + 1, &end, 10);
    if (end == p + n + 1 || (*end && *end != '&') || v < -100000 || v > 100000) return false;
    out = v; return true;
  }
  return false;
}

// HTTP Digest (RFC 7616, MD5, qop=auth): the browser asks for the password and never sends it.
struct Gate {
  typedef std::string (*Md5)(const std::string &); typedef std::string (*Nonce)();
  Md5 md5; Nonce make; std::string realm, ha1; struct { std::string nonce; uint32_t used = 0; } known[8]; int at = 0;
  Gate(Md5 m, Nonce n, const char *r, const char *password) : md5(m), make(n), realm(r), ha1(m(std::string("car:") + r + ":" + password)) {}
  std::string challenge(bool stale) {
    known[at].nonce = make(); known[at].used = 0;
    std::string s = "Digest realm=\"" + realm + "\", qop=\"auth\", algorithm=MD5, nonce=\"" + known[at].nonce + "\"" + (stale ? ", stale=true" : "");
    at = (at + 1) % 8; return s;
  }
  static std::string field(const std::string &h, const char *name) {
    for (size_t i = 7; i < h.size();) {
      size_t e = h.find(',', i); if (e == std::string::npos) e = h.size();
      while (i < e && h[i] == ' ') i++;
      const size_t q = h.find('=', i);
      if (q < e && !strcasecmp(h.substr(i, q - i).c_str(), name)) { std::string v = h.substr(q + 1, e - q - 1); if (v.size() > 1 && v[0] == '"') v = v.substr(1, v.find('"', 1) - 1); return v; }
      i = e + 1;
    }
    return "";
  }
  // 1: let in. 0: ask for the password. -1: right password, old nonce. -2: wrong password.
  int check(const char *method, const char *target, const std::string &h) {
    if (h.size() < 8 || strncasecmp(h.c_str(), "digest ", 7)) return 0;
    const std::string nonce = field(h, "nonce"), nc = field(h, "nc"), got = field(h, "response");
    if (field(h, "username") != "car" || field(h, "realm") != realm || field(h, "uri") != target || field(h, "qop") != "auth" || nc.size() != 8) return -2;
    const std::string want = md5(ha1 + ":" + nonce + ":" + nc + ":" + field(h, "cnonce") + ":auth:" + md5(std::string(method) + ":" + target));
    if (got.size() != want.size()) return -2;
    int diff = 0; for (size_t i = 0; i < got.size(); i++) diff |= got[i] ^ want[i];
    if (diff) return -2;
    const uint32_t count = strtoul(nc.c_str(), nullptr, 16);
    for (auto &k : known) if (k.nonce.size() && k.nonce == nonce && count > k.used) { k.used = count; return 1; }
    return -1;
  }
};
