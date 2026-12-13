#!/usr/bin/env python3
"""Minimal MCP external test client for SeverityScope (Forge rovo:mcp).

Stdlib + requests only. OAuth 2.1 discovery + dynamic client
registration + PKCE, manual code paste, then Streamable HTTP MCP:
initialize, tools/list, tools/call x3. Token kept in memory / temp
state file (mode 600, deleted after run), never printed.
"""
import base64, hashlib, json, os, secrets, sys, time
from urllib.parse import urlencode, urlparse, parse_qs
import requests

ENDPOINT = "https://mcp.atlassian.com/forge/39a73728-5d5b-4ad0-8822-0618d0e425aa"
PRM_URL = "https://mcp.atlassian.com/.well-known/oauth-protected-resource/forge/39a73728-5d5b-4ad0-8822-0618d0e425aa"
REDIRECT = "http://localhost:8765/callback"
STATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".oauth-state.json")
S = requests.Session()

def get_json(url):
    last = None
    for i in range(4):
        try:
            r = S.get(url, timeout=60, headers={"Accept": "application/json"})
            print(f"GET {url} -> {r.status_code} ({len(r.content)} bytes)")
            if r.status_code == 200:
                return r.json()
            last = f"HTTP {r.status_code}: {r.text[:300]}"
        except Exception as e:
            last = repr(e)
        print(" retry:", last); time.sleep(3)
    raise SystemExit(f"discovery failed: {last}")

def discover():
    prm = get_json(PRM_URL)
    print("PRM:", json.dumps(prm)[:800])
    auth_servers = prm.get("authorization_servers") or []
    if not auth_servers:
        raise SystemExit("no authorization_servers in PRM")
    issuer = auth_servers[0].rstrip("/")
    meta = None
    for path in ("/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"):
        try:
            meta = get_json(issuer + path); break
        except SystemExit:
            continue
    if not meta:
        # issuer may already include path; try path-inserted form
        u = urlparse(issuer)
        meta = get_json(f"{u.scheme}://{u.netloc}/.well-known/oauth-authorization-server{u.path}")
    print("AS metadata keys:", sorted(meta.keys()))
    return prm, meta

def start():
    if os.environ.get("MCP_TEST_CLIENT_ID"):
        # Discovery verified 13 Dec 2026 via PRM + AS metadata documents;
        # GET discovery hangs through VM proxy, POST works. Values below
        # are the discovered endpoints, re-verify if consent fails.
        meta = {"authorization_endpoint": "https://auth.atlassian.com/authorize",
                "token_endpoint": "https://auth.atlassian.com/oauth/token"}
        # Base scopes read:me + read:account + offline_access are required
        # for Atlassian MCP OAuth; omitting them triggers invalid_request
        # "Incorrect request parameters" (Atlassian Support KB, 26 Nov 2026:
        # MCP v2 OAuth Required Base Scopes for Custom Clients).
        scopes = ["read:me", "read:account", "offline_access", "read:jira-work"]
        client_id = os.environ["MCP_TEST_CLIENT_ID"]
        print("using pre-registered DCR client + discovered endpoints")
    else:
        prm, meta = discover()
        scopes = ["read:me", "read:account", "offline_access", "read:jira-work"]
        client_id = None
        reg = meta.get("registration_endpoint")
        if reg:
            body = {"client_name": "SeverityScope MCP Test", "redirect_uris": [REDIRECT],
                    "grant_types": ["authorization_code", "refresh_token"],
                    "response_types": ["code"],
                    "token_endpoint_auth_method": "none",
                    "scope": " ".join(scopes)}
            r = S.post(reg, json=body, timeout=90)
            print(f"DCR POST {reg} -> {r.status_code}")
            if r.status_code in (200, 201):
                client_id = r.json().get("client_id")
        if not client_id:
            raise SystemExit("dynamic client registration not available; see report")
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(24)
    # prompt=consent is required by Atlassian's authorize flow; no
    # audience parameter for MCP DCR clients (audience is for classic
    # 3LO apps). resource binds the token to this MCP endpoint.
    params = {"response_type": "code", "client_id": client_id, "redirect_uri": REDIRECT,
              "code_challenge": challenge, "code_challenge_method": "S256", "state": state,
              "prompt": "consent", "resource": ENDPOINT}
    if scopes:
        params["scope"] = " ".join(scopes)
    url = meta["authorization_endpoint"] + "?" + urlencode(params)
    saved = {"client_id": client_id, "verifier": verifier, "state": state,
             "token_endpoint": meta["token_endpoint"], "scopes": scopes}
    fd = os.open(STATE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(saved, f)
    print("\nCONSENT_URL:\n" + url)
    print("\nAfter approving, browser redirects to localhost (page may fail to load, that is fine).")
    print("Copy the full redirect URL or just the code value, then run:")
    print(f"  python3 {os.path.abspath(__file__)} finish '<code-or-redirect-url>'")

def rpc(token, method, params, rid, session_id=None):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json",
               "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-03-26"}
    if session_id:
        headers["Mcp-Session-Id"] = session_id
    r = S.post(ENDPOINT, json={"jsonrpc": "2.0", "id": rid, "method": method, "params": params},
               headers=headers, timeout=90)
    sid = r.headers.get("Mcp-Session-Id") or session_id
    print(f"\n== {method} -> HTTP {r.status_code} session={'yes' if sid else 'no'}")
    text = r.text
    # Streamable HTTP may answer as SSE
    payloads = []
    for line in text.splitlines():
        if line.startswith("data:"):
            payloads.append(line[5:].strip())
    body = payloads[-1] if payloads else text
    try:
        data = json.loads(body)
        print(json.dumps(data, indent=2)[:4000])
        return data, sid
    except Exception:
        print(body[:2000]); return {}, sid

