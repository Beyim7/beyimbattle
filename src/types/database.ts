export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type ResultReview = {
  token: string | null
  name: string
  published: boolean
  preview: {
    name: string
    mode: string
    completed: string | null
    rows: { username: string; position: number; kills: number | null; coins: number }[]
  }
}
export type SingleStandings = {
  matches: { key: string; name: string; mode: string }[]
  more: boolean
  rows: { match: string; name: string; mode: string; completed: string | null; username: string; position: number; rank: number; kills: number | null; coins: number; total: string }[]
}
export type OperationsOverview = {
  stats: Record<"total_users" | "active_players" | "total_tournaments" | "upcoming_tournaments" | "live_tournaments" | "total_deposits_pkr" | "pending_deposits" | "pending_withdrawals", number>
  players: number
  active: number
  matches: Record<"total" | "upcoming" | "completed" | "live", number>
  tournament_prizes: string
  single_prizes: string
  net: string
  reviews: number
  payouts: number
  activity: { at: string; kind: string; subject: string | null }[]
}

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      // Admin clients can only select these rows. Receipt writes use admin_inbox_mark.
      admin_inbox_events: {
        Row: {
          id: string
          kind: string
          source_id: string
          section: string
          stage: string
          pending: boolean
          happened_at: string
          revision: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      admin_inbox_receipts: {
        Row: {
          id: string
          admin_id: string
          event_id: string
          revision: string
          archived: boolean
        }
        Insert: never
        Update: never
        Relationships: [{
          foreignKeyName: "admin_inbox_receipts_event_id_fkey"
          columns: ["event_id"]
          isOneToOne: false
          referencedRelation: "admin_inbox_events"
          referencedColumns: ["id"]
        }]
      }
      admin_mfa_audit_events: {
        Row: {
          actor_id: string
          created_at: string
          event: string
          id: string
          operation_id: string | null
          result: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          event: string
          id?: string
          operation_id?: string | null
          result?: string | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          event?: string
          id?: string
          operation_id?: string | null
          result?: string | null
        }
        Relationships: []
      }
      admin_mfa_operation_leases: {
        Row: {
          actor_id: string
          generation: number
          lease_expires_at: string | null
          operation_id: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          generation?: number
          lease_expires_at?: string | null
          operation_id?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          actor_id?: string
          generation?: number
          lease_expires_at?: string | null
          operation_id?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      admin_mfa_operations: {
        Row: {
          actor_id: string
          baseline_factor_ids: string[]
          created_at: string
          factor_id: string | null
          generation: number
          lease_expires_at: string
          operation_id: string
          operation_kind: string
          result_note: string | null
          started_audit_written: boolean
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          baseline_factor_ids?: string[]
          created_at?: string
          factor_id?: string | null
          generation: number
          lease_expires_at: string
          operation_id: string
          operation_kind: string
          result_note?: string | null
          started_audit_written?: boolean
          state: string
          updated_at?: string
        }
        Update: {
          actor_id?: string
          baseline_factor_ids?: string[]
          created_at?: string
          factor_id?: string | null
          generation?: number
          lease_expires_at?: string
          operation_id?: string
          operation_kind?: string
          result_note?: string | null
          started_audit_written?: boolean
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          metadata: NonNullable<Json>
          target_id: string | null
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          target_id?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          target_id?: string | null
          target_type?: string
        }
        Relationships: []
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          status: string
          subject: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          status?: string
          subject: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          status?: string
          subject?: string
          user_id?: string | null
        }
        Relationships: []
      }
      deposit_requests: {
        Row: {
          admin_note: string | null
          amount: number
          created_at: string
          id: string
          payment_method: string
          receipt_path: string
          reviewed_at: string | null
          reviewed_by: string | null
          sender_account_reference: string | null
          status: string
          transaction_reference: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount: number
          created_at?: string
          id?: string
          payment_method: string
          receipt_path: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_account_reference?: string | null
          status?: string
          transaction_reference?: string | null
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          created_at?: string
          id?: string
          payment_method?: string
          receipt_path?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sender_account_reference?: string | null
          status?: string
          transaction_reference?: string | null
          user_id?: string
        }
        Relationships: []
      }
      leaderboard_entries: {
        Row: {
          achievements: NonNullable<Json>
          display_name: string
          entity_type: string
          id: string
          kills: number
          matches_played: number
          mode: string
          placement_points: number
          season: string
          team_id: string | null
          total_points: number
          tournament_id: string
          updated_at: string
          user_id: string | null
          wins: number
        }
        ComputedFields: never
        Insert: {
          achievements?: NonNullable<Json>
          display_name: string
          entity_type: string
          id?: string
          kills?: number
          matches_played?: number
          mode: string
          placement_points?: number
          season?: string
          team_id?: string | null
          total_points?: number
          tournament_id: string
          updated_at?: string
          user_id?: string | null
          wins?: number
        }
        Update: {
          achievements?: NonNullable<Json>
          display_name?: string
          entity_type?: string
          id?: string
          kills?: number
          matches_played?: number
          mode?: string
          placement_points?: number
          season?: string
          team_id?: string | null
          total_points?: number
          tournament_id?: string
          updated_at?: string
          user_id?: string | null
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_entries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaderboard_entries_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      match_credentials: {
        Row: {
          publication: string
          event_id: string
          notified: boolean
          is_update: boolean
          match_id: string
          room_id: string
          room_password: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          publication?: string
          event_id?: string
          notified?: boolean
          is_update?: boolean
          match_id: string
          room_id: string
          room_password: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          publication?: string
          event_id?: string
          notified?: boolean
          is_update?: boolean
          match_id?: string
          room_id?: string
          room_password?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_credentials_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_participants: {
        Row: {
          created_at: string
          id: string
          match_id: string
          registration_id: string
          slot_number: number
          team_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          registration_id: string
          slot_number: number
          team_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          registration_id?: string
          slot_number?: number
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_participants_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_participants_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_participants_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_results: {
        Row: {
          created_at: string
          id: string
          is_verified: boolean
          kill_points: number
          kills: number
          match_id: string
          placement: number
          placement_points: number
          registration_id: string
          team_id: string | null
          total_points: number
          user_id: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_verified?: boolean
          kill_points?: number
          kills?: number
          match_id: string
          placement: number
          placement_points?: number
          registration_id: string
          team_id?: string | null
          total_points?: number
          user_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_verified?: boolean
          kill_points?: number
          kills?: number
          match_id?: string
          placement?: number
          placement_points?: number
          registration_id?: string
          team_id?: string | null
          total_points?: number
          user_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_results_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_results_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "tournament_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_results_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          room_version: string
          reminder_enabled: boolean
          room_retry_after: string | null
          reminded_for: string | null
          created_at: string
          credentials_release_at: string
          id: string
          map_name: string
          match_number: number
          scheduled_at: string
          status: string
          title: string
          tournament_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          room_version?: string
          reminder_enabled?: boolean
          room_retry_after?: string | null
          reminded_for?: string | null
          created_at?: string
          credentials_release_at: string
          id?: string
          map_name: string
          match_number: number
          scheduled_at: string
          status?: string
          title: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          room_version?: string
          reminder_enabled?: boolean
          room_retry_after?: string | null
          reminded_for?: string | null
          created_at?: string
          credentials_release_at?: string
          id?: string
          map_name?: string
          match_number?: number
          scheduled_at?: string
          status?: string
          title?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          room_match_id: string | null
          room_event: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          notification_type: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          room_match_id?: string | null
          room_event?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          notification_type?: string
          title: string
          user_id: string
        }
        Update: {
          room_match_id?: string | null
          room_event?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          notification_type?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_settings: {
        Row: {
          deposits_enabled: boolean
          easypaisa_account: string | null
          easypaisa_title: string | null
          id: boolean
          jazzcash_account: string | null
          jazzcash_title: string | null
          max_deposit: number
          max_withdrawal: number
          min_deposit: number
          min_withdrawal: number
          updated_at: string
          updated_by: string | null
          withdrawals_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          deposits_enabled?: boolean
          easypaisa_account?: string | null
          easypaisa_title?: string | null
          id?: boolean
          jazzcash_account?: string | null
          jazzcash_title?: string | null
          max_deposit?: number
          max_withdrawal?: number
          min_deposit?: number
          min_withdrawal?: number
          updated_at?: string
          updated_by?: string | null
          withdrawals_enabled?: boolean
        }
        Update: {
          deposits_enabled?: boolean
          easypaisa_account?: string | null
          easypaisa_title?: string | null
          id?: boolean
          jazzcash_account?: string | null
          jazzcash_title?: string | null
          max_deposit?: number
          max_withdrawal?: number
          min_deposit?: number
          min_withdrawal?: number
          updated_at?: string
          updated_by?: string | null
          withdrawals_enabled?: boolean
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          default_rules: string
          discord_url: string | null
          featured_announcement: string | null
          id: boolean
          location_label: string
          maintenance_mode: boolean
          site_name: string
          support_email: string
          support_phone: string
          tagline: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          default_rules?: string
          discord_url?: string | null
          featured_announcement?: string | null
          id?: boolean
          location_label?: string
          maintenance_mode?: boolean
          site_name?: string
          support_email?: string
          support_phone?: string
          tagline?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          default_rules?: string
          discord_url?: string | null
          featured_announcement?: string | null
          id?: boolean
          location_label?: string
          maintenance_mode?: boolean
          site_name?: string
          support_email?: string
          support_phone?: string
          tagline?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          full_name: string | null
          id: string
          profile_complete: boolean
          pubg_player_name: string | null
          pubg_uid: string | null
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          profile_complete?: boolean
          pubg_player_name?: string | null
          pubg_uid?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          profile_complete?: boolean
          pubg_player_name?: string | null
          pubg_uid?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      public_profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string
          id: string
          pubg_player_name: string | null
          pubg_uid: string | null
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          id: string
          pubg_player_name?: string | null
          pubg_uid?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          id?: string
          pubg_player_name?: string | null
          pubg_uid?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          created_at: string
          description: string
          id: string
          priority: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          priority?: string
          status?: string
          subject: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          priority?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      team_invitations: {
        Row: {
          created_at: string
          id: string
          invitee_id: string
          inviter_id: string
          responded_at: string | null
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invitee_id: string
          inviter_id: string
          responded_at?: string | null
          status?: string
          team_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invitee_id?: string
          inviter_id?: string
          responded_at?: string | null
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          id: string
          joined_at: string
          member_role: string
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          member_role?: string
          team_id: string
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          member_role?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          description: string | null
          id: string
          leader_id: string
          logo_url: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          leader_id: string
          logo_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          leader_id?: string
          logo_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      tournament_registration_roster_snapshots: {
        Row: { attempt_number: number; captain_user_id: string; captured_at: string; id: string; registration_id: string; team_id: string | null; tournament_id: string }
        Insert: { attempt_number: number; captain_user_id: string; captured_at?: string; id?: string; registration_id: string; team_id?: string | null; tournament_id: string }
        Update: { attempt_number?: number; captain_user_id?: string; captured_at?: string; id?: string; registration_id?: string; team_id?: string | null; tournament_id?: string }
        Relationships: []
      }
      tournament_registration_roster_snapshot_members: {
        Row: { captured_at: string; roster_role: string; snapshot_id: string; source_joined_at: string | null; user_id: string }
        Insert: { captured_at?: string; roster_role: string; snapshot_id: string; source_joined_at?: string | null; user_id: string }
        Update: { captured_at?: string; roster_role?: string; snapshot_id?: string; source_joined_at?: string | null; user_id?: string }
        Relationships: []
      }
      tournament_manual_coin_credits: {
        Row: { amount: number; created_at: string; created_by: string; id: string; recipient_user_id: string; registration_id: string; status: string; tournament_id: string; wallet_transaction_id: string }
        Insert: { amount: number; created_at?: string; created_by: string; id?: string; recipient_user_id: string; registration_id: string; status?: string; tournament_id: string; wallet_transaction_id: string }
        Update: { amount?: number; created_at?: string; created_by?: string; id?: string; recipient_user_id?: string; registration_id?: string; status?: string; tournament_id?: string; wallet_transaction_id?: string }
        Relationships: []
      }
      tournament_registrations: {
        Row: {
          id: string
          paid_amount: number
          registered_at: string
          registration_status: string
          reserved_slots: number
          slot_number: number | null
          team_id: string | null
          tournament_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          paid_amount?: number
          registered_at?: string
          registration_status?: string
          reserved_slots: number
          slot_number?: number | null
          team_id?: string | null
          tournament_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          paid_amount?: number
          registered_at?: string
          registration_status?: string
          reserved_slots?: number
          slot_number?: number | null
          team_id?: string | null
          tournament_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_registrations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_registrations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          banner_url: string | null
          created_at: string
          created_by: string
          currency: string
          description: string
          entry_fee: number
          game: string
          id: string
          is_featured: boolean
          manual_review: boolean
          map_name: string
          match_type: string
          prize_distribution: NonNullable<Json>
          prize_pool: number
          registered_slots: number
          registration_closes_at: string
          registration_opens_at: string
          registration_status: string
          rules: string
          scoring_rules: NonNullable<Json>
          season: string
          slug: string
          status: string
          title: string
          total_slots: number
          tournament_starts_at: string
          tournament_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          banner_url?: string | null
          created_at?: string
          created_by: string
          currency?: string
          description: string
          entry_fee?: number
          game?: string
          id?: string
          is_featured?: boolean
          manual_review?: boolean
          map_name: string
          match_type: string
          prize_distribution?: NonNullable<Json>
          prize_pool?: number
          registered_slots?: number
          registration_closes_at: string
          registration_opens_at: string
          registration_status?: string
          rules?: string
          scoring_rules?: NonNullable<Json>
          season?: string
          slug: string
          status?: string
          title: string
          total_slots: number
          tournament_starts_at: string
          tournament_type: string
          updated_at?: string
        }
        Update: {
          banner_url?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          entry_fee?: number
          game?: string
          id?: string
          is_featured?: boolean
          manual_review?: boolean
          map_name?: string
          match_type?: string
          prize_distribution?: NonNullable<Json>
          prize_pool?: number
          registered_slots?: number
          registration_closes_at?: string
          registration_opens_at?: string
          registration_status?: string
          rules?: string
          scoring_rules?: NonNullable<Json>
          season?: string
          slug?: string
          status?: string
          title?: string
          total_slots?: number
          tournament_starts_at?: string
          tournament_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          balance_after: number
          balance_before: number
          created_at: string
          description: string
          id: string
          processed_at: string | null
          processed_by: string | null
          reference: string
          status: string
          transaction_type: string
          user_id: string
          wallet_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          balance_before: number
          created_at?: string
          description?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          reference: string
          status: string
          transaction_type: string
          user_id: string
          wallet_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          balance_before?: number
          created_at?: string
          description?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          reference?: string
          status?: string
          transaction_type?: string
          user_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance: number
          created_at: string
          id: string
          reserved_balance: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          reserved_balance?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          reserved_balance?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      withdrawal_requests: {
        Row: {
          admin_note: string | null
          amount: number
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          payment_method: string
          payout_reference: string | null
          recipient_account_details: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          payment_method: string
          payout_reference?: string | null
          recipient_account_details: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          payment_method?: string
          payout_reference?: string | null
          recipient_account_details?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      // Proposed views in deliverables/public-schedule-review.sql
      public_match_schedule: {
        Row: Omit<Database["public"]["Tables"]["matches"]["Row"], "created_at" | "updated_at"> & { tournament_title: string; tournament_slug: string }
        Relationships: []
      }
      public_team_count: { Row: { team_count: number }; Relationships: [] }
    }
    Functions: {
      single_match_standings: {
        Args: { p_match?: string; p_mode?: string; p_search?: string; p_page?: number }
        Returns: SingleStandings
      }
      admin_operations_overview: { Args: Record<never, never>; Returns: OperationsOverview }
      single_match_result_review: {
        Args: { p_event: string; p_revision: number; p_action: string; p_data: Json }
        Returns: ResultReview
      }
      single_match_listing_review: {
        Args: { p_event: string; p_revision: number; p_action: string; p_data: Json }
        Returns: undefined
      }
      single_match_upcoming: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          id: string; title: string; mode: "Solo" | "Duo" | "Squad"; map: string
          starts: string; deadline: string; status: "Upcoming" | "Registration Closed"
          capacity: number; used: number; confirmed: number; fee: number; prizes: string
        }[]
      }
      single_match_list: {
        Args: { p_admin: boolean; p_history: boolean; p_offset: number; p_detail?: string }
        Returns: Json
      }
      single_match_join: {
        Args: { p_event: string; p_team?: string; p_revision: number }
        Returns: undefined
      }
      single_match_room: { Args: { p_event: string; p_revision: number; p_check?: boolean }; Returns: Json }
      single_match_withdraw: { Args: { p_event: string; p_entry: string }; Returns: undefined }
      single_match_report: { Args: Record<never, never>; Returns: Json }
      single_match_manage: {
        Args: { p_event: string | null; p_action: string; p_revision: number; p_data: Json }
        Returns: string
      }
      admin_player_notice: {
        Args: { p_username: string; p_request?: string; p_binding?: string; p_title?: string; p_message?: string; p_page?: string }
        Returns: Json
      }
      manual_notice_destination: {
        Args: { p_job: string; p_user: string; p_session: string }
        Returns: string | null
      }
      player_push_manage: {
        Args: { uid: string; sid: string; action: string; device: Json }
        Returns: Json
      }
      player_push_batch: { Args: { nonce: string; issued: number }; Returns: Json }
      player_push_authorize: { Args: { job: string; ticket: string }; Returns: Json }
      player_push_finish: {
        Args: { job: string; ticket: string; outcome: string; wait_seconds: number }
        Returns: string
      }
      admin_inbox_snapshot: {
        Args: { p_section?: string; p_view?: string; p_page?: number }
        Returns: Json
      }
      admin_inbox_mark: {
        Args: { p_action: string; p_id?: string; p_revision?: string }
        Returns: undefined
      }
      acquire_admin_mfa_operation: {
        Args: {
          p_actor_id: string
          p_kind: string
          p_lease_seconds?: number
          p_operation_id: string
        }
        Returns: {
          acquired: boolean
          active_operation_id: string
          generation: number
          state: string
        }[]
      }
      admin_adjust_wallet: {
        Args: {
          p_amount: number
          p_direction: string
          p_reason: string
          p_target_user_id: string
        }
        Returns: undefined
      }
      admin_assign_match_participants: {
        Args: { p_match_id: string }
        Returns: number
      }
      admin_broadcast_notification: {
        Args: {
          p_message: string
          p_target_user_id?: string
          p_title: string
          p_type?: string
        }
        Returns: number
      }
      admin_cancel_tournament: { Args: { p_id: string }; Returns: undefined }
      prize_leaderboard: {
        Args: { p_tournament?: string; p_season?: string; p_search?: string; p_limit?: number }
        Returns: { entries: PrizeStanding[]; mine: PrizeStanding | null }
      }
      total_prize_distributed: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      admin_distribute_prizes: {
        Args: { p_payouts: Json; p_tournament_id: string }
        Returns: undefined
      }
      admin_get_dashboard_stats: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_get_payment_settings: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_approve_deposit_receipt: {
        Args: { p_id: string; p_reference: string; p_note?: string }
        Returns: undefined
      }
      admin_reject_deposit: {
        Args: { p_id: string; p_note?: string }
        Returns: undefined
      }
      admin_review_withdrawal: {
        Args: {
          p_action: string
          p_id: string
          p_note?: string
          p_payout_reference?: string
        }
        Returns: undefined
      }
      admin_save_match: {
        Args: {
          p_credentials_release_at: string
          p_map_name: string
          p_match_id: string
          p_match_number: number
          p_scheduled_at: string
          p_status?: string
          p_title: string
          p_tournament_id: string
        }
        Returns: string
      }
      admin_add_tournament_coins: {
        Args: { p_amount: number; p_recipient_user_id: string; p_registration_id: string; p_tournament_id: string }
        Returns: Json
      }
      admin_save_tournament: {
        Args: { p_data: Json; p_id: string | null }
        Returns: string
      }
      admin_manage_room: {
        Args: {
          p_match_id: string
          p_action: "inspect" | "publish" | "schedule" | "draft" | "revoke" | "reminder"
          p_version?: string
          p_room_id?: string
          p_password?: string
          p_release?: string
          p_reminder?: boolean
        }
        Returns: {
          version: string
          state: "Unavailable" | "Not configured" | "Draft" | "Scheduled" | "Published" | "Revoked"
          release_at: string
          reminder: boolean
          room_id: string | null
          room_password: string | null
        }[]
      }
      admin_set_match_credentials: {
        Args: {
          p_match_id: string
          p_notify?: boolean
          p_room_id: string
          p_room_password: string
        }
        Returns: undefined
      }
      admin_set_registration: {
        Args: { p_registration_id: string; p_status: string }
        Returns: undefined
      }
      admin_submit_match_results: {
        Args: { p_match_id: string; p_publish?: boolean; p_results: Json }
        Returns: undefined
      }
      admin_update_leaderboard_achievement: {
        Args: { p_achievements: Json; p_entry_id: string }
        Returns: undefined
      }
      admin_update_payment_settings: {
        Args: { p_data: Json }
        Returns: undefined
      }
      admin_update_platform_settings: {
        Args: { p_data: Json }
        Returns: undefined
      }
      cancel_tournament_registration: {
        Args: { p_registration_id: string }
        Returns: undefined
      }
      complete_own_profile_username: {
        Args: { requested_username: string }
        Returns: undefined
      }
      create_team: {
        Args: { p_description?: string; p_logo_url?: string; p_name: string }
        Returns: string
      }
      current_user_is_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      current_user_is_staff: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      current_user_is_super_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      current_user_is_team_member: {
        Args: { target_team_id: string }
        Returns: boolean
      }
      get_admin_mfa_operation: {
        Args: { p_actor_id: string }
        Returns: {
          baseline_factor_ids: string[]
          factor_id: string
          generation: number
          lease_expires_at: string
          operation_id: string
          operation_kind: string
          result_note: string
          started_audit_written: boolean
          state: string
        }[]
      }
      my_room_tournaments: {
        Args: Record<PropertyKey, never>
        Returns: { tournament_id: string }[]
      }
      get_match_room_credentials: {
        Args: { p_match_id: string }
        Returns: {
          match_id: string
          release_at: string
          released: boolean
          room_id: string | null
          room_password: string | null
        }[]
      }
      get_payment_instructions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_tournament_participants: {
        Args: { p_tournament_id: string }
        Returns: {
          pubg_player_name: string
          registered_at: string
          registration_id: string
          registration_status: string
          reserved_slots: number
          team_id: string
          team_logo_url: string
          team_name: string
          user_id: string
          username: string
        }[]
      }
      invite_team_member: {
        Args: { p_target_username: string; p_team_id: string }
        Returns: string
      }
      provision_user_role: {
        Args: { target_role: string; target_user_id: string }
        Returns: undefined
      }
      recalculate_tournament_leaderboard: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      admin_assign_tournament_slot: {
        Args: { p_registration_id: string; p_slot_number: number }
        Returns: undefined
      }
      admin_release_tournament_slot: {
        Args: { p_registration_id: string; p_tournament_id: string }
        Returns: undefined
      }
      get_tournament_slot_availability: {
        Args: { p_tournament_id: string }
        Returns: { is_available: boolean; slot_number: number }[]
      }
      register_tournament_with_slot: {
        Args: { p_slot_number: number; p_team_id?: string; p_tournament_id: string }
        Returns: {
          id: string; paid_amount: number; registered_at: string; registration_status: string;
          reserved_slots: number; slot_number: number | null; team_id: string | null;
          tournament_id: string; updated_at: string; user_id: string;
        }
      }
      register_tournament: {
        Args: { p_team_id?: string; p_tournament_id: string }
        Returns: {
          id: string
          paid_amount: number
          registered_at: string
          registration_status: string
          reserved_slots: number
          slot_number: number | null
          team_id: string | null
          tournament_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tournament_registrations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_team_member: {
        Args: { p_member_user_id: string; p_team_id: string }
        Returns: undefined
      }
      respond_team_invitation: {
        Args: { p_accept: boolean; p_invitation_id: string }
        Returns: undefined
      }
      submit_contact_message: {
        Args: {
          p_email: string
          p_message: string
          p_name: string
          p_subject: string
        }
        Returns: string
      }
      super_admin_set_user_role: {
        Args: { p_role: string; p_target_user_id: string }
        Returns: undefined
      }
      transfer_team_captain: {
        Args: { p_new_leader_id: string; p_team_id: string }
        Returns: undefined
      }
      update_admin_mfa_operation: {
        Args: {
          p_action: string
          p_actor_id: string
          p_baseline?: string[]
          p_factor_id?: string
          p_generation: number
          p_lease_seconds?: number
          p_note?: string
          p_operation_id: string
        }
        Returns: string
      }
      update_team_details: {
        Args: {
          p_description?: string
          p_logo_url?: string
          p_name: string
          p_team_id: string
        }
        Returns: undefined
      }
      wallet_create_deposit: {
        Args: {
          p_amount: number
          p_method: string
          p_receipt_path: string
          p_sender_reference: string
          p_transaction_reference?: string
        }
        Returns: string
      }
      wallet_create_withdrawal: {
        Args: {
          p_amount: number
          p_method: string
          p_recipient_details: string
        }
        Returns: string
      }
      wallet_ensure: { Args: Record<PropertyKey, never>; Returns: string }
      write_admin_mfa_audit_event: {
        Args: {
          p_actor_id: string
          p_event: string
          p_operation_id?: string
          p_result?: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

export type PrizeStanding = { username: string; rank: number | null; tournaments_won: number; coins: string };
