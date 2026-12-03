import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentSessions } from "@/lib/services/roomshift";
import { handleApiError } from "@/lib/api-utils";
import { buildSessionsIcs, type IcsSessionItem } from "@/lib/ics";

interface StudentSessionRow {
  id: string;
  start_time: string;
  end_time: string;
  class_code: string;
  class_name: string;
  lecturer_name: string;
  current_room_code: string;
  building: string;
  floor: string;
  campus_name: string;
}

export async function GET() {
  const auth = await requireAuth(["STUDENT"]);
  if (auth.error) return auth.error;

  try {
    const rows = getStudentSessions(getDb(), auth.user.id) as unknown as StudentSessionRow[];
    const items: IcsSessionItem[] = rows.map((row) => ({
      id: row.id,
      start_time: row.start_time,
      end_time: row.end_time,
      class_code: row.class_code,
      class_name: row.class_name,
      room_code: row.current_room_code,
      building: row.building,
      floor: row.floor,
      campus_name: row.campus_name,
      lecturer_name: row.lecturer_name,
    }));

    const ics = buildSessionsIcs(items, `Lịch học - ${auth.user.name}`);
    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="roomshift-student-schedule.ics"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
