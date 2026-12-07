-- AlterTable
ALTER TABLE "LeaveType" ADD COLUMN     "minServiceMonths" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "LeaveAttachment" (
    "id" TEXT NOT NULL,
    "leaveRequestId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaveAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeaveAttachment_leaveRequestId_key" ON "LeaveAttachment"("leaveRequestId");

-- AddForeignKey
ALTER TABLE "LeaveAttachment" ADD CONSTRAINT "LeaveAttachment_leaveRequestId_fkey" FOREIGN KEY ("leaveRequestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Defence in depth behind the service checks (sniffed type, 5 MB limit).
ALTER TABLE "LeaveAttachment"
  ADD CONSTRAINT "LeaveAttachment_mimeType_check" CHECK ("mimeType" IN ('application/pdf', 'image/png', 'image/jpeg')),
  ADD CONSTRAINT "LeaveAttachment_size_check" CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880 AND "sizeBytes" = octet_length("data"));
ALTER TABLE "LeaveType" ADD CONSTRAINT "LeaveType_minServiceMonths_check" CHECK ("minServiceMonths" >= 0);
