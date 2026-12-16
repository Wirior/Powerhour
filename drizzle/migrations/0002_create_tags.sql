CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  name text NOT NULL,
  exclusive_group text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category_id, name)
);
CREATE TABLE public.clip_tags (
  clip_id uuid NOT NULL REFERENCES public.clips(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (clip_id, tag_id)
);
CREATE INDEX clip_tags_tag_idx ON public.clip_tags(tag_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tags TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clip_tags TO authenticated;
GRANT ALL ON public.tags TO service_role;
GRANT ALL ON public.clip_tags TO service_role;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clip_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed in read" ON public.tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin insert" ON public.tags FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin update" ON public.tags FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin delete" ON public.tags FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "signed in read" ON public.clip_tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin insert" ON public.clip_tags FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin delete" ON public.clip_tags FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));