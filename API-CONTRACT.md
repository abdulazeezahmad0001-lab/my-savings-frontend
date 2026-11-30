# What the React app expects from your Node backend

All paths live in ONE place: `src/api.ts` → `ENDPOINTS`. If your routes are named differently, change them there.
Every request is JSON. Logged-in requests send `Authorization: Bearer <token>`.
Errors: reply with a non-2xx status and `{ "error": "message" }` (or `message`). A `401` signs the member out.

## Register  (replaces register.php)
| Call | Body | Reply |
|---|---|---|
| `POST /api/auth/send-code` | `{ email }` | `{ success: true, message }`. Fail with "Email already registered" when it is taken. Store the code server-side for 10 minutes. |
| `POST /api/auth/verify-code` | `{ email, code }` | `{ success: true, verification_token? }`. If you return `verification_token`, the app sends it back on register. |
| `POST /api/auth/register` | `{ full_name, username, email, phone, password, id_type ("bvn"\|"nin"\|""), bvn, nin, referral_code, verification_token }` | `{ success: true, token, user, virtual_account?: { account_number, bank_name }, virtual_account_warning? }` |

- On validation failure reply `400` with `{ errors: { username: "Username taken", referral: "Invalid referral code.", phone, password, full_name, primary_id, general } }`. The field names are shown under the matching inputs.
- Re-check everything on the server (the browser checks are only for convenience): username `^[a-zA-Z0-9_]+$`, phone 11 digits, password 8+ with upper, lower and a number, email verified.
- If `token` is missing the app logs the member in with `POST /api/auth/login` using the same email and password.

## Login (already built)
`POST /api/auth/login { email, password }` → `{ token, user: { role, ... } }`. Roles `director`, `agent`, `super_admin` go to `/superadmin-dashboard`; everyone else to `/dashboard`.

## Dashboard
| Call | Reply |
|---|---|
| `GET /api/dashboard` | `{ user: { id, full_name, username, email, phone, avatar, role }, wallet: { balance, virtual_account: { account_number, bank_name, account_name } \| null }, plans: { fixed, special, child }, transactions: [ { id, label, amount, type: "in"\|"out", status: "completed"\|"pending"\|"failed", date } ], unread }` (latest ~15 transactions) |
| `GET /api/notifications` | `{ notifications: [ { id, title, message, type, time, read } ], unread }` |
| `POST /api/notifications/:id/read` | `{ ok: true }` |
| `GET /api/members/search?term=` | `{ users: [ { id, name, username, phone, avatar } ] }`. Phone searches need 7+ digits, names 2+ letters; leave out the signed-in member and inactive accounts. |
| `GET /api/beneficiaries` | `{ users: [ ...same shape ] }` |
| `POST /api/beneficiaries` | `{ beneficiary_id }` → `{ ok: true }` |
| `POST /api/transfers` | `{ recipient_id, amount: "1500.00" }` → `{ ok: true, reference, amount, balance, recipient: { id, name, phone, avatar } }`. Do it in ONE database transaction, lock both wallets, refuse overdrafts, never trust the amount from the browser. |
| `POST /api/profile/bvn` | `{ bvn }` → `{ ok: true }`. Encrypt the BVN, then create the deposit account. |

Add `{ success: false }`/`{ ok: false }` or a non-2xx status to signal failure.

## Files you add yourself (inside the project's `public/` folder)
- `preloader.gif`: the loading animation (shown while the dashboard loads, an account is created, or money is sent)
- `logo.png`: your logo
- `images/slide-student.jpg`, `slide-earner.jpg`, `slide-parent.jpg`, `slide-everyone.jpg`: optional dashboard banner pictures

## Adding the real screens later
Open `src/dashboard/panels/registry.tsx`. Each button maps to a screen there. Replace
`'fixed-plan': soon('fixed-plan')` with `'fixed-plan': () => <YourFixedPlanScreen />`.
It opens inside the dashboard, with the same slide-over, Back button and Escape key.

## Security (please read)
The PHP files you shared contain live secrets (an email password, a payment secret key and the BVN encryption key). Move them into your backend's `.env`, never into this React app, and change them now because they were pasted into a chat. Anything in a React app can be read by anyone.
