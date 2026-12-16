CREATE TABLE public.play_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  item_kind text NOT NULL CHECK (item_kind IN ('clip', 'video')),
  item_id uuid NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX play_events_played_at_idx ON public.play_events (played_at);
CREATE INDEX play_events_item_idx ON public.play_events (item_kind, item_id, played_at);
CREATE INDEX play_events_user_idx ON public.play_events (user_id, played_at DESC);

GRANT SELECT, INSERT ON public.play_events TO authenticated;
GRANT ALL ON public.play_events TO service_role;

ALTER TABLE public.play_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can log own plays" ON public.play_events
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can read own plays" ON public.play_events
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.popular_items(window_days integer default 14, max_rows integer default 60)
RETURNS TABLE(kind text, ref_id uuid, plays bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT pe.item_kind, pe.item_id, count(*)::bigint
  FROM public.play_events pe
  WHERE pe.played_at > now() - make_interval(days => window_days)
  GROUP BY pe.item_kind, pe.item_id
  ORDER BY count(*) DESC, pe.item_id
  LIMIT max_rows;
$$;

GRANT EXECUTE ON FUNCTION public.popular_items(integer, integer) TO authenticated;