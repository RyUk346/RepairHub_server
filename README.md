# RepairHub API — Server

Home service marketplace REST API. Customers book vetted providers (plumbers, electricians, cleaners, AC technicians); providers publish services and manage the job lifecycle; admins moderate the platform.

**Stack:** Express.js · TypeScript · Prisma ORM · PostgreSQL · JWT · bcryptjs · dotenv · CORS

> **Frontend lives in a separate repository:** [RyUk346/RepairHub](https://github.com/RyUk346/RepairHub) — Next.js 14, and the deployment guide for both halves.

---

## Quick start

```bash
cd server
npm install

# 1. Create the database
#    psql -U postgres -c "CREATE DATABASE repairhub;"

# 2. Point .env at it
#    DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/repairhub?schema=public"

# 3. Create tables + generate the client
npx prisma migrate dev --name init

# 4. Load demo data (optional but recommended)
npm run seed

# 5. Run
npm run dev          # http://localhost:5000
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with hot reload (ts-node-dev) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled build |
| `npm run typecheck` | Type check without emitting |
| `npm run prisma:migrate` | Create and apply a migration |
| `npm run prisma:studio` | Open Prisma Studio GUI |
| `npm run seed` | Reset and load demo data |

### Demo accounts

All seeded accounts use the password **`Pass123!`**

| Role | Email |
| --- | --- |
| Admin | `admin@repairhub.com` |
| Provider | `rahim@repairhub.com` |
| Customer | `ayesha@example.com` |

---

## Project structure

```
server/
├── prisma/
│   ├── schema.prisma          # 6 models · 5 enums · indexes · soft delete
│   └── seed.ts
├── src/
│   ├── app.ts                 # Express app, CORS, JSON, error wiring
│   ├── server.ts              # Bootstrap + graceful shutdown
│   ├── routes/
│   │   └── index.ts           # Mounts every module under /api/v1
│   ├── services/
│   │   ├── auth/              # *.service.ts · *.controller.ts · *.route.ts
│   │   ├── user/
│   │   ├── category/
│   │   ├── provider/
│   │   ├── service/
│   │   ├── booking/
│   │   └── review/
│   ├── middlewares/
│   │   ├── auth.ts            # JWT verify + role guard
│   │   ├── globalErrorHandler.ts
│   │   └── notFound.ts
│   └── lib/
│       ├── prisma.ts          # PrismaClient singleton
│       ├── config.ts          # Typed env access
│       ├── jwt.ts · password.ts · validate.ts
│       ├── ApiError.ts · catchAsync.ts · sendResponse.ts
│       └── pagination.ts · pick.ts
├── .env
├── package.json
└── tsconfig.json
```

Each module is split three ways: **route** (paths + guards) → **controller** (HTTP in/out) → **service** (business rules + Prisma). Controllers never touch Prisma; services never touch `req`/`res`.

---

## Database design

### Models

| Model | Table (`@@map`) | Purpose |
| --- | --- | --- |
| `User` | `users` | Every account. `role` decides capability. |
| `ProviderProfile` | `provider_profiles` | 1-to-1 extension of a `PROVIDER` user. |
| `ServiceCategory` | `service_categories` | Plumbing, Electrical, Cleaning… |
| `Service` | `services` | A concrete offering by one provider in one category. |
| `BookingRequest` | `booking_requests` | A customer hiring a provider at a set time. |
| `Review` | `reviews` | One review per completed booking. |

### Enums

| Enum | Values |
| --- | --- |
| `UserRole` | `CUSTOMER` · `PROVIDER` · `ADMIN` |
| `UserStatus` | `ACTIVE` · `BLOCKED` |
| `ServiceStatus` | `DRAFT` · `ACTIVE` · `INACTIVE` |
| `RequestStatus` | `PENDING` · `ACCEPTED` · `IN_PROGRESS` · `COMPLETED` · `CANCELLED` · `REJECTED` |
| `UrgencyLevel` | `LOW` · `NORMAL` · `HIGH` · `EMERGENCY` |

### Relationships

```
User 1───1 ProviderProfile 1───* Service *───1 ServiceCategory
 │                │                  │
 │                │                  │
 └──* BookingRequest *───────────────┘
              │
              1
              │
              1
           Review *───1 User (author)
```

Every table carries `isDeleted`, `created_at` and `updated_at`. Delete endpoints flip `isDeleted` to `true` and every read filters on `isDeleted: false`, so history stays intact for audit.

### Indexes

`@@index` on foreign keys (`category_id`, `provider_id`, `customer_id`, `service_id`), on filterable enums (`role`, `status`), on `scheduled_at`, `rating`, `slug`, and on `is_deleted` for every table. `email`, `name`, `slug` and `booking_id` are unique.

---

## Response format

Every response — success or failure — follows one shape.

**Success**

```json
{
  "success": true,
  "message": "Service retrieved successfully",
  "data": { }
}
```

**Success with pagination**

```json
{
  "success": true,
  "message": "Services retrieved successfully",
  "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 },
  "data": [ ]
}
```

**Error**

```json
{
  "success": false,
  "message": "Service not found"
}
```

---

## Health check

`GET /health` returns uptime plus a deployment self-check. It reports whether each required environment variable is present and correctly shaped — **never a value** — so it is safe to leave public:

```json
{
  "success": true,
  "message": "OK",
  "data": {
    "environment": "production",
    "checks": {
      "DATABASE_URL": "ok",
      "DIRECT_URL": "ok",
      "JWT_ACCESS_SECRET": "set",
      "JWT_REFRESH_SECRET": "set",
      "NODE_ENV": "production",
      "CLIENT_URL": "https://repairhub.vercel.app"
    },
    "note": "DATABASE_URL uses a pooled connection ✓"
  }
}
```

It exists because the usual deployment failure is a connection string pasted into a dashboard *with its surrounding quotes* — which looks correct at a glance but breaks Prisma on the first query.

---

## Authentication

Send the access token on every protected route:

```
Authorization: Bearer <accessToken>
```

The guard verifies the signature, confirms the user still exists and is not deleted or blocked, then checks the route's allowed roles.

---

## Query parameters

Every `GET` collection endpoint accepts:

| Param | Default | Notes |
| --- | --- | --- |
| `page` | `1` | 1-based |
| `limit` | `10` | capped at 100 |
| `sortBy` | `createdAt` | any column on the model |
| `sortOrder` | `desc` | `asc` or `desc` |
| `searchTerm` | — | case-insensitive partial match across the module's searchable fields |

Plus module-specific filters, documented per endpoint below.

---

# API Reference

Base URL: `http://localhost:5000/api/v1`

## Auth — `/auth`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Create a customer or provider account |
| POST | `/auth/login` | Public | Exchange credentials for tokens |
| POST | `/auth/refresh-token` | Public | Get a new access token |
| GET | `/auth/me` | Authenticated | Current user + provider profile |
| PATCH | `/auth/change-password` | Authenticated | Change own password |

### POST `/auth/register`

```json
{
  "name": "Ayesha Siddiqua",
  "email": "ayesha@example.com",
  "password": "Pass123!",
  "phone": "+8801812345678",
  "address": "House 12, Road 5, Dhanmondi, Dhaka",
  "role": "CUSTOMER"
}
```

When `role` is `PROVIDER` you may also send `bio`, `experienceYears`, `hourlyRate` and `serviceArea` — a linked `ProviderProfile` is created in the same transaction. `role: "ADMIN"` is rejected.

**201 Created**

```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": { "id": "uuid", "name": "Ayesha Siddiqua", "email": "ayesha@example.com", "role": "CUSTOMER", "status": "ACTIVE" },
    "accessToken": "eyJhbGciOi…",
    "refreshToken": "eyJhbGciOi…"
  }
}
```

**Status codes:** `201` created · `400` missing/invalid field · `403` tried to register as admin · `409` email already registered

### POST `/auth/login`

```json
{ "email": "ayesha@example.com", "password": "Pass123!" }
```

**200 OK** — same `data` shape as register.
**Status codes:** `200` · `400` missing field · `401` wrong credentials · `403` account blocked

### POST `/auth/refresh-token`

```json
{ "refreshToken": "eyJhbGciOi…" }
```

**200 OK** → `{ "data": { "accessToken": "…" } }` · `401` invalid or expired

### GET `/auth/me`

**200 OK** → the current user without the password hash, including `providerProfile` when present. `401` if the token is missing or invalid.

### PATCH `/auth/change-password`

```json
{ "oldPassword": "Pass123!", "newPassword": "NewPass456!" }
```

**200 OK** · `400` new password under 6 characters · `401` current password wrong

---

## Users — `/users`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/users` | Admin | Paginated user list |
| GET | `/users/:id` | Own account or Admin | Single user + provider profile |
| PATCH | `/users/:id` | Own account or Admin | Update profile |
| DELETE | `/users/:id` | Admin | Soft delete |

**Filters:** `searchTerm` (name, email, phone) · `role` · `status`

`GET /users?role=PROVIDER&status=ACTIVE&searchTerm=rahim&page=1&limit=10`

### PATCH `/users/:id`

```json
{
  "name": "Ayesha S.",
  "phone": "+8801812345678",
  "address": "New address",
  "avatarUrl": "https://example.com/photo.jpg",
  "status": "BLOCKED"
}
```

`status` is admin-only — a non-admin sending it gets `403`.

`avatarUrl` must be a valid `http`/`https` URL of at most 500 characters. Sending an empty string clears the photo (the UI then falls back to a generated initials avatar); omitting the field leaves the existing photo untouched.

Reads are scoped the same way: `GET /users/:id` returns full contact details only to the account holder or an admin, so a signed-in customer cannot enumerate everyone's email and address. Use `/auth/me` for your own profile.

**Status codes:** `200` · `401` · `403` viewing or editing someone else's profile · `404` user not found

---

## Categories — `/categories`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/categories` | Admin | Create category |
| GET | `/categories` | Public | List with service counts |
| GET | `/categories/:id` | Public | Single category |
| PATCH | `/categories/:id` | Admin | Update |
| DELETE | `/categories/:id` | Admin | Soft delete (cascades to its services) |

**Filters:** `searchTerm` (name, description)

### POST `/categories`

```json
{
  "name": "Plumbing",
  "description": "Leaks, pipes, taps, water heaters and drainage.",
  "icon": "droplet",
  "imageUrl": "https://…"
}
```

`slug` is generated from `name` automatically.

**201 Created**

```json
{
  "success": true,
  "message": "Category created successfully",
  "data": { "id": "uuid", "name": "Plumbing", "slug": "plumbing", "icon": "droplet", "isDeleted": false }
}
```

**Status codes:** `201` · `400` name missing · `401` · `403` not admin · `409` duplicate name

---

## Providers — `/providers`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/providers` | Public | Directory with rating and counts |
| GET | `/providers/me` | Provider | Own profile |
| GET | `/providers/:id` | Public | Profile + services + latest reviews |
| GET | `/providers/:id/booked-slots` | Public | Timestamps this provider is already committed to |
| PATCH | `/providers/:id` | Own profile or Admin | Update |
| DELETE | `/providers/:id` | Admin | Soft delete (cascades to services) |

**Filters:** `searchTerm` (name, bio, area) · `serviceArea` · `isVerified` (`true`/`false`) · `minRating`

`GET /providers?isVerified=true&minRating=4&sortBy=avgRating&sortOrder=desc`

The public directory and profile return only `id`, `name` and `avatarUrl` for the linked user — email, phone and address are withheld. `GET /providers/me` and the owner/admin update response include the full record.

### GET `/providers/:id/booked-slots`

Powers the booking calendar: the client greys out times the provider already holds instead of letting the customer submit and get a `409`.

| Query | Default | Notes |
| --- | --- | --- |
| `from` | now | ISO date, start of the window |
| `to` | `from` + 60 days | ISO date, end of the window. The window cannot exceed 120 days |

Only bookings that actually block a slot are counted — `PENDING`, `ACCEPTED` and `IN_PROGRESS`. A cancelled, rejected or completed booking frees its slot.

**200 OK**

```json
{
  "success": true,
  "message": "Booked slots retrieved successfully",
  "data": {
    "providerId": "uuid",
    "from": "2026-08-11T09:00:00.000Z",
    "to": "2026-10-10T09:00:00.000Z",
    "slots": ["2026-08-12T08:00:00.000Z", "2026-08-14T11:00:00.000Z"]
  }
}
```

Deliberately returns times only — no customer name, address or service — so it is safe to serve without authentication.

**Status codes:** `200` · `400` invalid date or window over 120 days · `404` provider not found

### PATCH `/providers/:id`

```json
{ "bio": "Licensed plumber…", "experienceYears": 10, "hourlyRate": 850, "serviceArea": "Dhanmondi, Dhaka", "isVerified": true }
```

`isVerified` is admin-only.

**Status codes:** `200` · `401` · `403` not your profile / not admin · `404`

---

## Services — `/services`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/services` | Provider | Publish a service |
| GET | `/services` | Public | Browse with search and filters |
| GET | `/services/my-services` | Provider | Own listings |
| GET | `/services/:id` | Public | Detail + reviews |
| PATCH | `/services/:id` | Owner or Admin | Update |
| DELETE | `/services/:id` | Owner or Admin | Soft delete |

**Filters:** `searchTerm` (title, description, category name, provider name) · `categoryId` · `categorySlug` · `providerId` · `status` · `minPrice` · `maxPrice`

`GET /services?categorySlug=plumbing&minPrice=500&maxPrice=2000&searchTerm=leak&sortBy=basePrice&sortOrder=asc`

The public `GET /services` and `GET /services/:id` return **`ACTIVE` listings only** unless an explicit `status` filter is supplied, so a `DRAFT` service is never advertised before its provider publishes it. `GET /services/my-services` ignores that default and shows the provider every one of their own listings.

### POST `/services`

```json
{
  "title": "Emergency Leak & Pipe Repair",
  "description": "Same-day repair for burst pipes, dripping taps and leaking joints.",
  "basePrice": 1200,
  "durationMinutes": 90,
  "categoryId": "uuid-of-category",
  "imageUrl": "https://…",
  "status": "ACTIVE"
}
```

The provider is resolved from the JWT — a provider can never publish under someone else's profile.

**201 Created**

```json
{
  "success": true,
  "message": "Service created successfully",
  "data": {
    "id": "uuid",
    "title": "Emergency Leak & Pipe Repair",
    "basePrice": "1200",
    "status": "ACTIVE",
    "category": { "id": "uuid", "name": "Plumbing", "slug": "plumbing" },
    "provider": { "id": "uuid", "avgRating": "4.8", "user": { "name": "Rahim Uddin" } }
  }
}
```

**Status codes:** `201` · `400` missing field or `basePrice <= 0` · `401` · `403` not a provider / not your service · `404` category not found · `409` delete blocked by active bookings

---

## Bookings — `/bookings`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/bookings` | Customer | Request a service |
| GET | `/bookings` | Admin | Every booking |
| GET | `/bookings/my-bookings` | Customer / Provider | Auto-scoped to the caller |
| GET | `/bookings/:id` | Participant or Admin | Single booking |
| PATCH | `/bookings/:id` | Customer (while `PENDING`) | Edit time, address, notes, urgency |
| PATCH | `/bookings/:id/status` | Participant or Admin | Advance the lifecycle |
| DELETE | `/bookings/:id` | Customer or Admin | Soft delete |

**Filters:** `searchTerm` (address, notes, service title, customer name) · `status` · `urgency` · `serviceId` · `providerId` · `customerId` · `fromDate` · `toDate`

### POST `/bookings`

```json
{
  "serviceId": "uuid-of-service",
  "scheduledAt": "2026-09-15T10:00:00.000Z",
  "address": "House 12, Road 5, Dhanmondi, Dhaka",
  "notes": "Please call 15 minutes before arriving.",
  "urgency": "HIGH"
}
```

`totalPrice` is copied from the service — the client cannot set its own price. Booking your own service is rejected, and so is a second booking on a slot the provider already holds.

**Status codes:** `201` · `400` past date / missing field · `401` · `403` not a customer · `404` service unavailable · `409` slot already taken

`PATCH /bookings/:id` re-runs the same slot check when `scheduledAt` changes, so a booking cannot be rescheduled onto a slot the provider already holds.

### PATCH `/bookings/:id/status`

```json
{ "status": "ACCEPTED" }
```

Transitions are validated against a state machine, so a completed job can never be reopened:

| From | Allowed next |
| --- | --- |
| `PENDING` | `ACCEPTED` · `REJECTED` · `CANCELLED` |
| `ACCEPTED` | `IN_PROGRESS` · `CANCELLED` |
| `IN_PROGRESS` | `COMPLETED` · `CANCELLED` |
| `COMPLETED` / `CANCELLED` / `REJECTED` | — terminal |

Only the assigned provider may accept, reject, start or complete. Either party may cancel. Moving to `COMPLETED` stamps `completedAt` and increments the provider's `totalJobs` in the same transaction.

**Status codes:** `200` · `400` invalid enum · `401` · `403` not your booking / not permitted for your role · `404` · `409` illegal transition

---

## Reviews — `/reviews`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/reviews` | Customer | Review a completed booking |
| GET | `/reviews` | Public | List with filters |
| GET | `/reviews/:id` | Public | Single review |
| PATCH | `/reviews/:id` | Author or Admin | Edit |
| DELETE | `/reviews/:id` | Author or Admin | Soft delete |

**Filters:** `searchTerm` (comment, service title, customer name) · `serviceId` · `providerId` · `customerId` · `rating` · `minRating`

### POST `/reviews`

```json
{ "bookingId": "uuid-of-completed-booking", "rating": 5, "comment": "Arrived within the hour and fixed it properly." }
```

Guards: you must own the booking, it must be `COMPLETED`, and one booking can only be reviewed once (`bookingId` is unique). Creating, editing or deleting a review recalculates the provider's `avgRating` inside the same transaction.

**Status codes:** `201` · `400` rating outside 1–5 · `401` · `403` not your booking · `404` booking not found · `409` booking not completed, or already reviewed

---

## Status code summary

| Code | Meaning |
| --- | --- |
| `200` | Request succeeded |
| `201` | Resource created |
| `400` | Validation failed — missing field, bad enum, bad date, bad range |
| `401` | Missing, invalid or expired token; wrong credentials |
| `403` | Authenticated but not permitted — wrong role, or not your resource |
| `404` | Resource not found, or soft deleted |
| `409` | Conflict — duplicate, illegal state transition, booked slot |
| `500` | Unexpected server error |

---

## Deployment notes

1. Set `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `CLIENT_URL` in the host's environment.
2. Build: `npm install && npx prisma generate && npm run build`
3. Migrate: `npx prisma migrate deploy`
4. Start: `npm start`

Both JWT secrets and `DATABASE_URL` are **required** — the server refuses to boot if any of them is missing, rather than falling back to a hardcoded default. Change the placeholder secrets in `.env` before going live.

Tokens carry a `typ` claim (`access` / `refresh`), so a refresh token can never be replayed as an access token.
