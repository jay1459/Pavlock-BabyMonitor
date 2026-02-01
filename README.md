# Pavlok Stimulus Sender (API login + env credentials)

This app logs in using Pavlok's API login endpoint, stores the returned token in a server session, validates it with `GET /api/v5/user/`, and sends stimuli using `POST /api/v5/stimulus/send`.

## Setup

1. Install Node.js 18+
2. Copy `.env.sample` to `.env` and set your credentials.
3. Run:

```bash
npm install
npm start
```

Open http://localhost:3000

## Environment variables

Create a `.env` file (same folder as `server.js`) with:

- `SESSION_SECRET` — random string
- `PAVLOK_EMAIL` — your Pavlok account email
- `PAVLOK_PASSWORD` — your Pavlok account password

## Notes

- If login fails, the Auth response includes the exact payload shape attempted.
- You can also paste an existing token with **Set Token**.
