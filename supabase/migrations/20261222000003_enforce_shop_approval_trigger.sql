-- Enforce Super Admin approval for newly self-registered shops at the database level
-- Prevents non-admin users from self-activating their shop or extending their own plan via REST API.

create or replace function private.enforce_shop_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    if tg_op = 'INSERT' then
      -- Any self-registered shop starts inactive (pending Super Admin approval)
      new.is_active := false;
      new.plan := 'Demo';
    elsif tg_op = 'UPDATE' then
      -- Non-admins cannot approve/activate themselves or change plan/expiry
      new.is_active := old.is_active;
      new.plan := old.plan;
      new.plan_expiry := old.plan_expiry;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_shop_approval() from public, anon;

drop trigger if exists trg_shops_enforce_approval on public.shops;
create trigger trg_shops_enforce_approval
  before insert or update on public.shops
  for each row execute function private.enforce_shop_approval();
