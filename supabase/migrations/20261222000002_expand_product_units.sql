-- Expand allowed product units for Nepal retail/kirana/herbal/general shops
-- Adds g, ml, box, dozen, bottle, strip, bag, bundle, can, jar, pouch, roll, pair, set, tablet, metre.
alter table public.products drop constraint if exists products_unit_check;

alter table public.products
  add constraint products_unit_check check (
    unit in (
      'piece',
      'g',
      'kg',
      'ml',
      'litre',
      'packet',
      'box',
      'dozen',
      'bottle',
      'strip',
      'bag',
      'bundle',
      'can',
      'jar',
      'pouch',
      'roll',
      'pair',
      'set',
      'tablet',
      'metre'
    )
  );
