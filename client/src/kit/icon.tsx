// Imp's icons, drawn inline from the build's icon set (scripts/build.ts, `imp:icons`) in the colour of their text.
import icons from "imp:icons";
import type { Tone } from "./text.tsx";

/** An icon's name as an app or the host writes it: "check", "symbol:check" or "symbol:icon.check". */
export const iconName = (name: string) =>
  name.replace(/^symbol:/, "").replace(/^icon\./, "");

/** Whether Imp has an icon by this name. */
export const hasIcon = (name: string) => iconName(name) in icons;

export function Icon({
  name,
  size = 16,
  tone,
  className = "",
}: {
  readonly name: string;
  readonly size?: number;
  readonly tone?: Tone;
  readonly className?: string;
}) {
  // An unknown name, such as one an older app.json wrote, falls back to the apps' own icon.
  const icon = icons[iconName(name)] ?? icons["layers"];

  return (
    <svg
      aria-hidden="true"
      className={`k-icon${tone ? ` ink-${tone}` : ""}${className ? ` ${className}` : ""}`}
      focusable="false"
      height={size}
      viewBox={icon?.viewBox ?? "0 0 256 256"}
      width={size}
    >
      <path d={icon?.d ?? ""} fill="currentColor" />
    </svg>
  );
}
