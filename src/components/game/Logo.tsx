import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex aspect-square items-center justify-center rounded-[22%] bg-gradient-primary font-display font-bold leading-none text-primary-foreground shadow-glow",
        className,
      )}
    >
      ?
    </span>
  );
}

export function Logo({ size = "lg", className }: { size?: "sm" | "lg"; className?: string }) {
  const large = size === "lg";
  return (
    <span className={cn("inline-flex items-center", large ? "gap-3 sm:gap-4" : "gap-2", className)}>
      <LogoMark className={large ? "h-11 text-4xl sm:h-16 sm:text-6xl" : "h-7 text-2xl"} />
      <span
        className={cn(
          "font-display font-bold uppercase leading-none tracking-[0.14em]",
          large ? "text-[2.6rem] sm:text-7xl" : "text-2xl",
        )}
      >
        <span className="text-foreground">Steam</span>
        <span className="text-gradient-primary">Guess</span>
      </span>
    </span>
  );
}
