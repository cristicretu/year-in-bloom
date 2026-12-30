import type { Language } from "./languages";

export type Mode = "light" | "dark";
export interface Theme { paper: string; ink: string; soft: string; pigment: (l: Language) => string }
export const themes: Record<Mode, Theme> = {
  light: { paper: "#f1efe9", ink: "#111110", soft: "#66645d", pigment: (l) => l.light },
  dark: { paper: "#07090a", ink: "#e9e6dd", soft: "#99968d", pigment: (l) => l.dark },
};
