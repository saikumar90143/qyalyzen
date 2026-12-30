import nodemailer from "nodemailer";
import { SITE_CONFIG } from "@/lib/config";
import type { ContactFormData, QuoteFormData } from "@/lib/schemas";
import { CONTACT_METHOD_LABELS, SERVICE_LABELS } from "@/lib/schemas";

// ---------------------------------------------------------------------------
// Error type for missing SMTP configuration
// ---------------------------------------------------------------------------
export class EmailNotConfiguredError extends Error {
  constructor(message = "Email delivery is not configured on the server.") {
    super(message);
    this.name = "EmailNotConfiguredError";
  }
}

// ---------------------------------------------------------------------------
// Hostinger Business Email SMTP configuration
// Docs: https://support.hostinger.com/en/articles/1583254-what-are-the-smtp-imap-and-pop3-settings-for-hostinger-email
//
// Required env vars (.env.local / hosting platform):
//   SMTP_USER   — Full Hostinger mailbox email (e.g. info@yourdomain.com)
//   SMTP_PASS   — Mailbox password
//
// Optional env vars:
//   SMTP_HOST         — Defaults to "smtp.hostinger.com"
//   SMTP_PORT         — Defaults to "465" (SSL/TLS). Use "587" for STARTTLS.
//   SMTP_SECURE       — Defaults to true when port is 465, false otherwise.
//   SMTP_FROM         — Defaults to SMTP_USER (must match authenticated mailbox or alias on Hostinger).
//   CONTACT_RECEIVER  — Destination inbox for Contact enquiries (defaults to SMTP_USER).
//   QUOTE_RECEIVER    — Destination inbox for Quote enquiries (defaults to CONTACT_RECEIVER, then SMTP_USER).
// ---------------------------------------------------------------------------
function getSmtpConfig() {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!user || !pass) {
    throw new EmailNotConfiguredError(
      "Missing SMTP_USER or SMTP_PASS environment variables for Hostinger SMTP."
    );
  }

  const host = process.env.SMTP_HOST?.trim() || "smtp.hostinger.com";
  const rawPort = Number(process.env.SMTP_PORT ?? "465");
  const port = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 465;

  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    secureEnv === "true" ? true : secureEnv === "false" ? false : port === 465;

  const fromAddress = process.env.SMTP_FROM?.trim() || user;
  const contactReceiver = process.env.CONTACT_RECEIVER?.trim() || user;
  const quoteReceiver = process.env.QUOTE_RECEIVER?.trim() || contactReceiver;

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromAddress,
    contactReceiver,
    quoteReceiver,
  };
}

function createTransporter(config: ReturnType<typeof getSmtpConfig>) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure && config.port === 587,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function serviceLabel(value: string | undefined): string {
  if (!value) return "Not specified";
  return SERVICE_LABELS[value] ?? value;
}

function contactMethodLabel(value: string | undefined): string {
  if (!value) return "Not specified";
  return CONTACT_METHOD_LABELS[value] ?? value;
}

function orFallback(
  value: string | undefined | null,
  fallback = "Not provided"
): string {
  return value?.trim() || fallback;
}

function formatTimestamp(): string {
  return new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function generateReferenceId(prefix: "QT" | "ENQ"): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `QZ-${prefix}-${datePart}-${randPart}`;
}

function row(label: string, htmlValue: string): string {
  return `
  <tr>
    <td style="padding:10px 0;border-bottom:1px solid #f1f5f9;width:170px;vertical-align:top;">
      <span style="font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(label)}</span>
    </td>
    <td style="padding:10px 0 10px 16px;border-bottom:1px solid #f1f5f9;vertical-align:top;">
      <span style="font-size:14px;color:#1e293b;font-weight:500;">${htmlValue}</span>
    </td>
  </tr>`;
}

