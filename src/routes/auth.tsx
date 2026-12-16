import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/game/Logo";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/admin" });
  },
  head: () => ({
    meta: [
      { title: "Admin sign in — SteamGuess" },
      { name: "description", content: "Sign in to manage SteamGuess daily games." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = Route.useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/auth` });
    if (result.redirected) return;
    if (result.error) {
      setError("Sign-in didn't complete. Please try again.");
      setBusy(false);
      return;
    }
    await navigate({ to: "/admin" });
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6 text-center shadow-panel sm:p-8">
        <Logo size="sm" />
        <h1 className="mt-6 font-display text-2xl font-bold tracking-wide text-accent-foreground">Admin sign in</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Only needed to schedule daily games. Playing SteamGuess needs no account.
        </p>
        <button
          type="button"
          onClick={() => void signIn()}
          disabled={busy}
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-md border border-[#8E918F] bg-[#131314] pl-3 pr-3 text-sm font-medium leading-5 text-[#E3E3E3] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="mr-2.5 size-[18px] animate-spin" aria-hidden="true" />
          ) : (
            <svg aria-hidden="true" className="mr-2.5 size-[18px]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
            </svg>
          )}
          Sign in with Google
        </button>
        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <Link to="/" className="mt-6 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
          <ArrowLeft className="size-4" /> Back to the game
        </Link>
      </div>
    </main>
  );
}
