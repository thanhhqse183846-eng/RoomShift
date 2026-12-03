"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Chuyển sang chế độ sáng (Light Mode)" : "Chuyển sang chế độ tối (Dark Mode)"}
      title={isDark ? "Chuyển sang Light Mode" : "Chuyển sang Obsidian Dark Mode"}
      className="group inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
      style={{
        backgroundColor: "var(--rs-surface-2)",
        borderColor: "var(--rs-border)",
        color: "var(--rs-text)",
      }}
    >
      <span className="relative flex h-4 w-4 items-center justify-center">
        {isDark ? (
          <Sun
            className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45"
            style={{ color: "var(--rs-amber)" }}
            aria-hidden="true"
          />
        ) : (
          <Moon
            className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-12"
            style={{ color: "var(--rs-primary)" }}
            aria-hidden="true"
          />
        )}
      </span>
      {!compact && <span>{isDark ? "Light" : "Dark"}</span>}
    </button>
  );
}