// ---------------------------------------------------------------------------
// Quote Request Templates
// ---------------------------------------------------------------------------
function quoteNotificationHtml(
  data: QuoteFormData,
  receivedAt: string,
  referenceId: string
): string {
  const safeEmail = escapeHtml(data.email);
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New Quote Request – ${escapeHtml(referenceId)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:32px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(16,35,63,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#10233f 0%,#1a3558 100%);padding:32px 40px;">
              <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#1dcfc4;">
                Reference: ${escapeHtml(referenceId)}
              </p>
              <p style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">
                New Quote Request
              </p>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Qualyzen Website · ${escapeHtml(receivedAt)} IST</p>
            </td>
          </tr>

          <tr>
            <td style="padding:32px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${row("Full Name", escapeHtml(data.fullName))}
                ${row("Company", escapeHtml(data.company))}
                ${row("Business Email", `<a href="mailto:${safeEmail}" style="color:#0e857c;text-decoration:none;">${safeEmail}</a>`)}
                ${row("Phone", escapeHtml(data.phone))}
                ${row("Service Required", escapeHtml(serviceLabel(data.service)))}
                ${row("Equipment / System", escapeHtml(orFallback(data.equipmentSystem)))}
                ${row("Preferred Contact", escapeHtml(contactMethodLabel(data.preferredContact)))}
              </table>

              <div style="margin-top:28px;">
                <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;">Project Description &amp; Scope</p>
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:18px 20px;font-size:14px;line-height:1.7;color:#334155;white-space:pre-wrap;">${escapeHtml(data.projectDescription)}</div>
              </div>
            </td>
          </tr>

          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#64748b;">
                Reply directly to this email to respond to ${escapeHtml(data.fullName)} (${safeEmail}).
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function quoteNotificationText(
  data: QuoteFormData,
  receivedAt: string,
  referenceId: string
): string {
  return [
    `New Quote Request — ${referenceId}`,
    `Received: ${receivedAt} IST`,
    "",
    `Full Name: ${data.fullName}`,
    `Company: ${data.company}`,
    `Business Email: ${data.email}`,
    `Phone: ${data.phone}`,
    `Service Required: ${serviceLabel(data.service)}`,
    `Equipment / System: ${orFallback(data.equipmentSystem)}`,
    `Preferred Contact: ${contactMethodLabel(data.preferredContact)}`,
    "",
    "Project Description & Scope:",
    data.projectDescription,
  ].join("\n");
}

function quoteAutoReplyHtml(
  data: QuoteFormData,
  referenceId: string,
  publicEmail: string
): string {
  const firstName = escapeHtml(data.fullName.split(/\s+/)[0] || data.fullName);
  const safePublicEmail = escapeHtml(publicEmail);
  const phone = SITE_CONFIG.contact.phone;
  const phoneHref = phone.replace(/[^\d+]/g, "");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Quote Request Received – ${escapeHtml(referenceId)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:32px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(16,35,63,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#10233f 0%,#1a3558 100%);padding:36px 40px;text-align:center;">
              <p style="margin:0;font-size:26px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">Qualyzen</p>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Pharmaceutical Validation &amp; Qualification Support</p>
            </td>
          </tr>

          <tr>
            <td style="padding:36px 40px;">
              <p style="margin:0 0 14px;font-size:20px;font-weight:700;color:#10233f;">
                Thank you, ${firstName}!
              </p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#475569;">
                We have received your quotation request for <strong>${escapeHtml(serviceLabel(data.service))}</strong>. Our validation team will review your requirements and reach out via your preferred contact method (<strong>${escapeHtml(contactMethodLabel(data.preferredContact))}</strong>).
              </p>

              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 18px;margin-bottom:24px;">
                <p style="margin:0;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;font-weight:600;">Reference ID</p>
                <p style="margin:4px 0 0;font-size:16px;color:#10233f;font-weight:700;">${escapeHtml(referenceId)}</p>
              </div>

              <div style="background:#f0fdfa;border-left:4px solid #13a89e;border-radius:0 8px 8px 0;padding:16px 20px;margin-bottom:24px;">
                <p style="margin:0;font-size:13px;color:#0e857c;font-weight:700;">What happens next?</p>
                <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;color:#334155;line-height:1.8;">
                  <li>Initial review of your equipment or system scope</li>
                  <li>Follow-up discussion to confirm boundaries and deliverables</li>
                  <li>Structured technical proposal and quotation</li>
                </ul>
              </div>

              <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#475569;">
                If you need to share additional details or reference documents, reply to <a href="mailto:${safePublicEmail}" style="color:#0e857c;font-weight:600;">${safePublicEmail}</a>${phone ? ` or call <a href="tel:${escapeHtml(phoneHref)}" style="color:#0e857c;font-weight:600;">${escapeHtml(phone)}</a>` : ""} and mention reference <strong>${escapeHtml(referenceId)}</strong>.
              </p>
            </td>
          </tr>

          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#94a3b8;">
                © ${new Date().getFullYear()} ${escapeHtml(SITE_CONFIG.name)} · ${escapeHtml(SITE_CONFIG.contact.address.country)}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function quoteAutoReplyText(
  data: QuoteFormData,
  referenceId: string,
  publicEmail: string
): string {
  const firstName = data.fullName.split(/\s+/)[0] || data.fullName;
  return [
    `Thank you, ${firstName}!`,
    "",
    `We have received your quotation request for ${serviceLabel(data.service)}.`,
    `Reference ID: ${referenceId}`,
    `Preferred Contact Method: ${contactMethodLabel(data.preferredContact)}`,
    "",
    "What happens next?",
    "- Initial review of your equipment or system scope",
    "- Follow-up discussion to confirm boundaries and deliverables",
    "- Structured technical proposal and quotation",
    "",
    `If you have additional details to share, contact ${publicEmail} and mention reference ${referenceId}.`,
    "",
    `© ${new Date().getFullYear()} ${SITE_CONFIG.name}`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Contact Enquiry Templates
// ---------------------------------------------------------------------------
function contactNotificationHtml(
  data: ContactFormData,
  receivedAt: string,
  referenceId: string
): string {
  const safeEmail = escapeHtml(data.email);
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New Contact Enquiry – ${escapeHtml(referenceId)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:32px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(16,35,63,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#10233f 0%,#1a3558 100%);padding:32px 40px;">
              <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#1dcfc4;">
                Reference: ${escapeHtml(referenceId)}
              </p>
              <p style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">
                New Contact Enquiry
              </p>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Qualyzen Website · ${escapeHtml(receivedAt)} IST</p>
            </td>
          </tr>

          <tr>
            <td style="padding:32px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${row("Full Name", escapeHtml(data.fullName))}
                ${row("Company", escapeHtml(orFallback(data.company)))}
                ${row("Email", `<a href="mailto:${safeEmail}" style="color:#0e857c;text-decoration:none;">${safeEmail}</a>`)}
                ${row("Phone", escapeHtml(orFallback(data.phone)))}
                ${row("Service Interest", escapeHtml(serviceLabel(data.service)))}
              </table>

              <div style="margin-top:28px;">
                <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;">Message</p>
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:18px 20px;font-size:14px;line-height:1.7;color:#334155;white-space:pre-wrap;">${escapeHtml(data.message)}</div>
              </div>
            </td>
          </tr>

          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#64748b;">
                Reply directly to this email to respond to ${escapeHtml(data.fullName)} (${safeEmail}).
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function contactAutoReplyHtml(
  name: string,
  referenceId: string,
  publicEmail: string
): string {
  const firstName = escapeHtml(name.split(/\s+/)[0] || name);
  const safePublicEmail = escapeHtml(publicEmail);
  const phone = SITE_CONFIG.contact.phone;
  const phoneHref = phone.replace(/[^\d+]/g, "");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>We received your enquiry – Qualyzen</title>
</head>
<body style="margin:0;padding:0;background:#f4f7fa;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f7fa;padding:32px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(16,35,63,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#10233f 0%,#1a3558 100%);padding:36px 40px;text-align:center;">
              <p style="margin:0;font-size:26px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">Qualyzen</p>
              <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Pharmaceutical Validation &amp; Qualification Support</p>
            </td>
          </tr>

          <tr>
            <td style="padding:36px 40px;">
              <p style="margin:0 0 14px;font-size:20px;font-weight:700;color:#10233f;">
                Thank you, ${firstName}!
              </p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.7;color:#475569;">
                We have received your enquiry (reference <strong>${escapeHtml(referenceId)}</strong>) and a member of our validation team will review your message and follow up shortly.
              </p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:#475569;">
                In the meantime, if your matter is urgent, reach us at <a href="mailto:${safePublicEmail}" style="color:#0e857c;font-weight:600;">${safePublicEmail}</a>${phone ? ` or <a href="tel:${escapeHtml(phoneHref)}" style="color:#0e857c;font-weight:600;">${escapeHtml(phone)}</a>` : ""}.
              </p>

              <div style="background:#f0fdfa;border-left:4px solid #13a89e;border-radius:0 8px 8px 0;padding:16px 20px;">
                <p style="margin:0;font-size:13px;color:#0e857c;font-weight:700;">What happens next?</p>
                <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;color:#334155;line-height:1.8;">
                  <li>Our team reviews your enquiry</li>
                  <li>A validation specialist is assigned to your query</li>
                  <li>We respond with relevant guidance or next steps</li>
                </ul>
              </div>
            </td>
          </tr>

          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:12px;color:#94a3b8;">
                © ${new Date().getFullYear()} ${escapeHtml(SITE_CONFIG.name)} · ${escapeHtml(SITE_CONFIG.contact.address.country)}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function sendQuoteEmail(
  data: QuoteFormData
): Promise<{ referenceId: string }> {
  const config = getSmtpConfig();
  const transporter = createTransporter(config);
  const receivedAt = formatTimestamp();
  const referenceId = generateReferenceId("QT");

  // 1. Critical: deliver notification to business inbox first
  await transporter.sendMail({
    from: `"Qualyzen Website" <${config.fromAddress}>`,
    to: config.quoteReceiver,
    replyTo: data.email,
    subject: singleLine(
      `[${referenceId}] Quote Request: ${serviceLabel(data.service)} – ${data.company}`
    ),
    text: quoteNotificationText(data, receivedAt, referenceId),
    html: quoteNotificationHtml(data, receivedAt, referenceId),
  });

  // 2. Best-effort auto-reply so a bounce/throttle never hides a received lead
  try {
    await transporter.sendMail({
      from: `"Qualyzen" <${config.fromAddress}>`,
      to: data.email,
      replyTo: config.quoteReceiver,
      subject: singleLine(`Quote request received (${referenceId}) – Qualyzen`),
      text: quoteAutoReplyText(data, referenceId, config.quoteReceiver),
      html: quoteAutoReplyHtml(data, referenceId, config.quoteReceiver),
    });
  } catch (err) {
    console.warn("[Quote Auto-Reply Warning]:", {
      referenceId,
      error: err instanceof Error ? err.message : "Unknown error",
    });
  }

  return { referenceId };
}

export async function sendContactEmail(
  data: ContactFormData
): Promise<{ referenceId: string }> {
  const config = getSmtpConfig();
  const transporter = createTransporter(config);
  const receivedAt = formatTimestamp();
  const referenceId = generateReferenceId("ENQ");

  // 1. Critical: deliver notification to business inbox first
  await transporter.sendMail({
    from: `"Qualyzen Website" <${config.fromAddress}>`,
    to: config.contactReceiver,
    replyTo: data.email,
    subject: singleLine(
      `[${referenceId}] New Enquiry from ${data.fullName}${data.company ? ` (${data.company})` : ""}`
    ),
    text: [
      `New Contact Enquiry — ${referenceId}`,
      `Received: ${receivedAt} IST`,
      "",
      `Full Name: ${data.fullName}`,
      `Company: ${orFallback(data.company)}`,
      `Email: ${data.email}`,
      `Phone: ${orFallback(data.phone)}`,
      `Service Interest: ${serviceLabel(data.service)}`,
      "",
      "Message:",
      data.message,
    ].join("\n"),
    html: contactNotificationHtml(data, receivedAt, referenceId),
  });

  // 2. Best-effort auto-reply
  try {
    await transporter.sendMail({
      from: `"Qualyzen" <${config.fromAddress}>`,
      to: data.email,
      replyTo: config.contactReceiver,
      subject: singleLine(`We received your enquiry (${referenceId}) – Qualyzen`),
      html: contactAutoReplyHtml(
        data.fullName,
        referenceId,
        config.contactReceiver
      ),
    });
  } catch (err) {
    console.warn("[Contact Auto-Reply Warning]:", {
      referenceId,
      error: err instanceof Error ? err.message : "Unknown error",
    });
  }

  return { referenceId };
}
