-- Data: owners and managers run their shop's own coupons (prisma/seed.ts has
-- the same; this reaches databases seeded before it).
INSERT INTO "Permission" ("id", "resource", "action", "description")
VALUES ('perm_outlet_coupon_manage', 'outlet_coupon', 'manage', 'Create and pause the outlet''s own coupons, which the outlet funds')
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT 'rp_' || r."id" || '_coupon_manage', r."id", p."id"
FROM "Role" r, "Permission" p
WHERE r."slug" IN ('OUTLET_OWNER', 'OUTLET_MANAGER')
  AND p."resource" = 'outlet_coupon' AND p."action" = 'manage'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
