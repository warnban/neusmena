import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { assertSeatOps } from "@/lib/permissions";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await assertSeatOps(await getSession());
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const org = await prisma.organization.findFirst({
    where: { id: params.id, seatId: auth.session.seatId },
  });
  if (!org) return NextResponse.json({ error: "Организация не найдена" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const fullName = String(body.fullName ?? "").trim().replace(/\s+/g, " ");
  if (!fullName) return NextResponse.json({ error: "Укажите ФИО сотрудника" }, { status: 400 });

  const employee = await prisma.organizationEmployee.create({
    data: { organizationId: org.id, fullName, note: String(body.note ?? "").trim() },
  });
  return NextResponse.json({ ok: true, employee });
}
