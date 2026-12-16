import { Link, createFileRoute } from "@tanstack/react-router";
import { Game } from "@/components/game/Game";

const title = "Can you guess this Steam game? — SteamGuess";
const description = "Someone shared a SteamGuess game with you. Read the same player reviews and name the game in six guesses.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A shared endless round: /challenge/<round id>. The id says nothing about the game.
export const Route = createFileRoute("/challenge/$roundId")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Challenge,
});

function Challenge() {
  const { roundId } = Route.useParams();
  if (!UUID.test(roundId)) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-lg border bg-card p-6 text-center shadow-panel">
          <h1 className="font-display text-2xl font-bold tracking-wide text-accent-foreground">This link doesn't lead to a game</h1>
          <p className="mt-2 text-sm text-muted-foreground">Check that the whole link was copied, or start your own endless run.</p>
          <Link to="/endless" className="mt-4 inline-block font-medium text-primary hover:underline">
            Play Endless
          </Link>
        </div>
      </main>
    );
  }
  return <Game key={roundId} mode="endless" challengeId={roundId} />;
}
