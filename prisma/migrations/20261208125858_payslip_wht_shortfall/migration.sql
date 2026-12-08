-- Withholding A8 could not deduct (SPEC §4.3); shown as a warning before a run is approved.
-- DEFAULT 0 only fills rows that already exist (none are capped before M5), then it is dropped:
-- every new payslip states the value from the engine. ALTER TABLE does not fire the LOCKED row triggers.
ALTER TABLE "Payslip" ADD COLUMN "whtShortfallSatang" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payslip" ALTER COLUMN "whtShortfallSatang" DROP DEFAULT;
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_whtShortfall_nonneg" CHECK ("whtShortfallSatang" >= 0);
