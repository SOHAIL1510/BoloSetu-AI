import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { processConversationTurn } from "@/services/ai/conversation.service";
import { buildAudioPlayUrl, readFormParams, verifyTwilioWebhook } from "@/lib/webhook-auth";

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    const campaignId = searchParams.get("campaignId");
    const callLogId = searchParams.get("callLogId");

    if (!customerId || !campaignId || !callLogId) {
      return new NextResponse(
        `<Response><Say>Error. Missing session parameters.</Say><Reject/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    const callLog = await prisma.callLog.findUnique({
      where: { id: callLogId },
    });

    if (!callLog) {
      return new NextResponse(
        `<Response><Say>Error. Call session log not found.</Say><Reject/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    const orgId = callLog.organizationId;
    const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });

    if (!campaign || !customer) {
      return new NextResponse(
        `<Response><Say>Error. Customer or campaign not found.</Say><Reject/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    // Retrieve Organization Settings
    const settings = await prisma.organizationSetting.findUnique({ where: { organizationId: orgId } });
    if (!verifyTwilioWebhook(req, settings, await readFormParams(req))) {
      logger.warn({ callLogId }, "Rejected Twilio TwiML webhook with invalid signature");
      return new NextResponse("Forbidden", { status: 403 });
    }

    const publicUrl = settings?.publicWebhookUrl || "";

    // Generate AI Greeting Text via central Conversation Service
    const greeting = await processConversationTurn(
      orgId,
      callLogId,
      "",
      campaign.language,
      true // isFirstTurn
    );

    const speechLang = campaign.language || "en-IN";

    // Generate TwiML XML
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" action="${publicUrl}/api/twilio/gather?callLogId=${callLogId}" method="POST" speechTimeout="auto" language="${speechLang}">
    <Play>${buildAudioPlayUrl(publicUrl, { text: greeting, language: campaign.language, voice: campaign.voiceId, organizationId: orgId })}</Play>
  </Gather>
  <Say language="${speechLang === "hi-IN" ? "hi-IN" : "en-IN"}">I didn't hear anything. Closing call. Goodbye.</Say>
  <Hangup/>
</Response>`;

    return new NextResponse(twiml, {
      headers: { "Content-Type": "text/xml" },
    });
  } catch (error: any) {
    logger.error({ err: error.message }, "Twiml API error");
    return new NextResponse(
      `<Response><Say>Error occurred. Goodbye.</Say><Hangup/></Response>`,
      { headers: { "Content-Type": "text/xml" } }
    );
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
