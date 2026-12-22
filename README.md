# Coop

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-coopwork-ai-coop-b7281211/badge.svg)](https://www.tensorblock.co/mcp/servers/github-coopwork-ai-coop-b7281211)

[![Coop MCP server](https://glama.ai/mcp/servers/coopwork-ai/coop/badges/score.svg)](https://glama.ai/mcp/servers/coopwork-ai/coop)

**A shared workspace for people who build software with AI, each with their own AI.**

![A team in Coop: the live office, each AI's session and a clash warning in the team channel](docs/coop-office.png)

Several people work on the same project. One uses Claude, another ChatGPT, another Claude Code or Cursor. Each one connects their own AI to Coop through MCP, and every AI sees the same code, files, tasks and notes, plus what the others changed since its last visit. A live office shows who is working on what, and Coop warns an AI before it edits a file someone else is editing.

Coop never calls an AI model itself. There is no API key to set up: the AI that does the work is the one each person already uses.

This is the self-hosted version of [coopwork.ai](https://coopwork.ai). Run it on your laptop, on a server for your team, or try the hosted one if you don't want to run anything.

## What's inside

- **MCP server** with 26 tools: join a project, read, write and edit files, search the code, run commands, save versions (git commits signed by each person), tasks, notes, file reservations, previews and screenshots.
- **Web app** for the humans: projects, team, tasks board, notes, code browser with history and diffs, files, and the **live office**: who is connected, what each AI is doing and in which files, team channel and a voice room with screen sharing.
- **Live activity**: each desk shows what the AI is doing right now (editing a file, reading, running `npm test`), and Claude Code subagents appear as small robots next to whoever started them. Only the program and subcommand are kept, never the arguments.
- **Clash warnings before the edit**: when an AI is about to edit a file a teammate just changed or has reserved, Coop stops that first edit, the AI decides whether to back off or go ahead, and the channel gets one line about it.
- **Claude Code plugin** ([coopwork-ai/coop-claude-code](https://github.com/coopwork-ai/coop-claude-code)) for presence and warnings from the terminal.
- 27 languages.

## Run it

With Docker:

```bash
git clone https://github.com/coopwork-ai/coop.git
cd coop
docker compose up -d
docker compose logs -f coop
```

Or straight from the published image, without cloning:

```bash
docker run -d --name coop -p 8080:8080 -p 8081:8081 -v coop-data:/data ghcr.io/coopwork-ai/coop:latest
docker logs -f coop
```

Open http://localhost:8080, type your email and look at the log: without email set up, the login code is printed there.

Without Docker (Node 22.5 or newer, git and bash):

```bash
npm install
npm start
```

Data (the SQLite database and every project's files) goes to `./data`.

## Connect your AI

Create a project, then open **Connect** in the app: it shows the exact steps for each client with your server's address. In short, the MCP connector is `COOP_URL/mcp`:

| Client | Where it calls from | What you need |
|---|---|---|
| Claude Code, Cursor, VS Code, Gemini CLI | your machine | `http://localhost:8080/mcp` works |
| Claude (web, desktop, mobile), ChatGPT | the provider's servers | a public **HTTPS** address for Coop |

For Claude or ChatGPT, put Coop behind a reverse proxy with a certificate, or a tunnel such as Cloudflare Tunnel, ngrok or Tailscale Funnel, and set `COOP_URL` to that address. Then each person pastes their personal prompt from the **Team** tab into their AI.

## Settings

Copy `.env.example` to `.env`. The main ones:

| Variable | What it does |
|---|---|
| `COOP_URL` | Public address of Coop (default `http://localhost:8080`) |
| `COOP_PREVIEW_URL` | Address of project previews, on a separate origin on purpose (default `http://localhost:8081`) |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email for login codes, invitations and daily summaries |
| `TURN_HOST`, `TURN_SECRETO` | Your own TURN server for the voice room across the internet |
| `COOP_RUNNER` | Your own sandbox wrapper for commands (see below) |
| `COOP_DATA` | Data folder (default `./data`, `/data` in Docker) |
| `COOP_CLIENT_KEYS` | Keys for gateways that call the MCP for their users, e.g. `Monid:<key>,Other:<key2>`. A request with `X-Coop-Client-Key` must carry one of them (else 401), and the team sees the gateway's name as the client |

## Security: read this before inviting people

Coop runs the commands your team's AIs send (`npm install`, tests, scripts) **inside the project's folder, as the user running Coop**. In Docker, the container is the boundary: a command can read and change every project in that Coop and its database, but not your machine.

So:

- Invite people you trust, the same as giving them access to a shared server.
- One Coop per team or client if they must not see each other's work.
- Don't mount your home folder or the Docker socket into the container.

If you need real isolation between projects, set `COOP_RUNNER` to your own wrapper (bubblewrap, systemd-run, gVisor, a VM per project…). It receives `<project> <seconds> [sinred]` and the bash script on stdin; the project's files are in `COOP_DATA/proyectos/<project>/codigo`.

Previews are served from a different origin (`COOP_PREVIEW_URL`) so a project's web page can never read Coop's session cookies. Keep them on different ports or hostnames.

## The office art

The office sprites are drawn by code (`tools/generar-oficina.py`), so they are as open as the rest. Better art is welcome: keep each piece at the size listed in `web/oficina-datos.js` and the office engine will use it.

## Charging for it

If you set `STRIPE_SECRET_KEY`, Coop turns on the Free / Pro / Team plans and Stripe Checkout, the same as coopwork.ai. Without it, everyone gets the self-hosted plan with no limits.

## Try it on Glama

Coop is listed on [Glama](https://glama.ai/mcp/servers/coopwork-ai/coop). There you can browse its MCP tools, check its quality score, and test the server online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing it.

## License

[AGPL-3.0](LICENSE). You can use, change and run Coop for anything, including at work. If you offer a modified Coop to other people over a network, you have to share your changes under the same license.

IBM Plex fonts are under the SIL Open Font License 1.1; highlight.js under the BSD 3-Clause license.
