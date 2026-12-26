# Private rooms

Two people can play one unranked match using the same app URL. Guest access works. Each person chooses a supported starter or a saved custom deck. The server checks custom decks against the regular one-leader construction rules.

## Play

1. Open the private room control in the lobby, choose your deck and select **Create room**.
2. Give your friend the 12-character invite code privately. Keep the waiting dialog open to enter the game automatically.
3. Your friend opens **Join**, enters the code and chooses a deck. The first guest to join takes the second seat.
4. For a break, open the room in the game toolbar and choose **Return to lobby**. Reopen the room in the same tab and choose **Reconnect**. A refresh preserves the seat if session storage is available. Closing the tab, switching browser or clearing browser storage can lose the seat.
5. Use **End room** and confirm **Close room** to remove the match for both players.

An invitation lasts 20 minutes. The six-hour game clock starts when the second player joins. Leaving the app does not pause that clock. A private room uses its own tab-scoped seat and keeps existing solo checkpoints separate. Solo AI, match reviews, series and limited events are separate modes.

## Host

For development, start the usual Node app. Both players must reach the same Node process. A server restart clears in-memory rooms. The process allows up to 128 rooms simultaneously, with up to 12 live boards cached. Additional boards restore from the server's room records.

For multiple workers or Vercel, use a shared Supabase database.

1. Run [rooms.sql](../supabase/rooms.sql) in the project's SQL editor. It creates the room table and two functions accessible to the service role.
2. Set server-only `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and a stable `SWU_SESSION_SECRET` of at least 32 random characters on every worker. Keep them out of client bundles.
3. Set `SWU_ROOM_STORE=supabase` on persistent Node servers. Vercel selects Supabase automatically. Deploy the same app and engine version on every worker. Serve public traffic over HTTPS.

If shared storage is missing on a serverless host, room operations return 503. Solo features continue to work. Expired records become inaccessible at expiry. Creating a room removes expired database rows. Closing a room deletes its record immediately.

## State and tests

The server returns a view for each authenticated seat. The invitation code admits the second player only once. Subsequent requests need the seat secret, which is separate from the code. Browser storage holds the code and seat secret. The server stores a digest of each secret. Keep request bodies out of access logs.

Polling returns a new board only when the persisted revision changes. The server validates the move against the authenticated seat's current prompt and commits with a revision check. If the response is lost, the client reads the current revision without replaying the move. The server keeps the encrypted game checkpoint private.

Run `node --test tests/rooms.test.cjs` to exercise join, illegal moves, concurrent submissions, seat privacy, restoration on a fresh worker, room closure and the remote storage contract. With Chromium installed, build the app and run `node tests/rooms-ui.cjs` to test two independent browsers, a lost response and reconnects on a mobile viewport.