def finish(arg):
    saved = json.load(open(STATE))
    code = arg.strip()
    if code.startswith("http"):
        q = parse_qs(urlparse(code).query)
        if q.get("state", [None])[0] != saved["state"]:
            raise SystemExit("state mismatch, abort")
        code = q["code"][0]
    r = S.post(saved["token_endpoint"], data={
        "grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT,
        "client_id": saved["client_id"], "code_verifier": saved["verifier"],
        "resource": ENDPOINT}, timeout=60)
    print(f"token POST -> {r.status_code}")
    if r.status_code != 200:
        print(r.text[:500]); raise SystemExit("token exchange failed")
    token = r.json()["access_token"]
    print("access token received (not printed), scope:", r.json().get("scope"))
    init, sid = rpc(token, "initialize", {"protocolVersion": "2025-03-26", "capabilities": {},
                    "clientInfo": {"name": "triagepilot-mcp-test", "version": "1.0.0"}}, 1)
    # notifications/initialized
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json",
               "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-03-26"}
    if sid: headers["Mcp-Session-Id"] = sid
    S.post(ENDPOINT, json={"jsonrpc": "2.0", "method": "notifications/initialized"},
           headers=headers, timeout=60)
    tools, sid = rpc(token, "tools/list", {}, 2, sid)
    names = [t.get("name") for t in tools.get("result", {}).get("tools", [])]
    print("TOOL NAMES:", names)
    triage = next((n for n in names if "triage" in n), "triage-issue-action")
    urgent = next((n for n in names if "urgent" in n), "list-urgent-issues-action")
    rpc(token, "tools/call", {"name": triage, "arguments": {"issueKey": "PLAT-25662"}}, 3, sid)
    rpc(token, "tools/call", {"name": triage, "arguments": {}}, 4, sid)
    rpc(token, "tools/call", {"name": urgent, "arguments": {"maxResults": 5}}, 5, sid)
    os.remove(STATE)
    print("\nstate file deleted, token discarded")

if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "start":
        start()
    elif len(sys.argv) >= 3 and sys.argv[1] == "finish":
        finish(sys.argv[2])
    else:
        print(__doc__); print("usage: mcp_test.py start | finish '<code-or-url>'")
