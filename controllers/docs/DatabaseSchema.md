# AI-Splitwise Database Schema

Database: MongoDB (via Mongoose). All collections use Mongoose's default `_id` (ObjectId) and `timestamps: true` (adds `createdAt` / `updatedAt`) unless noted.

## Entity relationship overview

```mermaid
erDiagram
    USER ||--o{ GROUP : "creates / is a member of"
    GROUP ||--o{ EXPENSE : contains
    USER ||--o{ EXPENSE : "pays / is split with"
    GROUP ||--o| BUDGET : "has one active"
    USER ||--o{ RECEIPT : scans
    RECEIPT |o--o| EXPENSE : "links to (once used)"
    USER ||--o{ REMINDER : "owes (fromUser)"
    USER ||--o{ REMINDER : "is owed (toUser)"
    GROUP ||--o{ REMINDER : "relates to"
    USER ||--o{ NOTIFICATION : receives

    USER {
        ObjectId _id
        string name
        string email UK
        string phone
        string password "select:false"
        string upiId
        string avatarUrl
        object settings
    }
    GROUP {
        ObjectId _id
        string name
        string type
        string currency
        array members "[{user, role}]"
        ObjectId createdBy FK
    }
    EXPENSE {
        ObjectId _id
        string description
        number amount
        date date
        ObjectId group FK
        string category
        ObjectId paidBy FK
        string splitType
        array splits "[{user, amount}]"
        boolean settled
        ObjectId createdBy FK
    }
    BUDGET {
        ObjectId _id
        ObjectId group FK "unique"
        number monthlyLimit
        boolean alertAt80Percent
        ObjectId createdBy FK
    }
    REMINDER {
        ObjectId _id
        ObjectId fromUser FK
        ObjectId toUser FK
        ObjectId group FK
        number amount
        string status
        date dueDate
        date lastSentAt
        string lastMessage
    }
    RECEIPT {
        ObjectId _id
        ObjectId user FK
        string imageUrl
        string merchant
        date date
        array items "[{name, price}]"
        number total
        ObjectId linkedExpense FK
    }
    NOTIFICATION {
        ObjectId _id
        ObjectId user FK
        string title
        string subtitle
        string iconText
        string color
        boolean unread
    }
```

---

## `User` (`models/User.js`)

| Field | Type | Notes |
|---|---|---|
| `name` | String | required, max 80 chars |
| `email` | String | required, unique, lowercase |
| `phone` | String | optional |
| `password` | String | required, min 8 chars, `select: false` (never returned unless explicitly requested) |
| `upiId` | String | optional, used for settle-up |
| `avatarUrl` | String | set by `POST /users/me/avatar` |
| `settings` | Sub-document | see below |
| `passwordResetOTP` / `passwordResetToken` / `passwordResetExpires` | String / String / Date | all `select: false`; cleared after a successful reset |

**`settings` sub-document:**
`emailNotifications`, `whatsappReminders`, `weeklyDigest`, `budgetAlerts`, `twoFactorEnabled` (Booleans, default varies), `currency` (default `"INR"`), `language` (default `"English"`), `reminderFrequency` (enum, default `"Every 3 days until paid"`).

**Indexes:** `email` (unique)

---

## `Group` (`models/Group.js`)

| Field | Type | Notes |
|---|---|---|
| `name` | String | required, max 80 chars |
| `type` | String | enum: `Trip`, `Home / Flatmates`, `Family`, `Event`, `Other` |
| `currency` | String | default `"INR"` |
| `members` | `[{ user: ObjectId→User, role: "admin"\|"member", joinedAt: Date }]` | must have ≥1 member |
| `createdBy` | ObjectId → User | required |

**Indexes:** `members.user`

---

## `Expense` (`models/Expense.js`)

| Field | Type | Notes |
|---|---|---|
| `description` | String | required, max 140 chars |
| `amount` | Number | required, > 0 |
| `date` | Date | default now |
| `group` | ObjectId → Group | required |
| `category` | String | enum: `Food & drink`, `Travel`, `Stay`, `Groceries`, `Utilities`, `Other` |
| `paidBy` | ObjectId → User | required |
| `splitType` | String | enum: `equally`, `by amount`, `by percentage` |
| `splits` | `[{ user: ObjectId→User, amount: Number }]` | one entry per member's share |
| `receiptUrl` | String | optional, set when created from a scanned receipt |
| `settled` | Boolean | default `false`; flipped by the settle-up endpoints |
| `createdBy` | ObjectId → User | required |

**Indexes:** `{ group: 1, date: -1 }`, `{ group: 1, category: 1 }`, text index on `description`

**Balance math** (see `utils/helpers.js`): for each split, the payer is credited the split amount and the split's owner is debited it — summed across all of a group's expenses to get each member's net balance.

---

## `Budget` (`models/Budget.js`)

| Field | Type | Notes |
|---|---|---|
| `group` | ObjectId → Group | required, **unique** — one active budget per group |
| `monthlyLimit` | Number | required, > 0 |
| `alertAt80Percent` | Boolean | default `true` |
| `createdBy` | ObjectId → User | required |

---

## `Reminder` (`models/Reminder.js`)

| Field | Type | Notes |
|---|---|---|
| `fromUser` | ObjectId → User | the person who owes the money |
| `toUser` | ObjectId → User | the person who is owed |
| `group` | ObjectId → Group | required |
| `amount` | Number | required, > 0 |
| `status` | String | enum: `pending`, `overdue`, `sent`, `settled` |
| `dueDate` | Date | required |
| `lastSentAt` | Date | set each time a reminder is sent |
| `lastMessage` | String | the most recent AI-drafted or custom message sent |

**Indexes:** `{ fromUser: 1, status: 1 }`, `{ toUser: 1, status: 1 }`, `dueDate`

---

## `Receipt` (`models/Receipt.js`)

| Field | Type | Notes |
|---|---|---|
| `user` | ObjectId → User | required |
| `imageUrl` | String | required, path under `/uploads/receipts` |
| `merchant` | String | default `"Unknown merchant"` |
| `date` | Date | default now |
| `items` | `[{ name: String, price: Number }]` | parsed by `utils/aiReceiptScanner.js` |
| `total` | Number | required |
| `linkedExpense` | ObjectId → Expense | set once the scan is turned into a real expense |

**Indexes:** `{ user: 1, createdAt: -1 }`

---

## `Notification` (`models/Notification.js`)

| Field | Type | Notes |
|---|---|---|
| `user` | ObjectId → User | required |
| `title` | String | required |
| `subtitle` | String | optional |
| `iconText` | String | short glyph for the badge (initials, "AI", "!"), max 3 chars |
| `color` | String | hex color for the badge, default `#1B4332` |
| `unread` | Boolean | default `true` |

**Indexes:** `{ user: 1, unread: 1 }`, `{ user: 1, createdAt: -1 }`

---

## Notes on referential integrity

MongoDB doesn't enforce foreign keys, so the app is responsible for consistency:
- Deleting a `Group` also deletes its `Expense`s (see `groupController.deleteGroup`).
- Deleting a `User` currently does **not** cascade to their expenses/groups/receipts — worth adding before production (either cascade, or block deletion while the user has open balances).
- `Expense.splits[].user` values should always be a subset of `Expense.group`'s `members`; this is enforced in `expenseController` at creation time via `buildEqualSplits`, but not on every subsequent update.
