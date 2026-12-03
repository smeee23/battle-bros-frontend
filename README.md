# BattleBros territory frontend

The Three.js world consumes territory publications; territory.html provides wallet actions. Only territory schemaVersion 4 / projectionVersion 5 is supported.

Run npm test and npm run build. Build only writes dist; it does not publish. Configure BATTLEBROS_DEPLOYMENT_MANIFEST and BATTLEBROS_MANIFEST_URL for an actual deployment. deployment/territory.example.json is illustrative, not a deployed network.

From contracts, npm run interfaces:sync regenerates canonical ABIs, backend copies, frontend selectors, and public schemas. npm run interfaces:check checks all consumers.

## Endless territory defenders

Only active NFTs confirmed as territory occupants spawn as world residents.
Defenders move within their assigned territories; there are no wild BROs or
ordinary roaming NPC spawns. Challenges use the defender’s actual contract location.

## Wallet connectivity (first pass)

Run `npm ci`, then `npm run dev`. Open the wallet control at the top of the
game's Stats panel, or in the territory dashboard header. The game and dashboard
share one VanillaJS Wagmi Core/Viem service. No application RPC URL, provider key,
login signature, or running blockchain is needed to connect an installed browser
wallet. Browser wallets still use their own configured RPC connection.

The target defaults to chain 31337 on localhost and Ethereum mainnet on hosted
origins. To test connection to your wallet's mainnet network without a local
node, run `BATTLEBROS_WALLET_CHAIN_ID=1 npm run dev`. Sepolia (11155111) and Hoodi
(560048) are also accepted. Local switching needs a running local node if the
wallet checks network availability. No public testnet contracts are deployed by
these commands.

Supported now: EIP-6963 wallet discovery, legacy injected wallets, explicit
connect/disconnect, silent reconnect, account/network changes, network switching,
and recoverable errors. Disconnect is an application/connector disconnect;
extension site permissions may remain. Reconnection metadata is stored under
`battlebros.wallet`; no signatures or keys are stored. If browser storage is
unavailable, the current page uses memory and reconnect across pages is limited.
Connecting does not grant territory-edit authority or change local world data.
WalletConnect/mobile connectors and contract-wallet signatures are deferred.

`npm run wallet:build` creates an approximately 72 KiB ESM bundle at
`build/wallet.js`. Dev startup, tests, and the static build run this automatically.
The Three.js app remains unbundled. The wallet panel does not fetch S3 snapshots,
poll RPCs, or participate in animation frames. Opening it releases pointer lock
and clears held movement keys; click the scene to resume pointer lock.

Optional public settings belong in the deployment public-data config:

```json
{
  "wallet": {
    "chainId": "11155111"
  }
}
```

`BATTLEBROS_WALLET_CHAIN_ID` and `BATTLEBROS_WALLET_RPC_URL` override the wallet
target and optional browser RPC. A browser RPC key is public; use a separate
restricted key from backend credentials. No default hosted RPC is contacted.
Later transaction services can use the configured transport; this pass retains
the existing dashboard's simulation/receipt flow through the selected wallet.
Persistent transaction tracking and typed signing are a subsequent phase.

Existing dashboard writes require an explicit `wallet.deployment` object with
`chainId`, `deploymentId` (Combat address), and `contracts` containing every
address from the trusted deployment. The chain must match `wallet.chainId`.
Publications, including `?manifestUrl=...`, cannot authorize addresses. Without
trusted configuration the dashboard remains readable and writes are rejected.
The local dev server supplies trusted identity from its own successful local E2E
artifacts; that test's chain is stopped afterwards, so transactions additionally
require running the matching chain. Do not treat arbitrary remote snapshots as
trusted deployment configuration.

The driver is the connector boundary: WalletConnect can be added there later
without changing game controls, ownership projections, or renderer code. The
shared `wallet.session()` supplies the selected provider and an account/network
guard for subsequent transaction/signing services. Ordinary reads continue via
the existing indexer/PostgreSQL/S3 publications.

