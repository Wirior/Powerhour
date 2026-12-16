import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { HeaderSearch } from "@/components/HeaderSearch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export function AppHeader() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const link = "text-sm text-muted-foreground transition-colors hover:text-foreground";
  const active = { className: "text-sm font-semibold text-foreground" };
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-8 px-8">
        {user ? (
          <Link to="/bibliotek" className="font-display text-lg font-extrabold tracking-tight">
            Power<span className="text-primary">Hour</span>
          </Link>
        ) : (
          <Link to="/" className="font-display text-lg font-extrabold tracking-tight">
            Power<span className="text-primary">Hour</span>
          </Link>
        )}
        {user && (
          <nav className="flex items-center gap-6">
            <Link to="/klipp" className={link} activeProps={active}>Bibliotek</Link>
            <Link to="/slumpa" className={link} activeProps={active}>Slumpa powerhour</Link>
            {isAdmin && <Link to="/admin" className={link} activeProps={active}>Admin</Link>}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-3">
          {user ? (
            <>
              <HeaderSearch />
              <span className="hidden text-xs text-muted-foreground md:inline">{user.email}</span>
              <button aria-label="Logga ut" onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }} className="rounded-full p-2 text-muted-foreground hover:bg-secondary hover:text-foreground">
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Link to="/auth" className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-glow">Logga in</Link>
          )}
        </div>
      </div>
    </header>
  );
}
