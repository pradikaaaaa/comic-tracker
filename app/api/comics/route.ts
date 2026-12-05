import { NextResponse } from "next/server";
import { getComics } from "@/lib/sheet";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await getComics({ fresh: true });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
