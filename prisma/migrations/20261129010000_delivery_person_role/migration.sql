-- Shown on team lists and invites: "Delivery person", not "Rider". The slug stays RIDER.
UPDATE "Role" SET "name" = 'Delivery person', "description" = 'Delivers for one outlet' WHERE "slug" = 'RIDER';
