import express from "express";
import session from "express-session";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const app = express();
const PORT = process.env.PORT || 3000;

// --- minimal .env loader (no dependency) ---
// Loads only if you create a .env next to server.js
if (fs.existsSync(".env")) {
  const envText = fs.readFileSync(".env", "utf8");
  for (const line of envText.split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

const API_BASE = "https://api.pavlok.com";
const LOGIN_URL = `${API_BASE}/api/v5/users/login`;
const USER_URL = `${API_BASE}/api/v5/user/`;
const STIMULUS_SEND_URL = `${API_BASE}/api/v5/stimulus/send`;

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax" },
  })
);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, "public")));

function clampInt(n, min, max) {
  const x = Number.parseInt(n, 10);
  if (Number.isNaN(x)) return null;
  return Math.max(min, Math.min(max, x));
}

function extractToken(data) {
  return (
    data?.token ||
    data?.access_token ||
    data?.accessToken ||
    data?.data?.token ||
    data?.data?.access_token ||
    data?.user?.token ||
    null
  );
}

async function loginWith(email, password) {
  // Docs say body param contains a user object. We'll try both common shapes.
  const payloads = [
    { user: { email, password } },
    { email, password },
  ];

  let last = null;
  for (const body of payloads) {
    const r = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    last = { status: r.status, ok: r.ok, sent: body, raw: data };
    const token = extractToken(data);
    if (r.ok && token) return { ...last, token };
  }
  return last;
}

// --- Auth: login using provided email/password OR env defaults ---
app.post("/api/auth/login", async (req, res) => {
  try {
    const email = (req.body?.email || process.env.PAVLOK_EMAIL || "").trim();
    const password = req.body?.password || process.env.PAVLOK_PASSWORD || "";

    if (!email || !password) {
      return res.status(400).json({
        ok: false,
        error: "Missing credentials",
        message: "Provide email/password in request body or set PAVLOK_EMAIL and PAVLOK_PASSWORD in .env",
      });
    }

    const result = await loginWith(email, password);
    const token = result?.token || null;
    if (token) req.session.pavlokToken = token;

    return res.status(result?.status || 500).json({
      ok: Boolean(token),
      loginUrlUsed: LOGIN_URL,
      tokenPresent: Boolean(token),
      details: result,
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: "Login failed", details: String(e) });
  }
});

// --- Auth: optional manual token set (paste Bearer token) ---
app.post("/api/auth/set-token", (req, res) => {
  const { token } = req.body ?? {};
  if (!token || typeof token !== "string") return res.status(400).json({ ok: false, error: "token required" });
  req.session.pavlokToken = token.replace(/^Bearer\s+/i, "").trim();
  return res.json({ ok: true });
});

// --- Auth: validate token ---
app.get("/api/auth/me", async (req, res) => {
  try {
    const token = req.session.pavlokToken;
    if (!token) return res.status(401).json({ ok: false, error: "Not logged in" });

    const r = await fetch(USER_URL, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
    });
    const data = await r.json().catch(() => ({}));
    return res.status(r.status).json({ ok: r.ok, status: r.status, raw: data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: "Me lookup failed", details: String(e) });
  }
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// --- Stimulus: send (beep/vibe). "zap" is treated as UI label and mapped to beep + message ---
app.post("/api/stimulus/send", async (req, res) => {
  try {
    const token = req.session.pavlokToken;
    if (!token) return res.status(401).json({ ok: false, error: "Not logged in" });

    let { stimulusType, stimulusValue, reason } = req.body ?? {};

    const value = clampInt(stimulusValue, 1, 100);
    if (value === null) return res.status(400).json({ ok: false, error: "stimulusValue must be integer 1-100" });

    const messageForLevel = (lvl) => {
      if (lvl <= 10) return "Minor oops — shake it off.";
      if (lvl <= 30) return "Quick nudge: refocus for a moment.";
      if (lvl <= 60) return "You’re slipping — take the next small step now.";
      if (lvl <= 90) return "Hard reset: pause and course-correct.";
      return "Maximum nudge: one action, right now.";
    };

    let effectiveType = stimulusType;
    let effectiveReason = (reason || "").trim();

    if (stimulusType === "zap") {
      // UI label only
      effectiveType = "zap";
      const msg = messageForLevel(value);
      effectiveReason = effectiveReason ? `${msg} — ${effectiveReason}` : msg;
    }

    if (!["beep", "vibe", "zap"].includes(effectiveType)) {
      return res.status(400).json({ ok: false, error: "stimulusType must be 'beep', 'vibe', or 'zap'" });
    }

    const body = {
      stimulus: {
        stimulusType: effectiveType,
        stimulusValue: value,
        ...(effectiveReason ? { reason: String(effectiveReason).slice(0, 200) } : {}),
      },
    };

    const r = await fetch(STIMULUS_SEND_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    const data = await r.json().catch(() => ({}));
    return res.status(r.status).json({ ok: r.ok, status: r.status, sent: body, raw: data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: "Stimulus send failed", details: String(e) });
  }
});

app.listen(PORT, () => {
  console.log(`Server running: http://localhost:${PORT}`);
});
