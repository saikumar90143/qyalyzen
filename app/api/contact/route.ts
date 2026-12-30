import { NextRequest, NextResponse } from "next/server";
import { contactFormSchema } from "@/lib/schemas";
import { EmailNotConfiguredError, sendContactEmail } from "@/lib/email";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid request payload." },
      { status: 400 }
    );
  }

  // Honeypot spam check: silently ignore automated bot submissions
  if (typeof body?.qz_hp === "string" && body.qz_hp.trim().length > 0) {
    console.warn("[Contact API]: Honeypot field triggered; skipping email send.");
    return NextResponse.json(
      {
        success: true,
        message: "Thank you for contacting Qualyzen. Your message has been received.",
      },
      { status: 200 }
    );
  }

  const clientIp = getClientIp(request.headers);
  if (isRateLimited(`contact:${clientIp}`)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Too many messages submitted from this network. Please wait a few minutes and try again.",
      },
      { status: 429 }
    );
  }

  const parseResult = contactFormSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Please review the highlighted fields and try again.",
        errors: parseResult.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const data = parseResult.data;

  try {
    const { referenceId } = await sendContactEmail(data);
    console.log("[Contact API Sent]:", { referenceId });

    return NextResponse.json(
      {
        success: true,
        referenceId,
        message:
          "Thank you for contacting Qualyzen. Your message has been received and our team will respond shortly.",
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof EmailNotConfiguredError) {
      console.error("[Contact API Configuration Error]:", error.message);
      return NextResponse.json(
        {
          success: false,
          code: "EMAIL_NOT_CONFIGURED",
          message:
            "Email delivery is not configured yet. Please set SMTP_USER and SMTP_PASS for Hostinger SMTP in your environment variables, or reach us directly via phone.",
        },
        { status: 503 }
      );
    }

    console.error("[Contact API Error]:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      {
        success: false,
        message:
          "We could not send your message right now due to an email server error. Please try again later or contact us directly.",
      },
      { status: 500 }
    );
  }
}
