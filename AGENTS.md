<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The day's answer never reaches a browser before that player finishes: game tables (`games`, `daily_games`, `player_games`, `player_stats`) have no browser grants, and only `src/lib/*.server.ts` reads them with the admin client. Why: any browser-readable row would leak the answer.
- Guesses are judged on the server (`recordGuess`), and the state sent to the client holds only unlocked reviews. Why: client-side checks would expose the answer.
- All Steam requests go through `src/lib/steam.server.ts`; the browser never calls Steam. Reviews try `/appreviews/<id>` first and fall back to `/ajaxappreviews/<id>`. Why: the first path was redirecting to the store home page when this was built.
- Endless rounds (`src/lib/endless.server.ts`) never use today's or an upcoming daily game, keep their answer server-side until the round ends, and take reviews saved on `games.reviews` (refreshed weekly). Why: endless play must not spoil the daily game or hit Steam every round.
- A share link for an endless round is `/challenge/<round id>`; opening it copies that round's game and reviews into the visitor's own round (`challenge_id` = the original round, one copy per player). Unfinished shared rounds are refused while their game is today's or an upcoming daily game. Why: the link must carry nothing about the game, and must not spoil the daily.
- Same-series detection runs on the server (`judgeAgainst` in `src/lib/game.server.ts`) and is stored on the guess (`sameSeries`): Steam franchise names from `fetchFranchises` (IStoreBrowseService/GetItems, publisher/developer names dropped) decide first, then the title rule `isSameSeries` in `src/lib/daily.ts`; a failed franchise lookup never fails the guess. Why: Steam's franchise field is empty on many games, and the answer's name must stay on the server.
- A day's reviews are stored once in `daily_games.reviews` (title already redacted) and reused. Why: every player sees the same clues and Steam is not hit per player.
- Game rules (UTC date, deterministic pick, streaks, share text, review selection) are pure functions in `src/lib/daily.ts` and `src/lib/reviews.ts`, covered by `src/test/daily.test.ts`. Why: they must stay testable without Steam or the database.
- Players are identified by a random id kept in the browser and passed to server functions; only the admin area uses sign-in. Why: the owner chose play without accounts.
- Admin server functions check `has_role` with the caller's client before loading `admin.server.ts`. Why: a route guard does not protect the function.
