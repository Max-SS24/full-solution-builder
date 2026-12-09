ALTER TABLE public.care_options
  ADD COLUMN IF NOT EXISTS provider_website_source text,
  ADD COLUMN IF NOT EXISTS website_lookup jsonb,
  ADD COLUMN IF NOT EXISTS website_lookup_at timestamptz;
COMMENT ON COLUMN public.care_options.provider_website_source IS 'official = supplied by the listing source; search = found by live web lookup and verified (phone + address + certificate)';
UPDATE public.care_options SET provider_website_source = 'official' WHERE provider_website IS NOT NULL AND provider_website_source IS NULL;