// Keep the database order within each roster, invite and registration list.
export function byTeam<T extends { team_id: string | null }>(rows: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    if (row.team_id === null) continue;
    const group = groups.get(row.team_id);
    if (group) group.push(row);
    else groups.set(row.team_id, [row]);
  }
  return groups;
}
