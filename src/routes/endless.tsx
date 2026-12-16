import { createFileRoute } from "@tanstack/react-router";
import { Game } from "@/components/game/Game";

const title = "Endless mode — SteamGuess";
const description =
  "Guess Steam games from real player reviews with no daily limit: a new mystery game as soon as you finish one.";

export const Route = createFileRoute("/endless")({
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
  component: Endless,
});

function Endless() {
  return <Game mode="endless" />;
}
