-- An account created by HR has no password until it is activated (SPEC §3.1).
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
