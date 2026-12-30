export type Mode = "light" | "dark";
export interface Theme { paper: string; ink: string; soft: string }
export const themes: Record<Mode, Theme> = {
  light: { paper: "#eef6ee", ink: "#17261a", soft: "#22352a" },
  dark: { paper: "#101a3a", ink: "#fbf3df", soft: "#c3c9dd" },
};
