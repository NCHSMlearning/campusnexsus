-- Fix profile-edit failures caused by trigger functions invoking the private
-- schema as the authenticated caller. These guards retain their existing
-- checks, but execute with their postgres owner privileges as trigger guards.
-- The function search_path is already pinned to trusted schemas.
ALTER FUNCTION private.prevent_superadmin_profile_delete() SECURITY DEFINER;
ALTER FUNCTION private.prevent_superadmin_profile_insert() SECURITY DEFINER;
ALTER FUNCTION private.prevent_superadmin_profile_role_change() SECURITY DEFINER;
