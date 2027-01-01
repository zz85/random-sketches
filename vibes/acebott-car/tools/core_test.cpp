// g++ -std=c++17 -Wall -Wextra tools/core_test.cpp -o /tmp/core_test && /tmp/core_test
#include "../arduino/acebott_car/core.h"
#include <cstdio>
static int bad = 0; static void check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); bad += !ok; }
static std::string md5(const std::string &s) { FILE *f = fopen("/tmp/core_test.in", "w"); fputs(s.c_str(), f); fclose(f); f = popen("md5sum /tmp/core_test.in", "r"); char o[33] = ""; if (!fgets(o, 33, f)) bad++; pclose(f); return o; }
static std::string nonce() { static int n = 0; return "nonce" + std::to_string(n++); }
static std::string answer(const char *pass, const std::string &non, const char *nc, const char *uri) {
  return "Digest username=\"car\", realm=\"acebott\", nonce=\"" + non + "\", uri=\"" + uri + "\", algorithm=MD5, response=\"" + md5(md5(std::string("car:acebott:") + pass) + ":" + non + ":" + nc + ":cc:auth:" + md5(std::string("POST:") + uri)) + "\", qop=auth, nc=" + nc + ", cnonce=\"cc\"";
}
int main() {
  int m[4]; auto is = [&](int a, int b, int c, int d) { return m[0] == a && m[1] == b && m[2] == c && m[3] == d; };
  mix(0, 100, 0, 100, m); check(is(100, 100, 100, 100), "forward"); mix(-100, 0, 0, 50, m); check(is(-50, 50, 50, -50), "slide left"); mix(0, 0, 100, 100, m); check(is(100, 100, -100, -100), "turn right"); mix(100, 100, 100, 100, m); check(is(100, 33, -33, 33), "all at once stays within 100");
  uint8_t p[5]; packet(1, 100, p); check(p[0] == 1 && p[1] == 1 && p[2] == 100 && p[3] == 13 && p[4] == 10, "motor 1 forward"); packet(3, 100, p); check(p[1] == 2, "motor 3 is mirrored"); packet(4, -1, p); check(p[1] == 1 && p[2] == 41, "slow is still above 40"); packet(2, 0, p); check(p[2] == 0, "zero is zero");
  Nec n; uint32_t t = 4294960000u; auto send = [&](int a, int key, int inv) { n.edge(t += 50000); n.edge(t += 13500); int k = -1; for (int b : {a, 255 - a, key, inv}) for (int i = 0; i < 8; i++) k = n.edge(t += (b >> i) & 1 ? 2250 : 1125); return k; };
  check(send(0, 0x46, 0xB9) == 0x46 && !n.again, "remote: up, across the clock's wrap"); for (int i = 0; i < 3; i++) { check(n.edge(t += 40000) == -1, "remote: pause"); check(n.edge(t += 11250) == 0x46 && n.again, "remote: held"); n.edge(t += 2800); } n.edge(t += 300000); check(n.edge(t += 11250) == -1, "remote: too late for a repeat"); check(send(0, 0x46, 0xB8) == -1, "remote: a broken code is ignored"); check(send(1, 0x46, 0xB9) == -1, "another remote is ignored");
  int v = 0; check(number("x=5&y=-7", "y", v) && v == -7, "number"); check(!number("x=5", "y", v) && !number("x=", "x", v) && !number("x=5z", "x", v) && !number("xx=5", "x", v) && !number("", "x", v), "not a number");
  Gate g(md5, nonce, "acebott", "right-password"); check(g.check("POST", "/drive?x=1", "") == 0 && g.check("POST", "/", "Basic Y2FyOnJpZ2h0LXBhc3N3b3Jk") == 0, "no password"); g.challenge(false);
  const auto a = answer("right-password", "nonce0", "00000001", "/drive?x=1"); check(g.check("POST", "/drive?x=1", a) == 1, "right password"); check(g.check("POST", "/drive?x=1", a) == -1, "the same answer twice is refused"); check(g.check("POST", "/drive?x=2", a) == -2 && g.check("GET", "/drive?x=1", a) == -2, "an answer fits only its own request");
  check(g.check("POST", "/", answer("wrong-password", "nonce0", "00000002", "/")) == -2, "wrong password"); check(g.check("POST", "/", answer("right-password", "made-up", "00000001", "/")) == -1, "made-up nonce"); check(g.check("POST", "/", answer("right-password", "", "00000001", "/")) == -1, "empty nonce"); check(g.check("POST", "/", "Digest ") == 0 && g.check("POST", "/", "Digest =,\",=\"") == -2, "rubbish");
  return bad ? 1 : 0;
}
