# Skipping Stones

Cosy psychedelic monitoring centre on Reddit (Devvit + Phaser).

**Theme Park World loop:** operate the shared ward, then drop into the paint studio and feel the dose.

## Play loop

1. **Hub (operator)** — today’s AI protocol (always on), optional ward votes, trip reports
2. **Paint / Shell sessions (patient)** — pathway paint or shell matching; dose transforms the room
3. **Settle** — harmony/coverage logged; copyable trip report card

Votes need 3 people before they override the AI fallback — solo play is never a waiting room.

## Commands

```bash
npm install
npm run demo     # local sandbox (localhost:5173) — fake ward in localStorage
npm run login
npm run dev      # real Reddit playtest
npm run build
npm run type-check
```

## Competition model (v1)

Async soft-compete on one shared centre — not live PvP:

1. **Same daily protocol** — everyone paints today’s pathway (dose / motif / seed)
2. **Trip reports** — harmony/coverage show on the hub board (brag / compare); copy card for comments
3. **Ward votes** — steer tomorrow’s dose once 3+ people vote (collab + mild contest)
4. **No real-time** — you don’t paint on the same canvas at once; the hook is the shared ward + recurring session post

Template: [devvit-template-phaser](https://github.com/reddit/devvit-template-phaser)
