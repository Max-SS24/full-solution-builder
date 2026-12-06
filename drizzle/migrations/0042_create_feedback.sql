CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('general','problem','listing','accessibility')),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  page text CHECK (page IS NULL OR char_length(page) <= 300),
  user_id uuid,
  sender_hash text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','resolved')),
  admin_note text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_created_idx ON public.feedback (created_at DESC);
CREATE INDEX feedback_sender_idx ON public.feedback (sender_hash, created_at);
GRANT SELECT ON public.feedback TO authenticated;
GRANT ALL ON public.feedback TO service_role;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read feedback" ON public.feedback FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.update_feedback(_id uuid, _status text, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF _status NOT IN ('new','reviewing','resolved') THEN RAISE EXCEPTION 'bad status'; END IF;
  IF char_length(coalesce(_note,'')) > 2000 THEN RAISE EXCEPTION 'note too long'; END IF;
  UPDATE public.feedback SET status = _status, admin_note = coalesce(_note,''), updated_at = now() WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found'; END IF;
  INSERT INTO public.audit_log (actor_id, action, entity, entity_id, details)
  VALUES (auth.uid(), 'feedback_update', 'feedback', _id::text, jsonb_build_object('status', _status));
END $$;
REVOKE EXECUTE ON FUNCTION public.update_feedback(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_feedback(uuid, text, text) TO authenticated;