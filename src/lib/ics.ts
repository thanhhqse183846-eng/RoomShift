export interface IcsSessionItem {
  id: string;
  start_time: string;
  end_time: string;
  class_code: string;
  class_name: string;
  room_code: string;
  building: string;
  floor: string;
  campus_name: string;
  lecturer_name?: string;
}

/** Escapes special characters for RFC 5545 TEXT property values. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Formats an ISO timestamp or Date as UTC RFC 5545 YYYYMMDDTHHMMSSZ. */
export function formatIcsUtcDate(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ICS date: ${String(input)}`);
  }
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Builds an RFC 5545 VCALENDAR string with CRLF line endings for a list of sessions. */
export function buildSessionsIcs(sessions: IcsSessionItem[], calendarName: string): string {
  const dtStamp = formatIcsUtcDate(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RoomShift//Schedule Export//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const session of sessions) {
    const summary = `[${session.class_code}] ${session.class_name}`;
    const location = `${session.room_code} - ${session.building}, ${session.floor}, ${session.campus_name}`;
    const descriptionParts = [
      `Môn học: ${session.class_name} (${session.class_code})`,
      `Phòng: ${location}`,
    ];
    if (session.lecturer_name) {
      descriptionParts.push(`Giảng viên: ${session.lecturer_name}`);
    }

    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeIcsText(session.id)}@roomshift.edu.vn`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsUtcDate(session.start_time)}`,
      `DTEND:${formatIcsUtcDate(session.end_time)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `LOCATION:${escapeIcsText(location)}`,
      `DESCRIPTION:${escapeIcsText(descriptionParts.join("\n"))}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
