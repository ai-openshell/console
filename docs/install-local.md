# Run it on your machine

This guide runs the dashboard on your own workstation, next to the OpenShell gateway the OpenShell installer starts there. There is no Kubernetes, no Helm, no identity provider and no auth proxy: one process, the dashboard, which connects to the gateway with the same client certificate the `openshell` CLI uses. It is a supported way to run the dashboard, not a development setup. To install it on a cluster for a team, see [Install on Kubernetes or OpenShift](install-kubernetes.md); [Install](install.md) compares the two.

## Before you start

- **OpenShell on this machine, `0.1` release line.** Install it as [OpenShell's installation page](https://github.com/NVIDIA/OpenShell/blob/main/docs/about/installation.mdx) describes. The installer starts a local gateway and registers it with the CLI as `openshell`. `openshell status` has to show it connected. OpenShell 0.1.13 publishes no Docker, Podman or VM compute driver, and its gateway does not start one it cannot find, so for a gateway on this machine use 0.1.12 until upstream ships the drivers again ([ai-openshell/openshell#6705](https://github.com/ai-openshell/openshell/issues/6705)).
- **Where the gateway listens.** Homebrew on macOS runs it at `https://localhost:17670`; the Debian and RPM packages on Linux at `https://127.0.0.1:17670`. Its certificate is valid for `localhost`, `127.0.0.1` and `::1` only, so the dashboard has to reach it over this machine's loopback.
- **The CLI's certificates.** The CLI keeps them in `~/.config/openshell/gateways/openshell/mtls/`: `ca.crt`, `tls.crt` and `tls.key`. The dashboard uses the same three files.
- **A dashboard release of the same line as the gateway**: a dashboard `0.1.N` for a gateway `0.1.x` ([Compatibility](../README.md#compatibility), [releases](https://github.com/ai-openshell/console/releases)). `openshell status` prints the gateway's version.

## What you get

- The dashboard signs nobody in (`AUTH_DISABLED=true`). The browser shows **Continue as developer**, and the UI shows every page a platform admin sees.
- The gateway decides what you can do, as for the CLI: the dashboard presents the CLI's client certificate and forwards no token, so it can do what `openshell` on this machine can do, and no more.
- Anyone who reaches the dashboard's port acts with that certificate. Keep it on `127.0.0.1` (`LISTEN_ADDRESS`), as every command below does, and do not publish the port to your network. To share the dashboard with other people, put it behind sign-in: on a cluster, or on this machine ([Sign-in on your machine](#sign-in-on-your-machine)).
- The BFF logs a warning at start that authentication is off. On your own machine, with the dashboard on loopback, that is expected.

## On Linux, with the container image

The image is `quay.io/ai-openshell/console`: `:0.1` is the newest release of the `0.1` line, `:0.1.N` an exact one. The container uses the host's network, so that `127.0.0.1` in the container is this machine's loopback, where the gateway listens.

```sh
MTLS="$HOME/.config/openshell/gateways/openshell/mtls"
docker run --rm --network host \
  --user "$(id -u):$(id -g)" \
  -v "$MTLS:/mtls:ro" \
  -e LISTEN_ADDRESS=127.0.0.1 \
  -e PORT=8080 \
  -e AUTH_DISABLED=true \
  -e OPENSHELL_GATEWAY_URL=https://127.0.0.1:17670 \
  -e GATEWAY_CA_CERT=/mtls/ca.crt \
  -e GATEWAY_CLIENT_CERT=/mtls/tls.crt \
  -e GATEWAY_CLIENT_KEY=/mtls/tls.key \
  quay.io/ai-openshell/console:0.1
```

Open `http://localhost:8080` and choose **Continue as developer**.

- `--user` runs the dashboard as you, so that it can read `tls.key`, which only you can read.
- With Podman, run the same command with `podman` and replace `--user "$(id -u):$(id -g)"` with `--userns=keep-id`.
- On a host that enforces SELinux (Fedora, RHEL), mount the directory with `:ro,z`.
- Port 8080 taken? Set `PORT` to a free one; with the host's network there is no `-p` to change.

## On macOS, or anywhere, from a release's source

On macOS a container runs in a virtual machine, where `localhost` is not your Mac, and the gateway's certificate is not valid for any other name. Run the dashboard as a program on the Mac instead, built from a release tag. This works on Linux too. You need Go 1.26.7 or newer and Node 22.

```sh
git clone https://github.com/ai-openshell/console.git
cd console
git checkout v0.1.N                       # the release that matches your gateway
(cd frontend && npm ci && npm run build)  # the UI, into frontend/dist
(cd backend && go build -o ../bin/console ./cmd/server)
```

Start it:

```sh
MTLS="$HOME/.config/openshell/gateways/openshell/mtls"
LISTEN_ADDRESS=127.0.0.1 \
PORT=8080 \
AUTH_DISABLED=true \
STATIC_DIR=frontend/dist \
OPENSHELL_GATEWAY_URL=https://localhost:17670 \
GATEWAY_CA_CERT="$MTLS/ca.crt" \
GATEWAY_CLIENT_CERT="$MTLS/tls.crt" \
GATEWAY_CLIENT_KEY="$MTLS/tls.key" \
  bin/console
```

Open `http://localhost:8080` and choose **Continue as developer**. On Linux, use `https://127.0.0.1:17670` as the gateway's address.

To run a newer release of the same line, check out its tag and build again.

## Sign-in on your machine

For one person, sign-in adds nothing: the gateway already decides by the CLI's certificate. If other people will reach a dashboard on your machine, or you want to try the sign-in flow before a cluster install, it can run with sign-in too: Keycloak in a container, oauth2-proxy in front of the dashboard, and the gateway set up to trust Keycloak's tokens. Setting up the gateway this way changes what it accepts: once it has an OIDC issuer, it no longer takes the client certificate as a user by default, so the `openshell` CLI has to sign in through Keycloak as well. `make dev-full` sets this up from a checkout, with its own gateway ([Development](development.md#run-it-locally)); [`deploy/dev/compose.yaml`](../deploy/dev/compose.yaml) and `scripts/dev-env.sh` are the worked example, and [Authentication](authentication.md#what-the-token-must-contain) says what the token must carry.

## Another gateway than `openshell`

For a gateway registered under another name, use `~/.config/openshell/gateways/<name>/mtls/` and that gateway's address (`openshell gateway list`). A gateway without mutual TLS needs no certificates: leave out the three `GATEWAY_*` variables, and give its address with `http://` if it serves plaintext. Every variable the dashboard reads is in [Configuration](configuration.md#bff-flags-and-environment-variables).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Every page says the gateway is unreachable | The gateway is not running (`openshell status`; on macOS `brew services list`, on Linux `systemctl --user status openshell-gateway`), or `OPENSHELL_GATEWAY_URL` has the wrong address or port |
| The BFF logs a certificate error | The gateway's certificate is for loopback only: reach it as `localhost` or `127.0.0.1`, with the host's network on Linux and without a container on macOS. The CA has to be the gateway's own `ca.crt` |
| The container cannot read `/mtls/tls.key` | Run it as you (`--user "$(id -u):$(id -g)"`, or `--userns=keep-id` with Podman), and on SELinux mount with `:ro,z` |
| The gateway refuses a call | The dashboard has the CLI's permissions: the same command with `openshell` is refused too |
| A notice says the gateway is on another release line | Run the dashboard release that matches the gateway: see [the compatibility notice](compatibility.md#the-compatibility-notice) |
