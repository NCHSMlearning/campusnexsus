-- Reconcile the canonical Storage object path with each institution's existing
-- public logo URL. Both object keys were verified to exist before deployment.
update public.institutions
set logo_storage_path = '80a8075b-e93e-4387-84ca-18b0af459d40/nchsm-1796907595804.png',
    updated_at = now()
where id = '80a8075b-e93e-4387-84ca-18b0af459d40'
  and logo_url = 'https://irahplkvocaakjxuisto.supabase.co/storage/v1/object/public/institution-logos/80a8075b-e93e-4387-84ca-18b0af459d40/nchsm-1796907595804.png'
  and logo_storage_path is distinct from '80a8075b-e93e-4387-84ca-18b0af459d40/nchsm-1796907595804.png';

update public.institutions
set logo_storage_path = '2b11a73a-6634-4a86-abfe-b712a4e222f9/nyanchwa-1795619930392.jpg',
    updated_at = now()
where id = '2b11a73a-6634-4a86-abfe-b712a4e222f9'
  and logo_url = 'https://irahplkvocaakjxuisto.supabase.co/storage/v1/object/public/institution-logos/2b11a73a-6634-4a86-abfe-b712a4e222f9/nyanchwa-1795619930392.jpg'
  and logo_storage_path is distinct from '2b11a73a-6634-4a86-abfe-b712a4e222f9/nyanchwa-1795619930392.jpg';

-- Keep the institution-logos bucket public for direct downloads by known URL,
-- but do not allow anonymous object listing through a broad SELECT policy.
drop policy if exists cnx_institution_logos_public_read on storage.objects;
