# AI-Splitwise API Reference

Base URL: `http://localhost:3000/api` (set `APP_URL`/port via `.env`)

All request and response bodies are JSON unless noted otherwise (file uploads use `multipart/form-data`). All amounts are in the group's currency (default `INR`).

## Authentication

Every route except those under `/auth` requires a JWT in the `Authorization` header:

```
Authorization: Bearer <token>
```

Tokens are issued by `POST /auth/register` and `POST /auth/login`, and expire after `JWT_EXPIRES_IN` (default 7 days). A `401` response means the token is missing, invalid, or expired — the client should discard it and redirect to `login.html`.

## Error format

All errors follow the same shape, set by `middleware/errorMiddleware.js`:

```json
{ "status": "fail", "message": "Human-readable explanation." }
```

| Status | Meaning |
|---|---|
| 400 | Bad request — missing/invalid fields |
| 401 | Not authenticated / token expired |
| 403 | Authenticated, but not allowed (e.g. not a group member) |
| 404 | Resource not found |
| 409 | Conflict (e.g. email already registered) |
| 422 | Understood the request, but couldn't process it (e.g. unreadable receipt) |
| 500 | Unexpected server error |

---

## Auth — `/api/auth`

### `POST /auth/register`
Create an account and return a session token.

**Body:** `{ name, email, phone?, password }` (password ≥ 8 characters)
**Response `201`:** `{ token, user }`

### `POST /auth/login`
**Body:** `{ email, password }`
**Response `200`:** `{ token, user }`

### `POST /auth/forgot-password`
Always returns the same generic message, whether or not the email exists (prevents account enumeration). Sends an OTP + reset link by email when it does.

**Body:** `{ email }`
**Response `200`:** `{ message }`

### `POST /auth/reset-password`
**Body:** `{ token }` or `{ otp }`, plus `{ password }`
**Response `200`:** `{ token, user }`

### `POST /auth/logout` 🔒
Stateless (JWT) — mostly for symmetry / future token-blacklisting.
**Response `200`:** `{ message }`

---

## Users — `/api/users` 🔒 (all routes require auth)

### `GET /users/me`
**Response `200`:** `{ id, name, email, phone, upiId, avatarUrl, settings }`

### `PUT /users/me`
**Body:** any of `{ name, email, phone, upiId }`
**Response `200`:** updated user

### `PATCH /users/me/settings`
Accepts any subset of settings keys, e.g. `{ "email_notifications": true, "currency": "INR" }`.
**Response `200`:** `{ settings }`

### `POST /users/me/avatar`
`multipart/form-data`, field name **`avatar`** (jpeg/png/webp, ≤10MB).
**Response `200`:** `{ avatarUrl }`

### `DELETE /users/me`
Permanently deletes the account.
**Response `200`:** `{ message }`

### `GET /users/me/summary`
Powers the dashboard cards.
**Response `200`:**
```json
{
  "youAreOwed": 4250.00,
  "youOwe": 1180.00,
  "totalGroupSpend": 28940.00,
  "recentActivity": [
    { "description": "Grocery run", "groupName": "Flatmates 2B", "paidBy": "you", "amount": 620, "direction": "owed" }
  ],
  "aiInsight": null
}
```

---

## Groups — `/api/groups` 🔒

### `POST /groups`
**Body:** `{ name, type?, currency?, members?: string[] (emails) }`
**Response `201`:** `{ id, name }`

### `GET /groups`
List every group the user belongs to.
**Response `200`:** `[{ id, name, type, memberCount, netBalance }]`

### `GET /groups/:id`
**Response `200`:** `{ id, name, type, currency, members: string[], expenses: [...], balances: [...] }`

### `PUT /groups/:id`
**Body:** any of `{ name, type, currency }`

### `DELETE /groups/:id`
Group creator only. Also deletes the group's expenses.

### `POST /groups/:id/members`
**Body:** `{ email }` — must already have an AI-Splitwise account.

### `POST /groups/:id/settle`
Marks every balance in the group as settled.

### `POST /groups/settle-expense`
Settles a single balance between the current user and someone else, across any group.
**Body:** `{ withUser: <userId>, amount? }`

### `GET /groups/:id/invite`
Admin-only. Returns (creating on first call) this group's invite code and a shareable join URL — the client renders this as a QR code itself, so this endpoint always returns JSON, never an image.
**Response `200`:** `{ inviteCode, joinUrl }`

