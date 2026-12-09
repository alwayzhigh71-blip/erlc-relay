// ER:LC command relay.
//
// ER:LC only runs in-game commands from an allowlisted IP address. This tiny
// relay sits on a machine that has a fixed IP: you allowlist that IP once, and
// the dashboard sends its in-game commands through here.
//
// Run it (Node 18 or newer, no dependencies):
//   RELAY_SECRET=some-long-random-string \
//   ERLC_SERVER_KEY=your-erlc-server-key \
//   PORT=8787 \
//   node erlc-relay.mjs
//
// Then in the app's Secrets set:
//   ERLC_RELAY_URL    = http://<this machine's public IP or domain>:8787
//   ERLC_RELAY_SECRET = the same value as RELAY_SECRET
//
// Allowlist this machine's public IP at https://api.erlc.gg/server-owners.

import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 8787);
const SECRET = process.env.RELAY_SECRET;
const SERVER_KEY = process.env.ERLC_SERVER_KEY;

if (!SECRET || !SERVER_KEY) {
  console.error("Set RELAY_SECRET and ERLC_SERVER_KEY before starting the relay.");
  process.exit(1);
}

function reply(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer(async (req, res) => {
  if (req.method !== "POST") return reply(res, 405, { message: "Method not allowed" });
  if (req.headers["x-relay-secret"] !== SECRET) return reply(res, 401, { message: "Unauthorized" });

  let raw = "";
  for await (const chunk of req) raw += chunk;

  let command;
  try {
    command = JSON.parse(raw).command;
  } catch {
    return reply(res, 400, { message: "Invalid JSON" });
  }
  if (typeof command !== "string" || !command.trim()) {
    return reply(res, 400, { message: "Missing command" });
  }

  try {
    const upstream = await fetch("https://api.erlc.gg/v2/server/command", {
      method: "POST",
      headers: { "server-key": SERVER_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ command }),
    });
    const body = await upstream.json().catch(() => ({ message: `command_${upstream.status}` }));
    reply(res, upstream.status, body);
  } catch (error) {
    reply(res, 502, { message: `relay_error: ${error.message}` });
  }
}).listen(PORT, () => console.log(`ER:LC relay listening on port ${PORT}`));
