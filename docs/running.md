# Running Gramstock

How to start it from its source, and what you can change once it is running.

## Start it
You need [Bun](https://bun.sh) and [Node.js](https://nodejs.org).

```sh
# 1. The host (the API), from the repository root
bun install
bun run usda:download  # once, optional: USDA's foods, to search from a loose food's form (sources/usda-fdc/README.md)
bun run dev

# 2. The web app, in a second terminal
cd web && bun run dev

# 3. The first account, in a third terminal at the repository root
bun run account:link
```

Open the link that the last command prints and choose a username and password. The app is at <http://127.0.0.1:3001>.

## Your data
It is kept in `gramstock.sqlite` in the repository root (ignored by git). `bun run db:backup` [backs it up](../host/README.md#backups). To start empty, stop the host and delete the file.

## Accounts
`bun run account:link` makes the first account. Run it again for a new-password link if an organiser is locked out. Everyone else is invited from Settings.

## Settings
The host and the web app's development server declare their settings in [`.env.schema`](../.env.schema), read by [Varlock](https://varlock.dev). To change one on your machine, put it in `.env.local` in the repository root (ignored by git), for example `GRAMSTOCK_BACKEND_PORT=4000`, or set it in the shell, which wins. Tests don't read `.env.local`: they use [`.env.test`](../.env.test).

The host's settings, and `curl` commands to try the API, are in [host/README.md](../host/README.md); the web app's are in [web/README.md](../web/README.md). Both servers reload when you change code.

## Opening it from other devices on your network
The web app listens on `127.0.0.1` only by default, and passes `/api/*` on to the host.

**Passwords cross your network unencrypted** until HTTPS is set up (J9), so use one you use nowhere else, and do this only on a network where you trust everyone.

1. Find the network address of the computer running Gramstock (it looks like `192.168.1.20`): on macOS with the command below, on Linux with `hostname -I`.
   ```sh
   ipconfig getifaddr "$(route -n get default | awk '/interface:/{print $2}')"
   ```
2. Create `.env.local` in the repository root, or add to it if it exists, with that address:
   ```sh
   GRAMSTOCK_WEB_HOST=192.168.1.20
   ```
3. Start the host and the web app with `bun run dev` as usual, restarting the web app if it was already running. The host stays on `127.0.0.1`: other devices reach it through the web app.
4. Open `http://192.168.1.20:3001` on any device on the network, including this computer (`localhost` no longer answers), and sign in. If your computer's firewall asks, allow incoming connections.

To go back to this computer only, remove the line and restart the web app. If the computer's address changes, update the line.

- **Use the address itself, not `0.0.0.0`.** Next.js then blocks its development files for other devices, and the page loads but does not respond.
- **Camera scanning does not work on this address:** browsers allow the camera only over HTTPS or on `localhost`. A [scanner app on the phone](../host/README.md#scanning-with-a-phone-by-hand) works.