### `POST /groups/:id/invite/regenerate`
Issues a new invite code, invalidating the old QR/link.
**Response `200`:** `{ inviteCode, joinUrl }`

### `GET /groups/invite/:code`
Preview a group by its invite code before joining (used by `join-group.html` right after login).
**Response `200`:** `{ id, name, memberCount }`

### `POST /groups/join`
Joins the group matching the given invite code. Idempotent — joining twice just returns `alreadyMember: true`.
**Body:** `{ code }`
**Response `200`:** `{ id, name, alreadyMember }`

---

## Expenses — `/api/expenses` 🔒

### `POST /expenses`
**Body:** `{ description, amount, date?, groupId, category?, paidBy?, splitType? }`
`splitType` is one of `equally | by amount | by percentage` (currently `equally` is fully computed server-side; the others are accepted for future support).
**Response `201`:** the created expense

### `GET /expenses`
Query params: `group`, `category`, `from`, `to`, `q` (free-text search on description).
**Response `200`:** `[{ id, date, description, groupName, paidBy, amount, category }]`

### `GET /expenses/:id`
### `PUT /expenses/:id`
### `DELETE /expenses/:id`

---

## Receipts (AI) — `/api/receipts` 🔒

### `POST /receipts/scan`
`multipart/form-data`, field name **`receipt`** (jpeg/png/webp/pdf, ≤10MB). Runs the image through Gemini vision (`utils/aiReceiptScanner.js`).
**Response `200`:**
```json
{ "id": "...", "merchant": "Spice Route Beach Shack", "date": "2026-07-05", "items": [{ "name": "Fish curry & rice", "price": 480 }], "total": 3240 }
```
**Errors:** `422` if the AI can't confidently read any line items — ask the user for a clearer photo.

### `GET /receipts`, `GET /receipts/:id`, `DELETE /receipts/:id`

---

## Budgets (AI) — `/api/budgets` 🔒

### `GET /budgets/predictions`
AI forecast for every group the user belongs to, plus live progress against any budgets already set.
**Response `200`:** `{ predictions: [{ month, groupName, amount, trendNote }], progress: [{ groupName, spent, limit }] }`

### `GET /budgets/suggestion?group=<id>`
**Response `200`:** `{ amount }`

### `POST /budgets`
Upserts the budget for a group (one active budget per group).
**Body:** `{ groupId, monthlyLimit, alertAt80Percent? }`

### `GET /budgets`
List all budgets the user's groups have set.

---

## Reminders (AI) — `/api/reminders` 🔒

### `GET /reminders`
Pending/overdue balances involving the current user.
**Response `200`:** `[{ id, name, groupName, amount, direction: "owe"|"owed", overdue, statusLabel }]`

### `POST /reminders/send`
**Body:** `{ reminderId?, message? }` — if `reminderId` is omitted, the most urgent pending reminder is used. If `message` is omitted, one is drafted by `utils/aiReminderGenerator.js`.
**Response `200`:** `{ message, sentMessage }`

### `PUT /reminders/settings`
**Body:** `{ frequency }` — one of `Every 3 days until paid | Weekly | Only when overdue | Never (I'll send manually)`

---

## Insights (AI) — `/api/insights` 🔒

### `GET /insights`
### `GET /insights?group=<id>`
**Response `200`:** `{ summary, byCategory: [{name, amount}], byPerson: [{name, amount}], monthlyTrend: [{label, amount}] }`

---

## Reports — `/api/reports` 🔒

### `POST /reports`
Generates a PDF or CSV statement and writes it to `uploads/reports/`.
**Body:** `{ groupId: "all" | <id>, from?, to?, format?: "PDF statement" | "CSV export" }`
**Response `201`:** `{ title, createdAt, downloadUrl }`

### `GET /reports`
List previously generated reports for the current user.
**Response `200`:** `[{ title, createdAt, downloadUrl }]`

---

## Notifications — `/api/notifications` 🔒

### `GET /notifications/unread-count`
Powers the navbar bell dot.
**Response `200`:** `{ count }`

### `POST /notifications/read-all`

### `GET /notifications`
**Response `200`:** `[{ id, title, subtitle, iconText, color, unread, createdAt }]`

### `PATCH /notifications/:id/read`

---

## Rate limits & file size limits

- Uploads (`receipt`, `receipts`, `avatar`): 10MB max, enforced in `config/multer.js`.
- No API rate limiting is configured yet — add `express-rate-limit` in `server.js` before production use.
