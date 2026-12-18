import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { processConversationTurn } from "@/services/ai/conversation.service";
import { buildAudioPlayUrl, readFormParams, verifyPlivoWebhook } from "@/lib/webhook-auth";

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    const campaignId = searchParams.get("campaignId");
    const callLogId = searchParams.get("callLogId");

    if (!customerId || !campaignId || !callLogId) {
      return new NextResponse(
        `<Response><Speak>Error. Session parameters missing.</Speak><Hangup/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    const callLog = await prisma.callLog.findUnique({
      where: { id: callLogId },
    });

    if (!callLog) {
      return new NextResponse(
        `<Response><Speak>Error. Call session log not found.</Speak><Hangup/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    const orgId = callLog.organizationId;
    const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });

    if (!campaign || !customer) {
      return new NextResponse(
        `<Response><Speak>Error. Configuration mismatch.</Speak><Hangup/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    // Retrieve Organization Settings
    const settings = await prisma.organizationSetting.findUnique({ where: { organizationId: orgId } });
    const publicUrl = settings?.publicWebhookUrl || "";

    // Reject anything not signed by Plivo with this organization's auth token
    if (!verifyPlivoWebhook(req, settings, await readFormParams(req))) {
      logger.warn({ callLogId }, "Rejected Plivo answer webhook with invalid signature");
      return new NextResponse("Forbidden", { status: 403 });
    }

    // Generate AI Greeting Text (First Turn)
    const greeting = await processConversationTurn(
      orgId,
      callLogId,
      "",
      campaign.language,
      true // isFirstTurn
    );

    const speechLang = campaign.language || "en-IN";

    // Generate Plivo XML
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <GetInput inputType="speech" action="${publicUrl}/api/webhooks/plivo/gather?callLogId=${callLogId}" method="POST" speechTimeout="auto" language="${speechLang}">
    <Play>${buildAudioPlayUrl(publicUrl, { text: greeting, language: campaign.language, voice: campaign.voiceId, organizationId: orgId })}</Play>
  </GetInput>
  <Speak language="${speechLang === "hi-IN" ? "hi-IN" : "en-IN"}">I didn't hear anything. Goodbye.</Speak>
  <Hangup/>
</Response>`;

    return new NextResponse(xml, {
      headers: { "Content-Type": "text/xml" },
    });
  } catch (error: any) {
    logger.error({ err: error.message }, "Plivo Answer webhook crash");
    return new NextResponse(
      `<Response><Speak>Internal connection error occurred. Goodbye.</Speak><Hangup/></Response>`,
      { headers: { "Content-Type": "text/xml" } }
    );
  }
}
