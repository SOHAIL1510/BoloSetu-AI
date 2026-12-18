import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { processConversationTurn } from "@/services/ai/conversation.service";
import { isCallClosingRemark } from "@/services/voice/language.service";
import { buildAudioPlayUrl, readFormParams, verifyTwilioWebhook } from "@/lib/webhook-auth";

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const callLogId = searchParams.get("callLogId");

    if (!callLogId) {
      return new NextResponse(
        `<Response><Say>Session error. Goodbye.</Say><Hangup/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    // 1. Fetch Call Log, Campaign, and Customer
    const callLog = await prisma.callLog.findUnique({
      where: { id: callLogId },
      include: { customer: true, campaign: true },
    });

    if (!callLog) {
      return new NextResponse(
        `<Response><Say>Session not found. Goodbye.</Say><Hangup/></Response>`,
        { headers: { "Content-Type": "text/xml" } }
      );
    }

    const campaign = callLog.campaign;
    const orgId = callLog.organizationId;

    // 2. Parse Twilio Speech Result
    const params = await readFormParams(req);
    const speechResult = params.SpeechResult || "";

    // 3. Get organization settings for host webhook url
    const settings = await prisma.organizationSetting.findUnique({
      where: { organizationId: orgId }
    });

    if (!verifyTwilioWebhook(req, settings, params)) {
      logger.warn({ callLogId }, "Rejected Twilio gather webhook with invalid signature");
      return new NextResponse("Forbidden", { status: 403 });
    }
    const publicUrl = settings?.publicWebhookUrl || "";
    const speechLang = campaign.language || "en-IN";

    // Handle empty speech / silence
    if (!speechResult.trim()) {
      const promptAgainText = speechLang.startsWith("hi")
        ? "माफ़ कीजियेगा, मैंने कुछ सुना नहीं। क्या आप दोहरा सकते हैं?"
        : "I'm sorry, I didn't catch that. Could you please repeat?";
      
      const retryTwiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" action="${publicUrl}/api/twilio/gather?callLogId=${callLogId}" method="POST" speechTimeout="auto" language="${speechLang}">
    <Play>${buildAudioPlayUrl(publicUrl, { text: promptAgainText, language: campaign.language, voice: campaign.voiceId, organizationId: orgId })}</Play>
  </Gather>
  <Say language="${speechLang === "hi-IN" ? "hi-IN" : "en-IN"}">Goodbye.</Say>
  <Hangup/>
</Response>`;

      return new NextResponse(retryTwiml, { headers: { "Content-Type": "text/xml" } });
    }

    // 4. Query LLM via central Conversation Service
    const aiResponse = await processConversationTurn(
      orgId,
      callLogId,
      speechResult,
      speechLang,
      false // isFirstTurn
    );

    // 5. Check if call should hang up (closing remarks or DNC opt-out)
    if (isCallClosingRemark(aiResponse) || callLog.leadStatus === "DO_NOT_CALL") {
      const endTwiml = `<?xml version="1.5" encoding="UTF-8"?>
<Response>
  <Play>${buildAudioPlayUrl(publicUrl, { text: aiResponse, language: campaign.language, voice: campaign.voiceId, organizationId: orgId })}</Play>
  <Hangup/>
</Response>`;
      return new NextResponse(endTwiml, { headers: { "Content-Type": "text/xml" } });
    }

    // 6. Otherwise, continue gather loop
    const loopTwiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech" action="${publicUrl}/api/twilio/gather?callLogId=${callLogId}" method="POST" speechTimeout="auto" language="${speechLang}">
    <Play>${buildAudioPlayUrl(publicUrl, { text: aiResponse, language: campaign.language, voice: campaign.voiceId, organizationId: orgId })}</Play>
  </Gather>
  <Say language="${speechLang === "hi-IN" ? "hi-IN" : "en-IN"}">Closing call. Goodbye.</Say>
  <Hangup/>
</Response>`;

    return new NextResponse(loopTwiml, {
      headers: { "Content-Type": "text/xml" },
    });
  } catch (error: any) {
    logger.error({ err: error.message }, "Gather API error");
    return new NextResponse(
      `<Response><Say>Error processing response. Goodbye.</Say><Hangup/></Response>`,
      { headers: { "Content-Type": "text/xml" } }
    );
  }
}
