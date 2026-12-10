import { z } from "zod";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, "Username must be 3-24 lowercase letters, numbers, or underscores.");

export const pubgUidSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{5,24}$/, "PUBG UID must be 5-24 alphanumeric characters, dashes, or underscores.");

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1, "Full name is required").max(80).optional().or(z.literal("")),
  pubg_player_name: z.string().trim().min(2, "In-game name must be 2-32 characters").max(32),
  pubg_uid: pubgUidSchema,
  bio: z.string().trim().max(300, "Bio must be 300 characters or fewer").optional().or(z.literal("")),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(3, "Team name must be 3-48 characters").max(48),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const inviteMemberSchema = z.object({
  team_id: z.string().uuid(),
  target_username: usernameSchema,
});

export const depositRequestSchema = z.object({
  amount: z.coerce.number().int().positive("Enter a valid PKR integer amount"),
  payment_method: z.enum(["easypaisa", "jazzcash"]),
  sender_reference: z.string().trim().min(3, "Enter sender account name or number").max(120),
  transaction_reference: z.string().trim().min(4, "Transaction ID must be at least 4 characters").max(120),
});

export const withdrawalRequestSchema = z.object({
  amount: z.coerce.number().int().positive("Enter a valid PKR integer amount"),
  payment_method: z.enum(["easypaisa", "jazzcash"]),
  recipient_details: z.string().trim().min(4, "Provide Easypaisa/JazzCash account title & number").max(240),
});

export const tournamentSaveSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(140),
  description: z.string().trim().min(1).max(10000),
  tournament_type: z.enum(["solo", "duo", "squad"]),
  entry_fee: z.coerce.number().int().min(0).max(1000000),
  prize_pool: z.coerce.number().int().min(0).max(50000000),
  total_slots: z.coerce.number().int().min(1).max(10000),
  map_name: z.string().trim().min(2).max(48),
  match_type: z.enum(["TPP", "FPP"]),
  registration_opens_at: z.string().min(1),
  registration_closes_at: z.string().min(1),
  tournament_starts_at: z.string().min(1),
  status: z.enum([
    "draft",
    "published",
    "registration_open",
    "registration_closed",
    "ongoing",
    "completed",
    "cancelled",
  ]),
  registration_status: z.enum(["open", "closed"]),
  manual_review: z.boolean().default(false),
  banner_url: z.string().trim().max(512).optional().or(z.literal("")),
  rules: z.string().max(12000).default(""),
  season: z.string().trim().min(1).max(40).default("Season 1"),
  is_featured: z.boolean().default(false),
  prize_distribution: z
    .array(
      z.object({
        rank: z.string().trim().min(1).max(40),
        amount: z.coerce.number().int().min(0),
      })
    )
    .default([]),
});

export const matchSaveSchema = z.object({
  match_id: z.string().uuid().nullable().optional(),
  tournament_id: z.string().uuid(),
  match_number: z.coerce.number().int().min(1),
  title: z.string().trim().min(2).max(120),
  map_name: z.string().trim().min(2).max(48),
  scheduled_at: z.string().min(1),
  credentials_release_at: z.string().min(1),
  status: z.enum(["scheduled", "live", "completed", "cancelled"]).default("scheduled"),
});

export const contactMessageSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  subject: z.string().trim().min(3, "Subject is required").max(160),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(4000),
});
