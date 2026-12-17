"use client";

import { Input, Label, Select } from "@/components/ui/input";
import { pkt12HourPartsToWallClock, pktWallClockTo12HourParts } from "@/lib/utils";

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
  const current = pktWallClockTo12HourParts(value);
  const update = (field: "date" | "hour" | "minute" | "meridiem", next: string) => {
    const merged = { ...current, [field]: next };
    onChange(pkt12HourPartsToWallClock(merged.date, merged.hour, merged.minute, merged.meridiem));
  };

  return (
    <fieldset className="min-w-0">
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
      <p className="mt-1 text-[11px] text-arena-muted">Pakistan Standard Time · UTC+05:00</p>
    </fieldset>
  );
}
