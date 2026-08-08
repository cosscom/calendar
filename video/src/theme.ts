export type Palette = {
  name: string;
  bg: string;
  surface: string;
  border: string;
  text: string;
  subtle: string;
  primary: string;
  accent: string;
};

export const MIDNIGHT: Palette = {
  name: "Midnight",
  bg: "#0a0f1e",
  surface: "#111827",
  border: "rgba(255,255,255,0.08)",
  text: "#e5e7eb",
  subtle: "#6b7280",
  primary: "#6366f1",
  accent: "#38bdf8",
};

export const DRACULA: Palette = {
  name: "Dracula",
  bg: "#282a36",
  surface: "#313342",
  border: "rgba(255,255,255,0.09)",
  text: "#f8f8f2",
  subtle: "#6272a4",
  primary: "#bd93f9",
  accent: "#ff79c6",
};

export const NORD: Palette = {
  name: "Nord",
  bg: "#2e3440",
  surface: "#3b4252",
  border: "rgba(255,255,255,0.08)",
  text: "#eceff4",
  subtle: "#7b88a1",
  primary: "#88c0d0",
  accent: "#81a1c1",
};

export const TOKYO: Palette = {
  name: "Tokyo Night",
  bg: "#1a1b26",
  surface: "#24253a",
  border: "rgba(255,255,255,0.08)",
  text: "#c0caf5",
  subtle: "#565f89",
  primary: "#7aa2f7",
  accent: "#bb9af7",
};

export const SOLARIZED: Palette = {
  name: "Solarized",
  bg: "#fdf6e3",
  surface: "#f4edda",
  border: "rgba(0,0,0,0.10)",
  text: "#41505a",
  subtle: "#93a1a1",
  primary: "#268bd2",
  accent: "#2aa198",
};

export const EVENT_COLORS = {
  blue: "#3b82f6",
  violet: "#8b5cf6",
  emerald: "#10b981",
  amber: "#f59e0b",
  rose: "#f43f5e",
} as const;

export type EventColor = keyof typeof EVENT_COLORS;
