import { createFileRoute } from "@tanstack/react-router";
import { Game } from "@/components/game/Game";

const title = "SteamGuess — Guess the Steam game from its reviews";
const description =
  "A daily guessing game: read real Steam community reviews and name the mystery game in six guesses. A new game for everyone every day.";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <Game mode="daily" />;
}
