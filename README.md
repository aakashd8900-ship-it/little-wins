# Little Wins

A lifestyle, habits and budget planner with a built-in assistant, email-verified accounts and an admin dashboard.

## Project structure

```text
little-wins/
├── index.html
├── css/styles.css
├── js/app.js
├── server.js              # Express API, email OTP and admin routes
├── public/admin.html      # Protected admin UI
├── data/                  # SQLite database is created here automatically
├── .env.example           # Copy to .env and configure secrets
├── .gitignore
└── package.json
```

## 1. Requirements

- Node.js 20 or newer
- npm
- A Gmail account with 2-Step Verification enabled, and a Google App Password

## 2. Install and configure

1. Open this folder in VS Code.
2. Open the VS Code terminal.
3. Run `npm install`.
4. Copy `.env.example` to a new file named `.env`.
5. Edit `.env` and set:
   - `SESSION_SECRET`: a long random secret.
   - `GMAIL_USER`: the Gmail address that sends verification messages.
   - `GMAIL_APP_PASSWORD`: a Google App Password for that Gmail account (not your normal Gmail password).
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`: your private admin login credentials.
6. Run `npm start`.
7. Open `http://localhost:3000`.

To create a Google App Password, enable 2-Step Verification on the sending Google account, then visit Google Account → Security → App passwords. If App passwords are unavailable for the account, use an approved email provider/SMTP service instead.

## 3. Registration and admin

- New users enter their name, email and password.
- The server sends a six-digit OTP to that email. It expires after 10 minutes.
- Only after a correct OTP is submitted is the account inserted into `data/little-wins.sqlite`.
- Passwords are hashed with bcrypt. OTP values are also stored as hashes.
- Visit `http://localhost:3000/admin` and sign in using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.
- The admin page lists account ID, name, email, verification status and registration date. It never displays passwords.

## 4. Data storage notes

The server-side SQLite database stores registration/account records and session data. The existing budget, tasks, goals and XP data still live in browser localStorage, scoped by the signed-in email on that browser. They are not yet synced to the server or visible to the admin. If you want cross-device sync later, that should be added as a separate authenticated API feature.

## 5. Assistant and chat layout

The suggestion prompts now sit in a compact horizontal strip. The message history has the main flexible space, and the input remains at the bottom of the panel. The built-in assistant remains local and rule-based; it does not call Claude or an external generative AI service.

## 6. Important before public deployment

- Replace every example secret in `.env`.
- Never commit `.env`, database files or Gmail App Passwords to GitHub.
- Use HTTPS in production (`NODE_ENV=production`).
- Use a dedicated sender email and a strong unique admin password.
- Configure backups for `data/little-wins.sqlite`.
- The current app's financial data is browser-local. Do not describe it as cloud-synced.
- This is a starter implementation. For a public launch, add email deliverability monitoring, account recovery, stronger admin audit logging, and a production-grade deployment setup.
