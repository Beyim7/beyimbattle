export function failed(operation: string, error?: { code?: string } | null) {
  if (!error) return false;
  console.error("Database request failed", operation, error.code || "unavailable");
  return true;
}

export function requestError(error: { code?: string }) {
  failed("application operation", error);
  switch (error.code) {
    case "23505": return "This entry already exists. Refresh before trying again.";
    case "42501": return "Access denied. If you should have access, contact support.";
    case "55000": return "This action is locked in the current state.";
    case "22023": return "Check the values you entered and try again.";
    case "PGRST301": return "Your session has expired. Sign in again.";
    default: return "Request failed. Check the latest records before retrying.";
  }
}
