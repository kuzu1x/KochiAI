import { NextResponse } from "next/server";

type EngineMatchesResponse = {
  matches: Array<{
    match_id: string | null;
    champion: string | null;
    role: string | null;
    win: boolean | null;
    kda: string;
  }>;
};

export async function GET() {
  const engineUrl = process.env.KOCHI_ENGINE_URL ?? "http://127.0.0.1:8000";

  try {
    const response = await fetch(`${engineUrl}/matches`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Engine request failed with ${response.status}.` },
        { status: response.status },
      );
    }

    const data = (await response.json()) as EngineMatchesResponse;
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: `Could not reach Kochi engine at ${engineUrl}.` },
      { status: 503 },
    );
  }
}
