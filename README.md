# GROUPCHAT

> The chat is the cap table.
>
> A token-gated group chat where every room launches a real Bags coin and
> royalty splits rebalance weekly toward whoever actually shows up.

Built for the **Bags Hackathon — $1M Social Finance track, June 2026**.

---

## The pitch in 60 seconds

Group chats die for the same reason every time: lurkers and early buyers
extract all the value, posters get nothing, and the people who keep the
room alive eventually leave. Friend.tech paid early holders. Telegram
trading rooms pay nobody. Discord pays the platform.

**GROUPCHAT pays the people who do the work.**

1. Anyone can launch a group in 30 seconds. We mint a real token through
   the Bags SDK and create a fee-share configuration that includes a
   500 bps protocol fee to the GROUPCHAT partner key.
2. Hold the coin to read and post. We verify holdings on-chain by reading
   SPL balances from a linked Solana wallet (Phantom / Solflare /
   anything that signs).
3. Every Sunday at 00:00 UTC a cron reads the on-chain activity log,
   computes a weekly score per member, and pushes new royalty splits via
   Bags `updateFeeShare`. No vote, no admin discretion — just the
   formula:

   ```
   score    = sqrt(min(messages, 10/hr)) * 5
            + distinctReactors * 1.0
            + tipsReceivedUsd  * 2.0
   newBps   = 0.7 * (score / totalScore) + 0.3 * carry
   ```

   Anti-spam is baked in (10 msgs/hour cap, reactors de-duped per user).

The result: posters rise, lurkers fade, the protocol earns 500 bps on
every swap forever, and there's finally a chat product where shutting up
actually costs you something.

---

## Architecture

```
                  ┌─────────────────────┐
                  │   X (OAuth 2 PKCE)  │  identity
                  └──────────┬──────────┘
                             │
   ┌─────────────────────────┴──────────────────────────┐
   │                     groupchat (Vite SPA)             │
   │  React Query hooks generated from OpenAPI spec        │
   │  Phantom / Solflare wallet signing for on-chain link  │
   └──────────────┬──────────────────────────┬───────────┘
                  │ /api/* via shared proxy  │ ws /ws
                  ▼                          ▼
   ┌─────────────────────────────────────────────────────┐
   │             api-server (Express + TS)                │
   │  • OpenAPI-first (Zod validators + Orval client gen) │
   │  • Drizzle ORM → Postgres                            │
   │  • express-session + signed cookie auth              │
   │  • WebSocket fan-out for messages / rebalance / tips │
   │  • SSRF-hardened link previews                       │
   │  • Object Storage (GCS-compatible) for images        │
   │  • Weekly rebalance cron                             │
   └────────┬────────────────────────────┬───────────────┘
            │                            │
            ▼                            ▼
   ┌─────────────────┐         ┌────────────────────────┐
   │   Postgres      │         │   Bags SDK             │
   │   (Drizzle)     │         │  • createTokenInfo     │
   │   users         │         │  • createFeeShareConf  │
   │   groups        │         │  • updateFeeShare      │
   │   messages      │         │  Solana web3.js        │
   │   group_members │         │  • SPL balance reads   │
   │   tips, etc.    │         │   (holder verification)│
   └─────────────────┘         └────────────────────────┘
```

### Repo layout (pnpm workspace)

```
artifacts/
  api-server/        Express API + WS + cron + Bags integration
  groupchat/         React + Vite SPA (the product)
  mockup-sandbox/    Internal component preview server (dev only)
lib/
  api-spec/          OpenAPI source of truth
  api-zod/           Zod schemas generated from the spec
  api-client-react/  React Query hooks generated from the spec
  db/                Drizzle schema + connection pool
scripts/
  src/seed-demo.ts   Seeds 3 demo groups with realistic chat history
```

The contract is OpenAPI-first. The server validates requests with the
generated Zod schemas; the client uses generated React Query hooks. There
is no manual fetch glue — break the contract and TypeScript breaks the
build.

---

## Live mode vs demo mode

The whole product runs in two modes, selected automatically:

| Mode  | Trigger                       | What happens                                                                     |
|-------|-------------------------------|----------------------------------------------------------------------------------|
| Live  | `BAGS_API_KEY` is set         | Real coin launches via Bags, real on-chain SPL balance verification, real fees.  |
| Demo  | `BAGS_API_KEY` is unset       | Token mints / balances are simulated locally so the UX still works end-to-end.    |

A small yellow "simulated" badge in the top nav shows when you're in
demo mode. To force-disable live mode even with the key present, set
`BAGS_LIVE_MODE=false`.

---

## Getting started

This is a pnpm monorepo running on Replit. All artifacts boot through
workflows; the shared proxy routes paths to each service.

```bash
# install
pnpm install

# create the database schema
pnpm --filter @workspace/db run push

# (optional) seed 3 demo groups with realistic chat history
pnpm --filter @workspace/scripts run seed-demo

# the workflows defined in artifact.toml will boot automatically
# in Replit — open the preview to see the product.
```

### Required environment

| Var                              | Required for | Notes                                                  |
|----------------------------------|--------------|--------------------------------------------------------|
| `DATABASE_URL`                   | Always       | Provided by Replit Postgres                            |
| `SESSION_SECRET`                 | Always       | Anything random and long                               |
| `X_CLIENT_ID` / `X_CLIENT_SECRET`| Sign-in      | Create an X app, callback `/api/auth/x/callback`       |
| `BAGS_API_KEY`                   | Live mode    | Flips the whole product into real on-chain operation   |
| `PUBLIC_OBJECT_SEARCH_PATHS`     | Always       | Object storage public read paths                       |
| `PRIVATE_OBJECT_DIR`             | Always       | Object storage upload destination                      |

---

## What makes this hackathon-grade

- **Real Bags integration.** Not a clone of Bags — a *partner* on Bags.
  Every group launch creates a real `createFeeShareConfiguration` with
  the GROUPCHAT key embedded for 500 bps. We earn alongside our users on
  every swap, forever.
- **On-chain holder verification.** Wallet linking uses signed-message
  proof (no transaction fee). Membership is reconciled from SPL balances
  via a configurable RPC, with a TTL cache so hot rooms don't hammer the
  endpoint.
- **Activity that actually settles on-chain.** The weekly rebalance
  pushes `updateFeeShare` to Bags admin. There's no off-chain payout
  ledger to trust.
- **Real-time chat at production quality.** Replies, edits, deletes,
  reactions, tips, mentions with autocomplete, link previews with SSRF
  protection, image uploads, search, mobile bottom-sheets, dark mode.
- **Strict typesafety end-to-end.** Single OpenAPI source of truth,
  generated Zod + React Query, full `pnpm typecheck` passes.

---

## License

MIT.
