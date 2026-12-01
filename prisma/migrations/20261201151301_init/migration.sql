-- CreateEnum
CREATE TYPE "CircleStatus" AS ENUM ('OPEN', 'ACTIVE', 'COMPLETED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PayoutOrder" AS ENUM ('JOIN_ORDER', 'SHUFFLED');

-- CreateTable
CREATE TABLE "Circle" (
    "id" SERIAL NOT NULL,
    "contractId" TEXT NOT NULL,
    "chainId" BIGINT NOT NULL,
    "admin" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "contributionAmount" DECIMAL(39,0) NOT NULL,
    "periodSecs" INTEGER NOT NULL,
    "maxMembers" INTEGER NOT NULL,
    "collateralAmount" DECIMAL(39,0) NOT NULL,
    "payoutOrder" "PayoutOrder" NOT NULL,
    "status" "CircleStatus" NOT NULL DEFAULT 'OPEN',
    "currentRound" INTEGER NOT NULL DEFAULT 0,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdLedger" INTEGER NOT NULL,
    "createdTxHash" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Circle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleMetadata" (
    "contractId" TEXT NOT NULL,
    "chainId" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleMetadata_pkey" PRIMARY KEY ("contractId","chainId")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" SERIAL NOT NULL,
    "circleId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "joinIndex" INTEGER NOT NULL,
    "payoutRound" INTEGER,
    "collateralLocked" DECIMAL(39,0) NOT NULL,
    "collateralRemaining" DECIMAL(39,0) NOT NULL,
    "defaulted" BOOLEAN NOT NULL DEFAULT false,
    "receivedPayout" BOOLEAN NOT NULL DEFAULT false,
    "exited" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Round" (
    "id" SERIAL NOT NULL,
    "circleId" INTEGER NOT NULL,
    "index" INTEGER NOT NULL,
    "recipient" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "paidOut" BOOLEAN NOT NULL DEFAULT false,
    "amountPaid" DECIMAL(39,0),
    "shortfall" DECIMAL(39,0),
    "paidOutAt" TIMESTAMP(3),
    "payoutTxHash" TEXT,

    CONSTRAINT "Round_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" SERIAL NOT NULL,
    "circleId" INTEGER NOT NULL,
    "roundIndex" INTEGER NOT NULL,
    "member" TEXT NOT NULL,
    "amount" DECIMAL(39,0) NOT NULL,
    "onTime" BOOLEAN NOT NULL,
    "ledger" INTEGER NOT NULL,
    "txHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DefaultRecord" (
    "id" SERIAL NOT NULL,
    "circleId" INTEGER NOT NULL,
    "roundIndex" INTEGER NOT NULL,
    "member" TEXT NOT NULL,
    "covered" DECIMAL(39,0) NOT NULL,
    "shortfall" DECIMAL(39,0) NOT NULL,
    "ledger" INTEGER NOT NULL,
    "txHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "DefaultRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChainEvent" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "ledger" INTEGER NOT NULL,
    "ledgerClosedAt" TIMESTAMP(3) NOT NULL,
    "txHash" TEXT NOT NULL,
    "topics" JSONB NOT NULL,
    "value" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChainEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndexerCursor" (
    "id" TEXT NOT NULL,
    "cursor" TEXT,
    "lastLedger" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexerCursor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "address" TEXT NOT NULL,
    "email" TEXT,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("address")
);

-- CreateTable
CREATE TABLE "Invite" (
    "code" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "chainId" BIGINT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxUses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "AuthChallenge" (
    "id" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderLog" (
    "id" SERIAL NOT NULL,
    "circleId" INTEGER NOT NULL,
    "roundIndex" INTEGER NOT NULL,
    "member" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Circle_status_idx" ON "Circle"("status");

-- CreateIndex
CREATE INDEX "Circle_admin_idx" ON "Circle"("admin");

-- CreateIndex
CREATE UNIQUE INDEX "Circle_contractId_chainId_key" ON "Circle"("contractId", "chainId");

-- CreateIndex
CREATE INDEX "Member_address_idx" ON "Member"("address");

-- CreateIndex
CREATE UNIQUE INDEX "Member_circleId_address_key" ON "Member"("circleId", "address");

-- CreateIndex
CREATE INDEX "Round_deadline_idx" ON "Round"("deadline");

-- CreateIndex
CREATE UNIQUE INDEX "Round_circleId_index_key" ON "Round"("circleId", "index");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_eventId_key" ON "Contribution"("eventId");

-- CreateIndex
CREATE INDEX "Contribution_member_idx" ON "Contribution"("member");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_circleId_roundIndex_member_key" ON "Contribution"("circleId", "roundIndex", "member");

-- CreateIndex
CREATE UNIQUE INDEX "DefaultRecord_eventId_key" ON "DefaultRecord"("eventId");

-- CreateIndex
CREATE INDEX "DefaultRecord_member_idx" ON "DefaultRecord"("member");

-- CreateIndex
CREATE UNIQUE INDEX "DefaultRecord_circleId_roundIndex_member_key" ON "DefaultRecord"("circleId", "roundIndex", "member");

-- CreateIndex
CREATE INDEX "ChainEvent_contractId_ledger_idx" ON "ChainEvent"("contractId", "ledger");

-- CreateIndex
CREATE INDEX "Invite_contractId_chainId_idx" ON "Invite"("contractId", "chainId");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderLog_circleId_roundIndex_member_kind_key" ON "ReminderLog"("circleId", "roundIndex", "member", "kind");

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Circle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Round" ADD CONSTRAINT "Round_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Circle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Circle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefaultRecord" ADD CONSTRAINT "DefaultRecord_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Circle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Circle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
