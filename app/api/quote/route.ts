import { NextRequest, NextResponse } from "next/server";
import { quoteFormSchema } from "@/lib/schemas";
import { EmailNotConfiguredError, sendQuoteEmail } from "@/lib/email";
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
    console.warn("[Quote API]: Honeypot field triggered; skipping email send.");
    return NextResponse.json(
      {
        success: true,
        message:
          "Thank you for reaching out. Your quotation enquiry has been received.",
      },
      { status: 200 }
    );
  }

  const clientIp = getClientIp(request.headers);
  if (isRateLimited(`quote:${clientIp}`)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Too many quote requests submitted from this network. Please wait a few minutes and try again.",
      },
      { status: 429 }
    );
  }

  const parseResult = quoteFormSchema.safeParse(body);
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
    const { referenceId } = await sendQuoteEmail(data);
    console.log("[Quote API Sent]:", { referenceId });

    return NextResponse.json(
      {
        success: true,
        referenceId,
        message:
          "Thank you for reaching out. Your quotation enquiry has been received and our technical validation team will be in touch shortly.",
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof EmailNotConfiguredError) {
      console.error("[Quote API Configuration Error]:", error.message);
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

    console.error("[Quote API Error]:", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return NextResponse.json(
      {
        success: false,
        message:
          "We could not send your quote request right now due to an email server error. Please try again later or contact us directly.",
      },
      { status: 500 }
    );
  }
}
