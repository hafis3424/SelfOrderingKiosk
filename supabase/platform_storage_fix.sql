-- Allow platform_admin to upload, update, and delete food photos & brand logos
-- in the Supabase Storage 'menu-images' bucket (run once in SQL Editor).

drop policy if exists "menu_images_platform_admin_insert" on storage.objects;
create policy "menu_images_platform_admin_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );

drop policy if exists "menu_images_platform_admin_update" on storage.objects;
create policy "menu_images_platform_admin_update" on storage.objects
  for update to authenticated using (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );

drop policy if exists "menu_images_platform_admin_delete" on storage.objects;
create policy "menu_images_platform_admin_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'menu-images'
    and public.current_user_role() in ('super_admin', 'platform_admin')
  );
