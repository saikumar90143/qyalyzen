import fs from "node:fs";
import dns from "node:dns/promises";
import nodemailer from "nodemailer";

// Load .env.local without printing secrets
const env = {};
if (fs.existsSync(".env.local")) {
  for (const rawLine of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
} else {
  console.error("FAIL: .env.local not found in current folder:", process.cwd());
  process.exit(1);
}

const host = env.SMTP_HOST || "smtp.hostinger.com";
const port = Number(env.SMTP_PORT || "465");
const secure = env.SMTP_SECURE ? env.SMTP_SECURE === "true" : port === 465;
const user = env.SMTP_USER;
const pass = env.SMTP_PASS;
const to = env.QUOTE_RECEIVER || env.CONTACT_RECEIVER || user;

console.log("Config:", {
  host,
  port,
  secure,
  user: user || "(missing)",
  passSet: Boolean(pass && pass !== "YOUR_HOSTINGER_MAILBOX_PASSWORD"),
  passLength: pass ? pass.length : 0,
  to: to || "(missing)",
});

if (!user || !pass || pass === "YOUR_HOSTINGER_MAILBOX_PASSWORD") {
  console.error("FAIL: Replace YOUR_HOSTINGER_MAILBOX_PASSWORD in .env.local with your real mailbox password.");
  process.exit(1);
}

const domain = user.split("@")[1];
if (domain) {
  try {
    const mx = await dns.resolveMx(domain);
    console.log("MX records for", domain, ":", mx.map((r) => `${r.exchange} (prio ${r.priority})`));
  } catch (err) {
    console.warn("MX lookup warning for", domain, ":", err.message);
  }
}

const transporter = nodemailer.createTransport({
  host,
  port,
  secure,
  requireTLS: !secure && port === 587,
  auth: { user, pass },
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
});

try {
  console.log("Verifying SMTP login...");
  await transporter.verify();
  console.log("OK: SMTP login succeeded.");

  const info = await transporter.sendMail({
    from: `"Qualyzen Test" <${user}>`,
    to,
    subject: "Qualyzen SMTP Test Email",
    text: `Hostinger SMTP test succeeded at ${new Date().toISOString()}.`,
  });

  console.log("OK: Email accepted by Hostinger SMTP:", {
    messageId: info.messageId,
    accepted: info.accepted,
    rejected: info.rejected,
    response: info.response,
  });
} catch (err) {
  console.error("FAIL: SMTP error:", {
    code: err.code,
    responseCode: err.responseCode,
    command: err.command,
    message: err.message,
  });
  process.exit(1);
}
