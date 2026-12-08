ALTER TABLE public.feedback
  ADD COLUMN display_name TEXT,
  ADD COLUMN email TEXT;

ALTER TABLE public.feedback DROP CONSTRAINT feedback_kind_check;
ALTER TABLE public.feedback ADD CONSTRAINT feedback_kind_check
  CHECK (kind = ANY (ARRAY['general'::text, 'problem'::text, 'listing'::text, 'accessibility'::text, 'question'::text, 'care'::text]));

ALTER TABLE public.feedback ADD CONSTRAINT feedback_display_name_check
  CHECK (display_name IS NULL OR char_length(display_name) <= 100);
ALTER TABLE public.feedback ADD CONSTRAINT feedback_email_check
  CHECK (email IS NULL OR char_length(email) <= 254);