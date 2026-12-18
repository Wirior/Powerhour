import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

// Redeems the one-time token from the Gamma callback for a Supabase session.
export const Route = createFileRoute("/auth_/klar")({
  ssr: false,
  component: AuthDone,
});

function AuthDone() {
  const navigate = useNavigate();
  useEffect(() => {
    const tokenHash = new URLSearchParams(window.location.hash.slice(1)).get("token_hash");
    window.history.replaceState(null, "", window.location.pathname);
    if (!tokenHash) {
      navigate({ to: "/auth", search: { error: "failed" }, replace: true });
      return;
    }
    supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" }).then(({ error }) => {
      if (error) navigate({ to: "/auth", search: { error: "failed" }, replace: true });
      else navigate({ to: "/bibliotek", replace: true });
    });
  }, [navigate]);
  return (
    <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">
      Loggar in…
    </div>
  );
}
