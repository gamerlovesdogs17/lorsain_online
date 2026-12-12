import { NextResponse } from "next/server";
import { getObjectStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ key: string[] }> };

export async function GET(_request: Request, { params }: Props) {
  const parts = (await params).key ?? [];
  if (parts.length < 2 || parts.length > 4) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const key = parts.join("/");
  if (!key.startsWith("party-logos/") && !key.startsWith("party-banners/")) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (parts.some((p) => p.includes("..") || p.includes("\\"))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const storage = getObjectStorage();
    const obj = await storage.get(key);
    if (!obj) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return new NextResponse(new Uint8Array(obj.bytes), {
      status: 200,
      headers: {
        "Content-Type": obj.contentType || "image/webp",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
}
