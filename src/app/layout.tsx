import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoomShift — Điều phối đổi phòng học",
  description: "Hệ thống gửi yêu cầu đổi phòng, duyệt chống trùng lịch và thông báo cho lớp học.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