Validation: `npm run wallet:test` uses real Wagmi connectors with simulated
EIP-1193/EIP-6963 providers, including reconnect, disconnect, rejection, account
removal, network switching and changed-session protection. Before live testnet
release, manually exercise two installed extensions, locked/rejected prompts,
navigation between the game/dashboard, and all three worlds while monitoring
frame times. Actual extension dialogs and real-chain transactions are not
covered by these automated tests.

## Local territory E2E and frontend data

From this frontend directory, run:

```sh
POSTGRES_BIN=/path/to/postgresql/bin npm run local:e2e
npm run dev
```

The first command compiles the current contracts, checks ABI/schema alignment,
starts an isolated Hardhat chain and PostgreSQL instance, and runs the backend's
real indexer, keeper and publisher scenarios. It then serves the resulting
publication over HTTP and verifies the frontend's actual hydration and token
history rendering. This is an integration test; it does not drive a browser or
injected wallet.

Successful runs save public artifacts in `.local-territory/runs/` and atomically
update `.local-territory/current.json`. The development server reads that pointer
on each runtime-config request, so refreshing the page picks up the newest run
without editing an address, token ID or manifest URL. Failed runs leave the last
successful publication selected. The PostgreSQL binary path is remembered after
a successful run; subsequent runs on the same machine use `npm run local:e2e`.
Alternatively, set `E2E_DATABASE_URL` to an isolated localhost PostgreSQL server;
its credentials are never saved in the frontend artifacts.

Hardhat/PostgreSQL stop after the test. Published snapshots remain browsable,
but wallet transactions require a running chain. Do not use these snapshots for
transactions on another chain or a new deployment. Old round data is not imported.

Production builds do not select local test data. Set `BATTLEBROS_MANIFEST_URL` to
the real publication URL, or set `BATTLEBROS_DEPLOYMENT_MANIFEST` to the deployment
JSON and configure the publication origin/bucket. URLs are derived from that
manifest's actual chain ID and TerritoryCombat address. Without either setting,
the UI reports that no deployment is configured instead of contacting the example
addresses. A `?manifestUrl=...` URL override takes precedence in both frontend views.

## Unhatched Home

Use **Test unhatched mode** in the Stats menu to preview the cube and hatch setup
without S3 data or a wallet. **Exit unhatched preview** restores the latest
published state (or the normal local world if no publication is configured).
Preview drafts are separate from real BattleBro drafts; the toggle resets on
reload and never changes published hatch status.

The selected active BattleBro's confirmed S3 `hatchedAt` field drives Home's
unhatched mode. An unhatched Bro replaces its roaming character with a large
violet incubation cube with a pulsing red seam at the grid center. Its footprint is
protected while the rest of Home remains editable. The cube is a scene object,
not a serialized terrain/building edit; world reloads reposition the same model.

**Needs → Review Needs** in Stats opens Get Home Ready and walks an unhatched BRO’s owner through gathering Core on
a sky island, shaping Home terrain, planting an ornamental plant, closing a
Plasma Fence, building a Tower or Habitat, and planting food. The enclosure must
cover 36–500 squares, leave the incubation area outside, and contain both the housing
and the garden. Core and terrain milestones are tracked on this device per BRO.
The checklist checks the current Home for the plant, fence, housing, and crop.

Use **Save draft** at any point to keep your checklist progress, Home edits,
and hatch choices on this device. Complete **Home world → Save world** with
your wallet before hatching. Further Home edits require another signed save.
Enter a name, choose a character family and training weights, then use
**Refresh hatch status** to check the confirmed yield. **Hatch** unlocks at
0.0019 stETH of available yield. The transaction uses the existing contract and
starts with balanced defense weights.

