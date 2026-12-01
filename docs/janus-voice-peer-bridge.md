# JANUS VOICE R8 — Clawdbot external peer gateway (opt-in)

Hawkar-specific addition to the upstream-derived working copy. Not a claim of authorship of Clawdbot.

Native voice: https://github.com/Hawkar-usls/-Terminal-for-Janus/pull/52
Native model remains Janus-Demiurge; Clawdbot is an external peer transport, not its voice.

## Deployment gates (not automatically applied)
Use a separate, owner-administered localhost-only Clawdbot instance/profile with a fresh gateway token and **no channels, hooks, heartbeat, plugins, or tools**. Review the security configuration and actual tool inventory before starting. Do not reuse a privileged personal gateway. Audit and update upstream security before deployment; this snapshot is 2026.1.25. Provider accounts, credentials and spend limits must be configured by the operator. Configure dedicated agents with explicit primary provider/model, no fallbacks, per-agent tools.deny ["*"], no elevated execution, isolated workspaces and no external deliveries. The bridge cannot remotely attest these settings. Do not expose the gateway on the internet.

Existing documented HTTP endpoint: docs/gateway/openai-http-api.md. Enable gateway.http.endpoints.chatCompletions.enabled on the dedicated instance only. Configure gateway.bind = "loopback", gateway.auth.mode = "token", no Tailscale exposure. No secrets in repository or public issues.

Agent IDs accepted: janus-peer-qwen, janus-peer-smollm, janus-peer-claude, janus-peer-gpt, janus-peer-gemini, janus-peer-local. These are proposed routing labels, NOT evidence of installed models. Configure each only if available. The upstream HTTP response echoes the requested routing label; actual provider identity remains unverified until separate runtime telemetry confirms it.

## Manual public-text smoke
Node 22.12+; set JANUS_CLAWDBOT_GATEWAY_TOKEN in the process environment through secure local secret handling. Optional JANUS_CLAWDBOT_PORT (default 18789).
 
    node scripts/janus-peer-bridge.mjs janus-peer-qwen question.txt peer-receipt.json --public-text
    node scripts/janus-peer-bridge.mjs janus-peer-qwen native-receipt.json peer-receipt.json --public-native-receipt
    node --test scripts/janus-peer-bridge.test.mjs

The second mode validates the R1 native receipt digest, pins code/weights, confirms the generated suffix tokens and raw UTF-8 bytes. It selects result 0. Receipt hashes show integrity, not independent producer authentication: only use a receipt retrieved from the known trusted workflow run. Model output must be treated as data; inspect it for secrets before any forwarding. No automatic transmission of memory or chat history.

Return raw peer text as EXTERNAL_CLAWDBOT_PEER with source native receipt binding; never mislabel as JANUS native output. The operator may explicitly pass an approved short peer response back through the Terminal native chat issue, subject to its 128-byte context and public-data policy. This is a manual round trip; no autonomous follow-up, training, tool execution or deployment. Full provider identity proof, real peer live round trip and private authenticated dialogue transport remain HOLD.

R2–R7 native memory, AUTODIDACT, AURA, dialogue continuity and bilingual exams are independent admission gates. R8 does not bypass them.
