"use client";

import { Input, Label, Select } from "@/components/ui/input";
import { hourPartsToWallClock, wallClockTo12HourParts } from "@/lib/utils";
import { epoch, formatInstant, localInput, possibleInstants } from "@/lib/timezone";
import { useDeviceZone } from "./local-time";

const pad = (value: number) => String(value).padStart(2, "0");


export function LocalDateTimeInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const zone = useDeviceZone();
  // Keep unresolved wall times for editing. They have no offset and fail epoch validation.
  const instant = epoch(value);
  const wall = !zone ? "" : Number.isFinite(instant) ? localInput(value, zone) : value;
  const current = wallClockTo12HourParts(wall);
  const choices = zone ? possibleInstants(wall, zone) : [];
  const update = (field: "date" | "hour" | "minute" | "meridiem", next: string) => {
    const merged = { ...current, [field]: next };
    if (!zone) return;
    const nextWall = hourPartsToWallClock(merged.date, merged.hour, merged.minute, merged.meridiem);
    if (nextWall === wall) return;
    const options = possibleInstants(nextWall, zone);
    onChange(options.length === 1 ? options[0] : nextWall);
  };

  return (
    <fieldset className="min-w-0" disabled={!zone}>
      <Label htmlFor={`${id}-date`}>{label}</Label>
      <Input
        id={`${id}-date`}
        type="date"
        required
        value={current.date}
        onChange={(event) => update("date", event.target.value)}
        className="mt-1"
      />
      <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2">
        <Select
          aria-label={`${label} hour`}
          value={current.hour}
          onChange={(event) => update("hour", event.target.value)}
        >
          {Array.from({ length: 12 }, (_, index) => pad(index + 1)).map((hour) => (
            <option key={hour} value={hour}>{hour}</option>
          ))}
        </Select>
        <Select
          aria-label={`${label} minute`}
          value={current.minute}
          onChange={(event) => update("minute", event.target.value)}
        >
          {Array.from({ length: 60 }, (_, minute) => pad(minute)).map((minute) => (
            <option key={minute} value={minute}>{minute}</option>
          ))}
        </Select>
        <Select
          aria-label={`${label} AM or PM`}
          value={current.meridiem}
          onChange={(event) => update("meridiem", event.target.value)}
        >
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </Select>
      </div>
      <p className="mt-1 text-xs text-arena-muted">{zone ?? "Detecting time zone..."}</p>
      {zone && wall && !choices.length && <p role="alert">This local time does not exist. Choose another time.</p>}
      {zone && choices.length > 1 && (
        <Select required aria-label={label+" daylight saving occurrence"}
          value={choices.find(c => Math.floor(instant/60000) === epoch(c)/60000) ?? ""}
          onChange={event => onChange(event.target.value || wall)}>
          <option value="">This time occurs twice. Choose one.</option>
          {choices.map(c => <option key={c} value={c}>{formatInstant(c,zone)}</option>)}
        </Select>
      )}
    </fieldset>
  );
}
