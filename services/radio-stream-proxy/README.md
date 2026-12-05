# Restricted AzuraCast stream proxy

This helper listens only on `127.0.0.1:4179`. It forwards only `GET` and
`HEAD` requests for the exact `/listen/blacqvibes-radio/radio.mp3` path to the
same local AzuraCast stream path. It denies query strings and every other path,
rejects request bodies, passes a single byte range through, rejects redirects,
and returns an error instead of any non-audio response. It does not proxy or
serve the AzuraCast dashboard, API, or other ports.

Start it from the project directory in an ordinary PowerShell window:

```powershell
node .\services\radio-stream-proxy\server.mjs
```

After verifying that it is running and its local tests pass, an Administrator
PowerShell can publish the restricted proxy over HTTPS:

```powershell
& 'C:\Program Files\Tailscale\tailscale.exe' funnel --https=443 http://127.0.0.1:4179
```

Funnel maps `/` to this loopback proxy. The proxy's exact path allowlist means
all other public paths return 404; do not point Funnel at AzuraCast port 80 or
443. The expected stream URL is
`https://desktop-usmf9ua.tail422339.ts.net/listen/blacqvibes-radio/radio.mp3`,
but it is not considered verified until tested through the public Funnel after
the command is run.

To remove this Funnel mapping, use Administrator PowerShell:

```powershell
& 'C:\Program Files\Tailscale\tailscale.exe' funnel --https=443 off
```
