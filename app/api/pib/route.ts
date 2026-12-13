import { NextResponse } from "next/server";
import { parsePib } from "@/lib/schemes/engine";

// Today's government press releases from PIB. Browsers can't fetch pib.gov.in directly (CORS),
// so the server fetches it and returns clean JSON. Keep "&reg=3" or PIB redirects to the Hindi feed.
const PIB = "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3&reg=3";

export const revalidate = 1800; // refresh at most every 30 minutes

export async function GET() {
  try {
    const res = await fetch(PIB, {
      headers: { "User-Agent": "Mozilla/5.0 (TenderFinder Schemes)" },
      next: { revalidate },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error("PIB returned " + res.status);
    const items = parsePib(await res.text());
    return NextResponse.json({ items, fetchedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ items: [], error: "Couldn't reach the government press site right now." }, { status: 502 });
  }
}
