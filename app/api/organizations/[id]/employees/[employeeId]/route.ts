import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { assertSeatOps } from "@/lib/permissions";
import { deleteStoredFile } from "@/lib/object-storage.server";

async function findEmployee(seatId: string, organizationId: string, employeeId: string) {
  return prisma.organizationEmployee.findFirst({
    where: { id: employeeId, organizationId, organization: { seatId } },
    include: { documents: true },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string; employeeId: string } }) {
  const auth = await assertSeatOps(await getSession());
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const employee = await findEmployee(auth.session.seatId, params.id, params.employeeId);
  if (!employee) return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const fullName = body.fullName !== undefined ? String(body.fullName).trim().replace(/\s+/g, " ") : employee.fullName;
  if (!fullName) return NextResponse.json({ error: "Укажите ФИО сотрудника" }, { status: 400 });

  const updated = await prisma.organizationEmployee.update({
    where: { id: employee.id },
    data: {
      fullName,
      ...(body.note !== undefined ? { note: String(body.note).trim() } : {}),
    },
  });
  return NextResponse.json({ ok: true, employee: updated });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string; employeeId: string } }) {
  const auth = await assertSeatOps(await getSession());
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const employee = await findEmployee(auth.session.seatId, params.id, params.employeeId);
  if (!employee) return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });

  await Promise.all(employee.documents.map((d) => deleteStoredFile(d.filePath)));
  await prisma.organizationEmployee.delete({ where: { id: employee.id } });
  return NextResponse.json({ ok: true });
}