Walking, Endless travel, Core mining, and Home construction are available before hatching.
The Home transporter and **Walk (first-person other)** both enter Endless.
BRO deployment, flight, arena entry, and training-building
entry require a confirmed hatch. Failed publication reads preserve the last
confirmed mode. Confirmed hatching hides the setup section/cube and restores the
existing character. No new animation loop or per-frame blockchain/S3 reads are
introduced. `node tools/unhatched-home.test.js` covers the controller, production
entry guards, scene lifecycle, collision/spawn behavior, and local draft rules.

## Seeded local game and transaction development

Run from this frontend directory:

```sh
LOCAL_PLAYER_ADDRESS=0xYourPublicWalletAddress npm run local:dev
```

Use your public browser-wallet address (no private key). After a successful start,
the runner remembers it in ignored `.local-territory/player.json`; later starts
only need `npm run local:dev`. You can also connect your wallet on the local
transaction harness, click **Use connected wallet on next start**, and restart
once. Without a saved address, the player defaults to Hardhat account 1; the
terminal and harness show the exact owner. Account 0 and account 2 are reserved
for administration and the opponent.

The default `established-v1` scenario is a running game, seeded through real
contract transactions before the indexer publishes its initial snapshot:

| BRO | Owner | Starting state |
| --- | --- | --- |
| 1 | Your wallet | Level 1, open appearance Need |
| 2 | Your wallet | Level 3, at Home with an open Air Command Need |
| 3 | Your wallet | Level 2, 16 battle wins, defending territory 2 |
| 4 | Your wallet | Level 2, 16 battle wins, cared for, trained and ready to claim |
| 5, 6 | Your wallet | Minted, unhatched, yield available for hatching |
| 7 | Opponent | Hatched, battle history, defending territory 1 |
| 8 | Opponent | Hatched, previous care completed, free |

Territories **3 and 4 are open** and can be claimed by BRO #4. The player starts
with 100 test ETH. The fixture advances training time, adds mock staking yield,
and fulfills mock VRF requests. XP comes from a simulated territory tenure and
32 resolved battles under the normal progression rules. Defenders remain exempt
from daily Needs. All pending battles are resolved at startup.

Open **http://127.0.0.1:3012/index.html?battleBroId=1**, connect the remembered
wallet, and switch to local chain 31337. Expand **Needs & worlds** at the top
right to see the selected BRO’s Need. Use **Review Needs** for the current task.
Select BRO #2 to test Air Command and its level 3 Home requirements. Use the BRO selector for the defender or unhatched BROs.
The territory dashboard supports claiming the open land with BRO #4. The harness
at `/local-transactions.html` lists the scenario roster with direct Home links.

`npm run local:dev` starts its own frontend. Use its displayed URL; a separate
`npm run dev` on port 3000 reads the saved static fixture and is a different mode.
Restarting `local:dev` creates a fresh established game with stable BRO IDs and
your remembered owner; it does not resume the previous run's transactions.
For blank-chain mint tests use `LOCAL_SCENARIO=empty npm run local:dev`.
`npm run local:scenario:test` verifies the scenario, real Needs completion and
an open-territory claim through the frontend services and confirmed publication.

The runner also checks the previous local E2E PostgreSQL path, project-local
binaries under `.local-territory/postgres/root/usr/lib/postgresql/*/bin`,
and `pg_config`. A stale path under `/tmp` falls back to these locations.
Alternatively set `LOCAL_DATABASE_URL` to a local PostgreSQL server. Migrations
run in a newly created, isolated schema; existing schemas are not reset.
Contracts, frontend and backend dependencies must already be installed.
No Infura key, mainnet fork, real ETH, production AWS credentials, or public-chain
contract deployment is used.

The defaults are frontend **http://127.0.0.1:3012/** and
Hardhat RPC **http://127.0.0.1:8545**, chain ID **31337**. Override them with
`LOCAL_FRONTEND_PORT` and `LOCAL_RPC_PORT` if necessary. An occupied RPC port is
rejected; the runner never deploys into a node it did not start. The wallet must
use the displayed RPC, not another local chain with the same ID. Anchor-block
checks enforce this before requesting a write.

