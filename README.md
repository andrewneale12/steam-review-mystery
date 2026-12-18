# Steam Review Mystery

Build a polished, fully functional daily guessing game called SteamGuess.

The concept: Every day, players must identify a mystery Steam game by reading real Steam community reviews.

Design

Dark Steam-inspired interface.

Deep navy background with blue accents.

Modern, polished gaming aesthetic.

Responsive design for desktop and mobile.

Large STEAMGUESS logo.

Daily challenge countdown.

Gameplay

One shared mystery game per calendar day.

Six guesses per player.

Progressive review system: reveal another real review after every incorrect guess.

Show real Steam reviews, including their recommendation status, playtime and helpful votes.

Win and loss screens.

Daily streak tracking.

Shareable results.

Steam integration

Use the Steam Store search API for live game autocomplete.

Allow players to search thousands of Steam games.

Use Steam's GetAppReviews API to retrieve actual reviews.

Build secure server-side API endpoints so the browser does not call Steam directly.

Handle loading states, errors and rate limits.

Daily game system

All players must receive the same mystery game each day.

Use a consistent UTC daily date and deterministic game selection.

Maintain a curated pool of popular and lesser-known Steam games.

Never reveal the mystery game's name before the player finishes.

Player statistics

Track games played, games won, win percentage and streaks.

Save daily progress so refreshing the page doesn't reset the game.

Admin features

Create an admin area to select upcoming mystery games.

Preview reviews before publishing a daily game.

Avoid repeating recently used games.

Technical requirements

Use React, TypeScript and Tailwind CSS.

Use Supabase for database and player statistics.

Use server-side functions for Steam API requests.

Connect the project to GitHub.

Make the project deployable through Vercel.

Build the complete working application, not just a static mockup. Start with the playable game interface and Steam integration.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://steam-review-mystery.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/8487496a-a15e-479e-983b-9dc0d1b402e9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
