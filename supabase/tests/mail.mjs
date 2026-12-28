import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  deliver,
  template,
  testAllowed,
  verified,
} from "../functions/_shared/mail.ts";
const ts = 1700000000;
const key = Buffer.alloc(32, 42), secret = "whsec_" + key.toString("base64");
const raw = '{"type":"email.delivered"}';
const mac = createHmac("sha256", key).update("message." + ts + "." + raw)
  .digest("base64");
const headers = new Headers({
  "svix-id": "message",
  "svix-timestamp": String(ts),
  "svix-signature": "v1,bad v1," + mac,
});
assert(verified(raw, headers, secret, ts * 1000));
assert(!verified(raw + " ", headers, secret, ts * 1000));
assert(!verified(raw, headers, secret, (ts + 301) * 1000));
assert(!verified(raw, headers, "whsec_wrong", ts * 1000));
const address = "allowed@example.invalid";
assert(!testAllowed(address, "live", address));
assert(!testAllowed(address, "test", "dis" + address));
assert(!testAllowed(address, "test", undefined));
assert(testAllowed(address, "test", address));
const n = {
  first: "<img src=x>",
  subject: "Husk\nfristen",
  body: "Svar & deltag",
  title: "A < B",
  event: "demo",
  kind: "reminder",
  category: "reminders",
  deadline: "2027-07-01T10:00:00Z",
};
const { html, text, subject } = template(n);
for (
  const value of ["#103047", "#087779", "#f2f6f8", "&lt;img", "&amp;", "12:00"]
) assert(html.includes(value));
assert(!html.includes("<img"));
assert(!subject.includes("\n"));
assert(
  text.includes("https://performio.dk/beta/aktiviteter?id=demo&vis=tilmelding"),
);
assert(
  template({ ...n, agreement: "abc", content: "PRIVATE" }).text.includes(
    "vis=aftaler&aftale=abc",
  ),
);
assert(
  !template({ ...n, agreement: "abc", content: "PRIVATE" }).html.includes(
    "PRIVATE",
  ),
);
assert(
  template({ ...n, kind: "retention" }).text.includes(
    "vis=brugere&niveau=system#retentionPanel",
  ),
);
const mock = async (url, opts) => {
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(opts.headers["Idempotency-Key"], "notice/test");
  assert.deepEqual(JSON.parse(opts.body).to, [address]);
  return Response.json({ id: "synthetic" });
};
assert.equal(
  (await deliver("fake", address, "notice/test", n, mock)).provider,
  "synthetic",
);
assert.equal(
  (await deliver(
    "fake",
    address,
    "notice/test",
    n,
    async () => new Response(null, { status: 429 }),
  )).code,
  429,
);
assert.equal(
  (await deliver("fake", address, "notice/test", n, async () => {
    throw Error("do not log");
  })).code,
  0,
);
console.log("Mail tests passed without network");