The runner compiles and checks canonical ABIs, deploys the real territory
contracts with stETH/VRF mocks, creates a private PostgreSQL cluster or schema,
and runs the existing indexer and publisher. The publisher's AWS SDK writes to
an isolated local S3 HTTP sink. Those immutable snapshots and the mutable
manifest are served through the frontend's ordinary public-data reader.
Indexer and publisher remain separate processes with separate credential sets;
no keeper or gameplay signing worker is needed to construct this fixture.
After startup there is no automatic battle/Needs keeper; newly requested mock
randomness is not automatically fulfilled by this scenario script.

Regular one-second block production advances confirmations even without more
transactions. Local transaction confirmations and indexer depth are configured
as 2 for quick iteration; the shared transaction service defaults to 12 when no
explicit policy is configured. Confirmed transactions can still be awaiting the
indexer/publication, and those states are shown separately.

Use the harness as follows:

1. Connect an injected EOA wallet and switch/add the displayed local network.
2. Click **Fund connected wallet** to give that address 100 test ETH on this
   local chain. No Hardhat private-key import is necessary.
3. Click **Mint with 1 test ETH**. The service simulates before opening approval.
4. Watch Pending → Included → Confirmed → Reflected in published game state.
5. Follow **Enter Home with BattleBro #…**. The actual published `hatchedAt: "0"`
   record activates the incubation cube, rather than the preview button.
6. Use **Hold mining**, **Speed up**, **Cancel**, and **Resume mining** to test
   pending/replacement flows. Pause/resume the publisher or indexer to test lag.
7. Reload, navigate to Home, or disconnect the wallet while tracking. Submitted
   transactions continue to be checked against the application's local RPC.

The harness and control route are available only from a server launched by this
runner. They are omitted from the production static build; cross-origin control
requests are rejected. The Home Stats menu exposes a harness link only for this
local runtime. A normal `npm run dev` does not start the persistent chain.

Press Ctrl+C to stop the stack. Node/database processes are long-lived during a
run; restarting the command creates a fresh chain, fresh schema and fresh run
identity. Pending records from old local runs are isolated. Private database
files, deployment metadata and logs remain under backend `.local-dev/`, outside
the served frontend root. Public snapshots remain in frontend `.local-territory/`.
Local database files/logs are intentionally retained for inspection after stop.

### Shared transaction API

`wallet/transactions.mjs` exports `createTransactionService`. The wallet bundle
exposes `transactionsReady`, which resolves to a service only when a trusted
RPC/deployment is explicitly configured. Transaction code loads separately from
wallet connectivity. Consumers call, for example:

```js
const service = await transactionsReady;
const transaction = await service.submit({
  contract: 'bros', functionName: 'mintWithETH', value: 10n ** 18n,
  label: 'Mint BattleBro'
});
```

The return value means submitted, not confirmed. Subscribe to `service.list()`
updates, or use `subscribe`, for lifecycle state. Use `awaitPublication: false`
for preparation transactions whose confirmation alone advances a multi-step
flow, such as token approval. Full ABIs come directly from canonical exports.
The territory dashboard's older transaction handlers are retained; migrating its
individual gameplay actions is separate from this development mint harness.

The service validates the trusted target, RPC chain, wallet session and optional
deployment anchor, then uses Viem simulation/encoding. It stores bounded public
metadata (sender, nonce, destination, value, calldata digest and transaction
hashes), not private keys, signatures or signing payloads. Browser storage is
best-effort; failures show a warning without treating a submitted write as failed.
No uncertain submission is automatically resent.

Tracking uses receipts and bounded block scans by sender/nonce, including when a
replacement was mined before a page reload. Repriced transactions continue the
original action; cancellation and different-payload replacements do not report
that action as successful. Confirmed transactions awaiting publication are
rechecked for reorgs. Completion uses the configured confirmation policy, not a
claim of Ethereum finality. Published results must pass deployment, content-hash,
snapshot and canonical-block checks. Mint receipts identify token IDs; published
token presence completes mint reconciliation. Other actions use indexed history
by transaction hash and can gain action-specific reconciliation as their UIs ship.

