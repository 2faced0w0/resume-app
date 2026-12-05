-- The execution team and batch coordinators are one role. Nobody is assigned to a batch here:
-- invitation rights still come only from a Training Manager's assignment.
BEGIN;

-- Nothing else may change roles part way through.
LOCK TABLE "RoleAssignment", "BatchCoordinator" IN ACCESS EXCLUSIVE MODE;

-- A batch assignment held without the coordinator role is stale. It must not start working now.
DELETE FROM "BatchCoordinator" AS assignment
WHERE NOT EXISTS (
  SELECT 1 FROM "RoleAssignment" AS held
  WHERE held."userId" = assignment."userId" AND held."role" = 'coordinator'
);

-- Record who changed before the old rows go.
INSERT INTO "AuditEvent" ("actorId", "action", "target")
SELECT NULL, 'staff.role_merged', 'user:' || "userId"::text
FROM "RoleAssignment"
WHERE "role" = 'execution';

INSERT INTO "RoleAssignment" ("userId", "role")
SELECT "userId", 'coordinator'
FROM "RoleAssignment"
WHERE "role" = 'execution'
ON CONFLICT DO NOTHING;

DELETE FROM "RoleAssignment" WHERE "role" = 'execution';

-- PostgreSQL cannot drop one value from an enum, so the type is replaced.
ALTER TYPE "Role" RENAME TO "Role_before_merge";
CREATE TYPE "Role" AS ENUM ('admin', 'coordinator');
ALTER TABLE "RoleAssignment" ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role");
DROP TYPE "Role_before_merge";

COMMIT;
