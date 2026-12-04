# Local SOCKS5 administrator checks

The Weekly Checks panel's **Local SOCKS5 Check** control exports up to 25 failed HTTPS homepages from the current filtered view. Download the checker and website list to the same folder, enter an SSH destination and unused local port, then copy the command. Requirements: Python 3.9+, curl with SOCKS5 support, OpenSSH, and an SSH server with trusted host key and working key-based authentication. On Windows use WSL with these tools (the copied command uses `python3`). No proxy provider or SSH account is supplied by VA Navigator.

## Network and shutdown boundaries

- The script launches a foreground SSH child with a loopback-only SOCKS5 listener. It refuses occupied ports, disables SSH connection sharing/backgrounding, and terminates only its own child. Existing VPNs and proxy processes are untouched.
- Provider DNS lookups use DNS-over-HTTPS through SOCKS5. Public addresses are checked, then pinned with curl `--connect-to` while retaining the URL hostname for TLS/SNI. Each redirect is inspected; foreign-site destinations are not followed. HTTPS-to-HTTP final pages are not successful outcomes.
- curl configuration files and proxy bypass environment settings cannot enable direct fallback. Proxy preflight is performed through the tunnel, not by making a direct home-IP lookup. This enforces routing; it does not independently certify the proxy provider's privacy, SSH server egress address, or VPN behavior. The home IP remains visible to the SSH server/ISP, not to provider requests sent through this tunnel.
- One website at a time, one-second spacing, bounded response size and timeouts; no browser tabs, CAPTCHA solving, or firewall bypass guarantees.
- After all results are atomically saved to `local-check-report.json`, the script waits **5 seconds**, terminates the SSH child, waits up to three seconds for graceful exit, and kills that child if necessary. On catchable interruption/error, cleanup is immediate, including interruption during the countdown. Force-killing the Python process, power loss or OS failure cannot be covered by Python cleanup handlers.

## Review and evidence

Keep the same dialog open while the script runs. Import the JSON report and explicitly select reported successful sites before confirming manual validation. The report must match the prepared job ID, exact provider/check IDs and URLs, contain each target once, and contain no unexpected targets. No administrator token, password or proxy credential is exported or placed in a command.

Local reports are client-supplied observations, **not trusted care or certificate evidence**. Confirmation uses the existing authenticated admin/MFA-checked `set_manual_validation` RPC and append-only history. It never updates provider care status, availability, verification dates, stored homepage certificates, or certificate restrictions; a locally reported load cannot reopen a certificate-withheld listing. Remaining failed checks are shown in the report but not written over independent checks. The weekly table refreshes after confirmation, not during the local run. Partial saves are identified and can be retried without re-saving completed selections.

Tests: `python3 tests/test_local_socks5.py` and `bunx vitest run src/lib/local-check.test.ts src/test/app-routing.test.tsx --maxWorkers=2`. Actual SSH-server/proxy integration requires an administrator-provided SSH destination; do not use real provider rows for live mutation tests.