`npm run transactions:test` covers simulation errors, rejection, persistence,
replacements, cancellation, reorgs, uncertain submission, storage failure and
wrong local-chain protection. With PostgreSQL available,
`npm run local:transactions:test` starts a fresh isolated stack and verifies the
real service → mint → indexer → publication → actual Home reader/cube path,
plus wallet-independent recovery, speed-up, cancellation, and reset isolation.
The integration test uses local unlocked RPC accounts as a wallet adapter;
actual extension dialogs still need a manual browser check before testnet release.

## Needs and signed world saves

The **user stats** panel lists the connected wallet's BROs and active Needs. Select a BRO to view its profile, review its activity, and confirm care using the existing transaction service. Confirmation is shown separately from S3 synchronization. The initial activity is generic care; the six brief gameplay activities will be implemented individually.

The saved `npm run local:e2e` fixture leaves BRO #1 hatched with an active care Need, ready to inspect in Home (`index.html?battleBroId=1`). Its care regression uses BRO #4 so the default BRO's Need remains available. Rerun the fixture to refresh existing saved data. The fixture stops its chain after publication; wallet completion requires a running chain such as `npm run local:dev`.

Configure `worldApiUrl` in the public-data configuration (or `BATTLEBROS_WORLD_API_URL`) to enable signed cloud saves. Selecting an owned BRO automatically loads its Home world, restoring its local draft or saved revision. The first owned BRO also loads automatically after connection. Territory locations and their defenders are in the endless world; the separate Territory World is retired. A BRO defending a territory is absent from its Home until its confirmed territory assignment clears. Switching preserves the outgoing world’s local draft, and background publication refreshes leave the editor unchanged. **Save world** becomes available after loading and asks you to sign that revision. If loading fails, **Refresh BROs** retries it. Local drafts survive refreshes without a signature. **Load saved world** explicitly discards a draft in favor of the latest accepted save if another device has updated the world. Saved Home worlds stay with their NFTs.

`npm run local:dev` includes the world API. Hosted installations require the backend additive migration and the `dev:world-api` service; see [backend setup](../battle-bros-backend/docs/needs-and-worlds.md). No production deployment or S3 publication is performed by the frontend build.

### Add local test yield for hatching

After minting, use **Add test yield (+1%)** on the local transaction page, or run in a second terminal:

```sh
npm run local:yield
# If the frontend uses another port:
npm run local:yield -- --url http://127.0.0.1:3019
```

Keep `npm run local:dev` running. This calls the same local-only control as the button and submits a real positive rebase to that run's mock stETH. It increases the value of all existing deposits by 1%; it does not lower the hatch threshold or automatically hatch a BRO. A fresh 1 ETH BRO gains approximately 0.01 stETH yield, above the 0.0019 requirement. A later mint needs a later yield update. Resume mining first if it is paused.

Wait for the indexer/publisher, then use **Prepare Home for BRO** in the Territory dashboard. Open **Needs → Review Needs**, complete Get Home Ready, and select **Hatch** from the owning wallet. Advancing time alone does not generate mock yield.

### Selected BRO and cosmetics

The selected BRO's published kind now selects its 3D character family automatically. The character preview tab remains available for temporary type/form testing. Skin and core/accent/eye colors are stored separately for each NFT, with local drafts and owner-signed cloud saves.

Select a BRO in user stats and use the Training Center to edit its skin/colors. Leaving the facility requests an owner signature to save changed appearances; leaving without changes does not request a signature. Unsynced appearance drafts are retried when leaving a later facility visit. Signature rejection or a cloud revision conflict keeps the local draft. Cosmetics follow the NFT when ownership changes. Form/type overrides from the preview are not persisted. Restart the local stack to load the updated API/publisher; each local stack restart creates a fresh chain.


### Endless World territories

