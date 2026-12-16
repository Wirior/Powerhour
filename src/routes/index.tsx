import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Library, Shuffle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PowerHour – karaoke i webbläsaren" },
      { name: "description", content: "Titta på hela powerhours eller slumpa fram en egen timme av låtklipp." },
      { property: "og:title", content: "PowerHour – karaoke i webbläsaren" },
      { property: "og:description", content: "Titta på hela powerhours eller slumpa fram en egen timme av låtklipp." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // Redan inloggad skickas du vidare till flödet – startsidan är bara för dig som inte loggat in.
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: "/bibliotek", replace: true });
  },
  component: Index,
});

function Index() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1600px] flex-col justify-center px-8">
        <div className="pointer-events-none absolute -right-40 top-10 h-[520px] w-[520px] rounded-full bg-primary/20 blur-[140px]" />
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.3em] text-primary">PEAK ENTERTAINMENT</p>
        <h1 className="max-w-3xl text-6xl font-extrabold leading-[1.05]">
          Powerhours, eller slumpade klipp.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Välj powerhour eller klipp från biblioteket, eller låt sidan blanda ihop en ny av korta låtklipp, med intro och outro.
        </p>
        <div className="mt-10 flex gap-3">
          {user ? (
            <>
              <Link to="/slumpa" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-glow"><Shuffle className="h-4 w-4" /> Slumpa powerhour</Link>
              <Link to="/bibliotek" className="inline-flex items-center gap-2 rounded-full bg-secondary px-6 py-3 font-semibold hover:bg-accent"><Library className="h-4 w-4" /> Öppna flödet</Link>
            </>
          ) : (
            <Link to="/auth" className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-glow">Logga in för att titta</Link>
          )}
        </div>
      </main>
    </div>
  );
}
