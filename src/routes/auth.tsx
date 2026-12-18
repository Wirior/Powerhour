import { createFileRoute } from "@tanstack/react-router";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";

const ERRORS: Record<string, string> = {
  not_configured: "Gamma-inloggning är inte konfigurerad än.",
  denied: "Inloggningen avbröts.",
  state: "Inloggningen gick ut eller kom från fel ställe. Försök igen.",
  no_email: "Ditt Gamma-konto saknar e-postadress.",
  failed: "Inloggningen misslyckades. Försök igen.",
};

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search["error"] === "string" ? { error: search["error"] } : {},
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
  const { error } = Route.useSearch();
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="grid min-h-[calc(100vh-4rem)] place-items-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8">
          <h1 className="text-2xl font-bold">Logga in</h1>
          <p className="mt-1 text-sm text-muted-foreground">Logga in med ditt Chalmers IT-konto.</p>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {ERRORS[error] ?? ERRORS["failed"]}
            </p>
          )}
          <Button asChild className="mt-6 w-full">
            {/* Full page navigation: the server route redirects to Gamma. */}
            <a href="/auth/gamma">Logga in med Gamma</a>
          </Button>
        </div>
      </main>
    </div>
  );
}
