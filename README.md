# Home Project Assistant

An AI-powered home improvement assistant built on Cloudflare Workers. Describe a home problem (leaky faucet, running toilet, etc.) and the agent will diagnose the root cause, search for parts online with real prices, present them for your approval, provide purchase links, and track your orders with delivery notifications.

## How It Works

1. **You describe a problem** — "My kitchen faucet is leaking"
2. **Agent analyzes it** — Identifies the root cause, difficulty level, and estimated repair time
3. **Agent searches for parts** — Finds real products with prices from online retailers
4. **You approve the parts list** — Review the parts and estimated total cost, then click Approve or Reject
5. **You buy the parts** — Direct purchase links are provided for each item
6. **Agent tracks delivery** — Mark items as ordered with tracking numbers; the agent schedules check-ins and notifies you of delivery status

## Prerequisites

- **Node.js** >= 18 (tested with v20)
- **npm** (comes with Node.js)

## Setup

### 1. Clone the repository

```bash
git clone https://github.com/amogh240/cf_ai_project.git
cd cf_ai_project
```

### 2. Install dependencies

```bash
cd npc-games-agent
npm install
```

This will install all packages and automatically apply a patch to `workers-ai-provider` that fixes multi-step tool chaining (via `patch-package`).

### 3. Set up environment variables

Copy the example env file:

```bash
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and add your API keys:

```
GOOGLE_SEARCH_API_KEY=your-key-here
GOOGLE_SEARCH_CX=your-cx-here
```

#### Getting Google Custom Search API keys (optional but recommended)

The agent uses Google Custom Search to find real products and prices. Without these keys, it falls back to DuckDuckGo HTML scraping, which may return less reliable results.

1. **API Key**: Go to [Google Cloud Console > Credentials](https://console.cloud.google.com/apis/credentials), create a project if needed, and create an API key. Then enable the "Custom Search API" under [APIs & Services](https://console.cloud.google.com/apis/library/customsearch.googleapis.com).

2. **Search Engine ID (CX)**: Go to [Programmable Search Engine](https://programmablesearchengine.google.com/), create a new search engine, set it to "Search the entire web", and copy the Search Engine ID.

Free tier allows 100 search queries per day.

### 4. Start the dev server

```bash
npm run dev
```

This starts a local Vite dev server with the Cloudflare Workers runtime. Open the URL shown in the terminal (usually `http://localhost:5173`).

## Usage

Once the app is running, you'll see a chat interface. Type a home project or problem, for example:

- "My kitchen faucet is leaking from the handle"
- "I want to install a ceiling fan in my bedroom"
- "My toilet keeps running after flushing"
- "I need to patch a 4-inch hole in my drywall"

The agent will:
1. Analyze the project (shown as a card with difficulty badge and time estimate)
2. Search for parts (each result displayed with name, price, retailer, and a link)
3. Present a parts list for your approval (with Approve/Reject buttons and total cost)
4. After approval, show direct purchase links for each part

When you've purchased items, tell the agent (e.g., "I ordered the replacement cartridge, tracking number is 1Z999AA10123456784") and it will track delivery for you.

## Project Structure

```
npc-games-agent/
  src/
    server.ts        — Chat agent (Durable Object, DB schema, system prompt)
    tools.ts         — All 11 tool definitions (analyze, search, approve, track, etc.)
    app.tsx          — React chat UI
    utils.ts         — Tool call processing and message cleanup
    shared.ts        — Shared constants (approval strings)
    client.tsx       — React DOM entry point
    components/      — UI components (cards, buttons, tool invocation cards, etc.)
  patches/           — Patch for workers-ai-provider multi-step tool fix
  wrangler.jsonc     — Cloudflare Workers configuration
  .dev.vars.example  — Template for environment variables
  package.json       — Dependencies and scripts
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start local dev server |
| `npm run start` | Alias for `npm run dev` |
| `npm run deploy` | Build and deploy to Cloudflare Workers |
| `npm run check` | Run Prettier, Biome lint, and TypeScript checks |
| `npm test` | Run tests with Vitest |
| `npm run types` | Regenerate `env.d.ts` from `wrangler.jsonc` |

## Deploying to Production

Deploying requires a free [Cloudflare account](https://dash.cloudflare.com/sign-up). Log in first:

```bash
npx wrangler login
```

Then set your secrets and deploy:

```bash
npx wrangler secret put GOOGLE_SEARCH_API_KEY
npx wrangler secret put GOOGLE_SEARCH_CX
npm run deploy
```

## Tech Stack

- **Runtime**: Cloudflare Workers with Durable Objects (stateful, per-user sessions)
- **AI Model**: Meta Llama 3.3 70B via Cloudflare Workers AI
- **AI SDK**: Vercel AI SDK v6 (tool definitions, streaming, agentic loops)
- **Frontend**: React 19, Tailwind CSS v4, Vite 7
- **Database**: SQLite (embedded in Durable Objects)
- **Parts Search**: Google Custom Search API (with DuckDuckGo fallback)
