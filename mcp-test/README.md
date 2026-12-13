# SeverityScope MCP external test

Client: `mcp_test.py` (Python stdlib + requests 2.31.0, no install).
Endpoint: https://mcp.atlassian.com/forge/39a73728-5d5b-4ad0-8822-0618d0e425aa

Verified 13 Dec 2026 from VM:
- POST initialize without token: HTTP 401 in 5.2s, WWW-Authenticate
  points to PRM document. Endpoint reachable.
- GET discovery documents hang through VM proxy (30-45s timeouts,
  repeated). PRM + authorization server metadata read via web fetch:
  issuer https://auth.atlassian.com/VCeDsk8ZHncYF1g234fKtc4lNipbBhu3,
  authorize https://auth.atlassian.com/authorize,
  token https://auth.atlassian.com/oauth/token,
  DCR https://auth.atlassian.com/VCeDsk8ZHncYF1g234fKtc4lNipbBhu3/dcr/register,
  PKCE S256 supported.
- Dynamic client registration POST: HTTP 201. Client registered with
  redirect http://localhost:8765/callback, auth method none, PKCE.

Run:
1. `MCP_TEST_CLIENT_ID=<registered id> python3 mcp_test.py start`
   prints consent URL, saves PKCE state mode 600.
2. User opens consent URL, picks site one-atlas-njtr, approves.
   Browser redirects to localhost (load failure is fine).
3. `python3 mcp_test.py finish '<full redirect URL or code>'`
   exchanges code, runs initialize, tools/list, triage PLAT-25662,
   triage without issueKey (must refuse), list urgent. Deletes state.

Fix 13 Dec 2026 (consent invalid_request):
- First consent URL failed: id.atlassian.com/error invalid_request,
  "Incorrect request parameters". Cause: scope was only
  "read:jira-work offline_access". Atlassian MCP OAuth requires base
  scopes read:me, read:account, offline_access in the initial request
  (Atlassian Support KB "MCP v2 OAuth: Required Base Scopes for Custom
  Clients", updated 26 Nov 2026). Also added prompt=consent, and DCR
  now registers scope + refresh_token grant. No audience parameter
  (that is for classic 3LO apps, not MCP DCR clients).
- New DCR client registered 13 Dec 2026 with the fixed metadata.
- Preflight: PAR endpoint POST with the exact new authorize params
  returned 201. GET authorize itself hangs through the VM proxy, so
  the browser consent screen is the final proof.
