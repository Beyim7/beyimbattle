// Reuse bounded Intl state across rows without caching any timestamps.
let lastZone: { requested: string; resolved: string } | undefined;
let display: Intl.DateTimeFormat | undefined;
let displayZone: string | undefined;

export function validZone(zone?: string): string {
  if (!zone || zone === "UTC") return "UTC";
  if (lastZone?.requested === zone) return lastZone.resolved;
  try {
    const resolved = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    lastZone = { requested: zone, resolved };
    return resolved;
  } catch {
    return "UTC";
  }
}

export function deviceZone() {
  try {
    return validZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return "UTC";
  }
}

type Timestamp = string | Date | null | undefined;

// Never parse an offset-free form value as an instant in the server's timezone.
export function epoch(value: Timestamp) {
  if (value instanceof Date) return value.getTime();
  if (!value || !/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) return NaN;
  return Date.parse(value);
}

export function formatInstant(value: Timestamp, zone: string) {
  const ms = epoch(value);
  if (!Number.isFinite(ms)) return "TBD";
  const timeZone = validZone(zone);
  if (timeZone === "UTC") return new Date(ms).toISOString().slice(0,16).replace("T"," ") + " UTC";
  if (!display || displayZone !== timeZone) {
    display = new Intl.DateTimeFormat("en-GB", {
      timeZone, day:"numeric", month:"short", year:"numeric", hour:"2-digit",
      minute:"2-digit", hour12:true, timeZoneName:"shortOffset",
    });
    displayZone = timeZone;
  }
  return display.format(ms).replace(/\b(am|pm)\b/i, m => m.toUpperCase());
}

function wallFormatter(zone: string) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone:validZone(zone), year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23",
  });
  return (ms: number) => {
    const p = Object.fromEntries(fmt.formatToParts(ms).map(({type,value}) => [type,value]));
    return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
  };
}

export function localInput(value: Timestamp, zone: string) {
  const ms = epoch(value);
  return Number.isFinite(ms) ? wallFormatter(zone)(ms) : "";
}

// Test offsets on both sides of the local date. Only exact round trips count.
// A skipped minute has no candidates. A repeated minute requires a choice.
export function possibleInstants(wall: string, zone: string): string[] {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall)) return [];
  const nominal = Date.parse(wall+"Z");
  if (!Number.isFinite(nominal)) return [];
  const format = wallFormatter(zone);
  const candidates = new Set<number>();
  for (const hours of [-36, 0, 36]) {
    const sample = nominal + hours * 3600000;
    const offset = Date.parse(format(sample)+"Z") - sample;
    const instant = nominal - offset;
    if (format(instant) === wall) candidates.add(instant);
  }
  return [...candidates].sort((a,b)=>a-b).map(ms=>new Date(ms).toISOString());
}

export function defaultInstant(minutes: number) {
  return new Date((Math.floor(Date.now()/60000) + minutes)*60000).toISOString();
}

// The existing worker embeds the scheduled epoch in its deduplication key.
// Do not infer a date from the delivery time or from the reminder's HH:mm text.
export function notificationTime(n: {
  notification_type: string; room_match_id: string | null; room_event: string | null; message: string;
}) {
  if (n.notification_type === "match.reminder") {
    const match = /^reminder:([^:]+):(\d{1,11}(?:\.\d+)?)$/.exec(n.room_event ?? "");
    if (!match || match[1] !== n.room_match_id) return null;
    return { prefix:"Your match starts at ", instant:new Date(Number(match[2])*1000).toISOString(), suffix:". Check Player Hub." };
  }
  if (n.notification_type === "match.credentials") {
    const legacy = /^(Room credentials for .+ are scheduled for release at )(\d{4}-\d\d-\d\d) (\d\d:\d\d) PKT\.$/.exec(n.message);
    if (legacy) {
      const [instant] = possibleInstants(legacy[2]+"T"+legacy[3], "Asia/Karachi");
      if (instant) return { prefix:legacy[1], instant, suffix:"." };
    }
  }
  return null;
}
