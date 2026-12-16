import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminPage";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin — SteamGuess" },
      { name: "description", content: "Schedule upcoming SteamGuess mystery games and manage the game pool." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});
