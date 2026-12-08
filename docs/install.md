# Install

The dashboard is one program, a Go BFF that serves the UI, and it manages one OpenShell gateway. Run it where that gateway is. There are two ways, and both are supported.

| | [On your machine](install-local.md) | [On Kubernetes or OpenShift](install-kubernetes.md) |
|---|---|---|
| For | You, next to the gateway the OpenShell installer starts on your workstation | Everyone who uses a gateway installed on a cluster from its Helm chart |
| Runs as | The container image, or a program built from a release | The Helm chart: the dashboard and oauth2-proxy in one pod |
| Sign-in | None: the dashboard uses the `openshell` CLI's client certificate and listens on `127.0.0.1` only | Through an OIDC provider, such as Keycloak; the gateway enforces each user's roles and workspaces |
| You need | OpenShell installed locally | A cluster with a Gateway API controller, or OpenShift, and an OIDC provider the gateway trusts |

Either way, the dashboard release has to be of the gateway's release line: a dashboard `0.1.N` for a gateway `0.1.x` ([Compatibility](../README.md#compatibility)). It is the same program with the same settings in both; [Configuration](configuration.md) lists them.

To work on the dashboard itself, with a gateway it starts for you, see [Development](development.md).
