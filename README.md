<<<<<<< HEAD
# BEYIM BATTLE ZONE — Pakistan PUBG Mobile Esports Platform

> **PAKISTAN · PUBG MOBILE ESPORTS**  
> **DROP IN. RISE UP.**  
> *Find your lobby. Bring your squad. Earn your place.*  
> **SOLO · DUO · SQUAD · ISLAMABAD, PAKISTAN**

Complete full-stack PUBG Mobile tournament platform built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Prisma ORM**, and **Supabase** (PostgreSQL, Auth, TOTP MFA, Storage, Row Level Security, Database RPCs, and Realtime).

**Infrastructure Policy:** Supabase only for cloud backend services. **No Vercel** dependencies or deployment configs. Runs locally on Windows with Node.js.

---

## Key Features

- **Public Esports Website:** Home, Tournaments (search/filter/pagination), Tournament Details, Leaderboard (filter by tournament/mode/season), Teams Directory, Player Profiles, Rules, About Us, Contact, Login, Register, Forgot Password, Reset Password, Privacy Policy, Terms & Conditions.
- **Supabase Authentication & Admin MFA:** Email registration + verification, password recovery, Google OAuth, provisional OAuth username onboarding (`/onboarding`), and mandatory **TOTP MFA (AAL2)** enforcement for Admins and Super Admins (`/admin/mfa`).
- **Player Dashboard (`/dashboard`):** Profile & PUBG UID management, private avatar storage with signed URLs, Solo/Duo/Squad team management & invitations, PKR wallet (1 Coin = 1 PKR), Easypaisa/JazzCash manual deposit receipts, withdrawal requests with balance reservation, time-gated Room ID/Password reveal, real-time notifications, and support tickets.
- **Financial & Security Controls:** Integer-only PKR balances, append-only immutable `wallet_transactions` ledger, atomic PostgreSQL `SECURITY DEFINER` RPCs with `FOR UPDATE` row locking, duplicate transaction reference prevention, magic-byte file upload validation, private `payment-receipts` storage, and full audit logging.
- **Admin Command Center (`/admin`):** Overview KPIs, Tournament management + prize distribution + atomic cancellation refunds, Registration approval/rejection, Match scheduling + Room ID/Password release + verified score submission, Leaderboard recalculation & achievements, Deposits/Withdrawals review with signed receipt URLs & payout references, Manual ledger adjustments, User & Team governance, Broadcast announcements & support tickets, Financial/Tournament reports, Payment & Website settings, and Audit/MFA device management.

---

## Windows Installation Guide

### Prerequisites

- **Node.js** `v20+` (verified on `v24.21.0`)
- **npm** (`v10+`)

> **Windows PowerShell note:** If PowerShell blocks `npm.ps1` due to execution policy, run npm commands via `npm.cmd` or inside Command Prompt (`cmd.exe`).

### 1. Install Dependencies

```cmd
cd /d s:\BeyimBattleZone
npm.cmd install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project values (from **Supabase Dashboard → Project Settings → API**):

```cmd
copy .env.example .env.local
```

Required keys in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://pldekzlyoqceifuuksyf.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
SUPABASE_SECRET_KEY=your_secret_key
NEXT_PUBLIC_SITE_URL=http://localhost:3000
DATABASE_URL=postgresql://postgres:your_db_password@db.pldekzlyoqceifuuksyf.supabase.co:5432/postgres
```

> Never commit `.env.local` or expose `SUPABASE_SECRET_KEY` in client-side code.

---

## Database Setup & Migrations

This application reuses Supabase project **BEYIM BATTLE ZONE V2** (`pldekzlyoqceifuuksyf`).

Version-controlled SQL migrations are stored in `supabase/migrations/`:

- `20261210120000_m5_storage_and_public_directory.sql` — Storage buckets (`tournament-banners`, `team-logos`), storage RLS policies, `public_profiles` sync trigger, and `get_tournament_participants` RPC.
- `20261210121000_m5_team_invitations_and_rpcs.sql` — `team_invitations` table and atomic team management RPCs.
- `20261210122000_m5_paid_tournaments_wallet_and_prizes.sql` — Paid tournament registration, atomic entry refunds, prize payouts, withdrawal payout references, and Super Admin role RPC.
- `20261210123000_m5_matches_credentials_results_leaderboard.sql` — `matches`, isolated `match_credentials`, `match_participants`, `match_results`, `leaderboard_entries`, and time-gated Room ID/Password reveal RPC.
- `20261210124000_m5_platform_settings_and_support.sql` — `platform_settings`, `contact_messages`, notifications broadcast, and admin dashboard stats RPC.
- `20261210124500_m5_revoke_anon_definer_exec.sql` — Hardens `EXECUTE` permissions on `SECURITY DEFINER` RPCs.
- `20261210125000_m5_contact_rpc.sql` — Safe `submit_contact_message` RPC.

If applying migrations to a fresh Supabase project, run them in chronological order via the Supabase SQL Editor or Supabase CLI (`supabase db push`).

### Provisioning the First Super Admin (Owner-Controlled)

Users cannot self-assign `admin` or `super_admin` roles. To promote your owner account via the **Supabase SQL Editor** (runs with service privileges):

```sql
select public.provision_user_role('YOUR_USER_UUID', 'super_admin');
```

On first visit to `/admin`, the admin will be routed to `/admin/mfa` to enroll a primary TOTP authenticator device (and optionally a backup device) before accessing `/admin`.

### Optional: Prisma Client & Seeding

Generate the Prisma client:

```cmd
npm.cmd run db:generate
```

Seed sample tournaments & matches (requires `SUPABASE_SECRET_KEY` in `.env.local` and at least one existing user profile):

```cmd
npm.cmd run db:seed
```

---

## Local Development & Production Commands (Windows)

```cmd
:: Start development server (http://localhost:3000)
npm.cmd run dev

:: TypeScript typecheck
npm.cmd run typecheck

:: Build production bundle locally
npm.cmd run build

:: Start local production server
npm.cmd run start
```
=======
# beyimbattle
>>>>>>> e3185ba34efc1c03f12263666ee6d4008dec39c0