The endless world has no ordinary roaming NPCs. Its only ambient BROs are active NFTs confirmed as territory occupants, moving within their own territories. Territories use existing streamed island fragments and the shared character navigation. The confirmed publication’s location list drives a deterministic presentation map in `assets/endless-territories.js`. Admin-created locations automatically receive native islands in outward rings after publication, including while exploring. Existing coordinates remain stable as sequential contract IDs are appended; disabled locations retain their islands. No contract/schema change or manual frontend placement entry is required. Coordinates are visual bindings, not onchain metadata.

The initial locations are within roughly 24–48 units of spawn: #1 lava to the east, #2 ice farther east, #3 sand to the south, #4 plant to the west. Shapes, shores, gaps, mass and drift use the existing island generator. A defending BRO’s owner enters the endless world on that territory, with safe footing/headroom beside its marker. Unassigned BROs retain the central entry. Missing location data prevents a territory arrival instead of silently using the origin. Home return preserves the departure position and view. Only territory relief and the central clear apron are gentler. All four biome material systems remain shared.

Floating Ethereum logos show territory status: cyan is attackable, green is claimable, red is cooldown or pending battle, and gray is unavailable. A nearby label names the state. Geometry is shared, with no extra lights, shaders or particle systems. Defenders activate within 42 units, release beyond 70, build at most one rig per frame, and patrol with the existing terrain checks within three cells of their starting point. Unloaded landmarks are removed; the marker footprint is protected and collidable.

Confirmed, hash-verified publications refresh every three seconds while exploring. Occupancy, cooldown, pending battles, NFT kind/level, Needs and locks control representation and eligibility. Invalid/missing data cannot offer claim/attack actions. Same-owner challenges remain allowed between distinct eligible BROs. Approach an available defender to use the existing setup/wallet flow for its actual location; approach a vacant territory marker to confirm a claim and choose defense weights. Live contract simulation and nonces remain the final eligibility/race checks.

After challenge settlement, the existing interactive battle serves as presentation. The confirmed onchain winner is shown and cannot be contradicted by its health-bar outcome; controls, animations, hit reactions, Berserker and exit behavior remain shared. Territory ownership changes solely through the original contracts, never through local combat damage. Endless-world encounter targets come only from confirmed NFT territory defenders. Same-NFT level/form refreshes wait until the active encounter ends, preventing mid-presentation rig replacement.

Start `npm run local:dev` for the seeded four-location fixture and automatic local mock VRF fulfillment. BRO 3 initially defends location 2; BRO 4 is a ready attacker. Obelisk claims and defender challenges use the same trusted wallet transaction service. Closing a waiting menu does not cancel a submitted transaction. Confirmed publications can lag chain inclusion by the configured confirmation depth and publisher interval.

Validation includes four-biome terrain/landmark tests, real family factories/navigation, confirmed state transitions and streaming cleanup, dynamic challenge IDs, stale-defender rejection, claims, authoritative outcomes, unchanged Arena tests and the local Hardhat → VRF → settlement/publication scenario. Historical performance claims are not inferred from these tests; inspect actual FPS on target devices when expanding the active defender count.


Territory combat presentation now begins when the challenge receipt is accepted, while VRF/confirmed settlement tracking continues. Pending fights regenerate health and reserve a minimum health band, preventing an invented early winner. Settlement selects the authoritative winner, accelerates that side's hit damage and stops loser regeneration. A finishing projectile is sent automatically eight seconds after settlement if the presentation is still running, so player inactivity cannot stall a victory. These visual values are centralized in `assets/character-battle-actions.js` and have no effect on contract stakes, XP or odds.

Transaction details remain hidden until the face-camera pan completes. After 45 seconds pending, Return to exploration is offered; Escape remains available immediately. Closing never cancels a submitted challenge. Accepted battles continue being monitored, and pending tracking records resume after reload using deployment/chain/local-instance-scoped browser storage. Background resolution reports the outcome without reopening combat. Transient RPC failures retry; actual expiry stops the presentation without declaring a winner. Battle Arena defaults remain unchanged.
