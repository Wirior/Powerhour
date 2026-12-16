import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppHeader } from "@/components/AppHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Logga in – PowerHour" },
      { name: "description", content: "Logga in för att titta på powerhours." },
      { property: "og:title", content: "Logga in – PowerHour" },
      { property: "og:description", content: "Logga in för att titta på powerhours." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/bibliotek" });
      } else {
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
        if (error) throw error;
        toast.success("Kolla din e-post och bekräfta kontot.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Något gick fel");
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="grid min-h-[calc(100vh-4rem)] place-items-center px-4">
        <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-border bg-card p-8">
          <h1 className="text-2xl font-bold">{mode === "in" ? "Logga in" : "Skapa konto"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Inloggning med Gamma kommer senare. Under testperioden används e-post.</p>
          <div className="mt-6 space-y-3">
            <Input type="email" required placeholder="E-post" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input type="password" required minLength={6} placeholder="Lösenord" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" className="w-full" disabled={busy}>{mode === "in" ? "Logga in" : "Skapa konto"}</Button>
          </div>
          <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-4 text-sm text-primary hover:underline">
            {mode === "in" ? "Inget konto? Skapa ett" : "Har du konto? Logga in"}
          </button>
        </form>
      </main>
    </div>
  );
}
