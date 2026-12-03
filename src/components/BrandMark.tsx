"use client";

export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const box =
    size === "sm"
      ? "h-8 w-8 rounded-lg"
      : size === "lg"
        ? "h-12 w-12 rounded-2xl"
        : "h-9 w-9 rounded-xl";
  const icon = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";

  return (
    <div
      className={`${box} relative flex shrink-0 items-center justify-center overflow-hidden border`}
      style={{
        background:
          "linear-gradient(135deg, rgba(59,130,246,0.22) 0%, rgba(6,182,212,0.16) 100%)",
        borderColor: "var(--rs-primary-border)",
        boxShadow: "var(--rs-primary-glow)",
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={icon}
        style={{ color: "var(--rs-primary)" }}
      >
        <path d="M7 9l4-4 4 4" />
        <path d="M11 5v10" />
        <path d="M17 15l-4 4-4-4" />
        <path d="M13 19V9" />
      </svg>
    </div>
  );
}
