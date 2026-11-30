-- The codes the Mac app signs in with (Better Auth's device-authorization plugin, cloud/src/auth.ts), as better-auth
-- 1.7.29 declares its table.
create table "deviceCode" ("id" text not null primary key, "deviceCode" text not null unique, "userCode" text not null unique, "userId" text, "expiresAt" date not null, "status" text not null, "lastPolledAt" date, "pollingInterval" integer, "clientId" text, "scope" text);
