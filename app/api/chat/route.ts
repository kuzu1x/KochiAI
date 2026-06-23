import { NextResponse } from "next/server";
import { generateKochiReply } from "@/app/lib/kochiMock";

type ChatPayload = {
  message?: unknown;
};

export async function POST(request: Request) {
  const payload = (await request.json()) as ChatPayload;

  if (typeof payload.message !== "string" || payload.message.trim().length === 0) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  return NextResponse.json({
    reply: generateKochiReply(payload.message),
  });
}
