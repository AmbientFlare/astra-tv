# @astra/tailnet

Astra's in-app Tailscale connection. The TV joins the viewer's tailnet inside
the app (not as a system VPN) and carries requests for a tailnet server through
a loopback port.

## What the prebuilt module exports

`dist/kepler/armv7-release/lib/libAstraTailnet.so` is the TurboModule
`AstraTailnet`. `src/index.ts` wraps each method:

| Method | What it does |
|---|---|
| `start(stateDir, authKey, server, hostname, listenPort)` | Join the tailnet and serve `127.0.0.1:listenPort` |
| `status()` | JSON status: state, sign-in link, tailnet address, traffic counters |
| `setTarget(server)` | Send new loopback connections to `ip:port` or `name:port` |
| `hasRoute(host)` | Whether a tailnet device has a subnet route to an address, or has that name |
| `startServerSearch(port, timeoutMs)` | Start asking every tailnet device for a Jellyfin server on `port`, in the background; returns at once |
| `serverSearchResult()` | The search's JSON list of `{address, id, name}`, or `''` while it is still running |
| `signOut(stateDir)` | Stop and forget this TV's tailnet identity |
| `stop()` | Leave the tailnet, keeping the identity |

The C interface behind it is `include/astra_tailnet.h`.

## How it is built

The native code comes from a Rust crate that is kept privately and is not
in this repository. It is built on
[tailscale-rs](https://github.com/tailscale/tailscale-rs) (BSD-3-Clause) with
a small local patch. Among other changes, the patch adds a query that lists
every peer on the tailnet, which the server search uses. Licences for everything
linked into the module are in `THIRD_PARTY_LICENSES.md`.

Maintainers rebuild with the private build script. It cross-builds the Rust
library for armv7, runs `vega build` in this package, refuses binaries that
contain local paths, regenerates `THIRD_PARTY_LICENSES.md`, and records the
build so a stale module can be detected. Commit the rebuilt `.so` under
`dist/`. The intermediate `rust-lib/` stays untracked.
