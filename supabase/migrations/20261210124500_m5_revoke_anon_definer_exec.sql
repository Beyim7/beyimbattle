-- Migration 6: Revoke unintended anon/public EXECUTE on authenticated & trigger SECURITY DEFINER functions

revoke all on function public.sync_public_profile() from public, anon, authenticated;

revoke all on function public.current_user_is_super_admin() from public, anon;
grant execute on function public.current_user_is_super_admin() to authenticated;

revoke all on function public.super_admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.super_admin_set_user_role(uuid, text) to authenticated;

revoke all on function public.create_team(text, text, text) from public, anon;
grant execute on function public.create_team(text, text, text) to authenticated;

revoke all on function public.update_team_details(uuid, text, text, text) from public, anon;
grant execute on function public.update_team_details(uuid, text, text, text) to authenticated;

revoke all on function public.invite_team_member(uuid, text) from public, anon;
grant execute on function public.invite_team_member(uuid, text) to authenticated;

revoke all on function public.respond_team_invitation(uuid, boolean) from public, anon;
grant execute on function public.respond_team_invitation(uuid, boolean) to authenticated;

revoke all on function public.remove_team_member(uuid, uuid) from public, anon;
grant execute on function public.remove_team_member(uuid, uuid) to authenticated;

revoke all on function public.transfer_team_captain(uuid, uuid) from public, anon;
grant execute on function public.transfer_team_captain(uuid, uuid) to authenticated;

revoke all on function public.admin_review_withdrawal(uuid, text, text, text) from public, anon;
grant execute on function public.admin_review_withdrawal(uuid, text, text, text) to authenticated;

revoke all on function public.admin_distribute_prizes(uuid, jsonb) from public, anon;
grant execute on function public.admin_distribute_prizes(uuid, jsonb) to authenticated;

revoke all on function public.admin_adjust_wallet(uuid, bigint, text, text) from public, anon;
grant execute on function public.admin_adjust_wallet(uuid, bigint, text, text) to authenticated;

revoke all on function public.admin_save_match(uuid, uuid, integer, text, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.admin_save_match(uuid, uuid, integer, text, text, timestamptz, timestamptz, text) to authenticated;

revoke all on function public.admin_set_match_credentials(uuid, text, text, boolean) from public, anon;
grant execute on function public.admin_set_match_credentials(uuid, text, text, boolean) to authenticated;

revoke all on function public.admin_assign_match_participants(uuid) from public, anon;
grant execute on function public.admin_assign_match_participants(uuid) to authenticated;

revoke all on function public.get_match_room_credentials(uuid) from public, anon;
grant execute on function public.get_match_room_credentials(uuid) to authenticated;

revoke all on function public.recalculate_tournament_leaderboard(uuid) from public, anon;
grant execute on function public.recalculate_tournament_leaderboard(uuid) to authenticated;

revoke all on function public.admin_submit_match_results(uuid, jsonb, boolean) from public, anon;
grant execute on function public.admin_submit_match_results(uuid, jsonb, boolean) to authenticated;

revoke all on function public.admin_update_leaderboard_achievement(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_leaderboard_achievement(uuid, jsonb) to authenticated;

revoke all on function public.admin_update_platform_settings(jsonb) from public, anon;
grant execute on function public.admin_update_platform_settings(jsonb) to authenticated;

revoke all on function public.admin_broadcast_notification(text, text, text, uuid) from public, anon;
grant execute on function public.admin_broadcast_notification(text, text, text, uuid) to authenticated;

revoke all on function public.admin_get_dashboard_stats() from public, anon;
grant execute on function public.admin_get_dashboard_stats() to authenticated;
