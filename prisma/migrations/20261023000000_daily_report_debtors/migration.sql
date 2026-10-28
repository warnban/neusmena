-- Должники на момент закрытия ежедневного отчёта (у отчётов, закрытых раньше, — NULL).
ALTER TABLE "DailyReport" ADD COLUMN "debtors" JSONB;
