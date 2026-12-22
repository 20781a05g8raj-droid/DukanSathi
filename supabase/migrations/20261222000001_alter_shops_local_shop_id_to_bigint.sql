-- Fix integer overflow on shop creation/login:
-- makeNumericId() generates 12-digit IDs (e.g. 917083108929), which exceed int4 max (2,147,483,647).
alter table public.shops
  alter column local_shop_id type bigint;
