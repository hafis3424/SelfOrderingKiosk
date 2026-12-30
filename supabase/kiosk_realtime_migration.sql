-- ==============================================================================
-- Kiosk Live Menu, Stock & Offer Realtime Migration
-- ==============================================================================
-- Safe, idempotent migration (zero data loss!).
-- Adds branch_item_status, menu_items, categories, and brands to Supabase
-- Realtime so Sold Out toggles, Branch Offers, and menu edits push instantly
-- (< 1 second) to all running Kiosk screens with zero manual refresh.
-- ==============================================================================

do $$
declare
  tbl text;
  tables text[] := array[
    'branch_item_status',
    'menu_items',
    'categories',
    'brands'
  ];
begin
  foreach tbl in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
