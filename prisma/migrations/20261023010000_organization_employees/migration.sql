-- Сотрудники организаций и сканы их паспортов.
CREATE TABLE "OrganizationEmployee" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationEmployee_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrganizationEmployee_organizationId_idx" ON "OrganizationEmployee"("organizationId");

ALTER TABLE "OrganizationEmployee" ADD CONSTRAINT "OrganizationEmployee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationDocument" ADD COLUMN "employeeId" TEXT;

CREATE INDEX "OrganizationDocument_employeeId_idx" ON "OrganizationDocument"("employeeId");

ALTER TABLE "OrganizationDocument" ADD CONSTRAINT "OrganizationDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "OrganizationEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
