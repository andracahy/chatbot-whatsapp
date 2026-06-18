import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAdminUser, forbidden } from "@/lib/session";
import { ingestDocument } from "@/lib/ai/rag";

const createSchema = z.object({
  source: z.string().min(1).max(120),
  text: z.string().min(1).max(50_000),
  botId: z.string().nullable().optional(), // null = global
});

// GET: daftar dokumen knowledge (tanpa embedding, hemat payload).
export async function GET() {
  if (!(await getAdminUser())) return forbidden();
  const chunks = await prisma.knowledgeChunk.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, botId: true, source: true, content: true, createdAt: true },
    take: 500,
  });
  return NextResponse.json({ chunks });
}

// POST: ingest teks → chunk + embed + simpan.
export async function POST(req: Request) {
  if (!(await getAdminUser())) return forbidden();

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Input tidak valid" }, { status: 400 });
  }
  try {
    const count = await ingestDocument(
      parsed.data.botId ?? null,
      parsed.data.source,
      parsed.data.text,
    );
    return NextResponse.json({ ok: true, chunks: count }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Ingest gagal: ${err.message}`
            : "Ingest gagal (cek model embedding)",
      },
      { status: 502 },
    );
  }
}
