import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { applyCustomTheme, getAppSettings, setAppSettings } from "@/lib/appSettings";

export type ThemeName = "retro" | "futuristic" | "meta" | "doom" | "paper" | "dark" | "light";

export interface ThemeOption {
  id: ThemeName;
  label: string;
  description: string;
  isDark: boolean;
  swatches: [string, string];
  swatchGradient?: string;
}

export const THEMES: ThemeOption[] = [
  { id: "retro", label: "Retro", description: "CRT green terminal", isDark: true, swatches: ["#1aff1a", "#081408"] },
  { id: "futuristic", label: "Futuristic", description: "Violet, blue, yellow & green", isDark: true, swatches: ["#b45eff", "#0e061d"] },
  {
    id: "meta",
    label: "Meta",
    description: "WhatsApp, FB & Insta mix",
    isDark: true,
    swatches: ["#25d366", "#0b141a"],
    swatchGradient: "linear-gradient(135deg, #25d366 0%, #0866ff 46%, #e1306c 78%, #fcaf45 100%)",
  },
  { id: "doom", label: "Doom", description: "Hellfire crimson iron", isDark: true, swatches: ["#f02418", "#140808"] },
  { id: "paper", label: "Paper", description: "Warm sepia book", isDark: false, swatches: ["#a75320", "#f2eadb"] },
  { id: "dark", label: "Dark", description: "Deep space", isDark: true, swatches: ["#22d3ee", "#0b0e1c"] },
  { id: "light", label: "Light", description: "Crisp daylight", isDark: false, swatches: ["#1a6ef5", "#f7f9fc"] },
];

const VALID_THEMES = new Set<ThemeName>(THEMES.map((t) => t.id));
const KEY = "signal-theme";

interface Ctx {
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
}

const ThemeContext = createContext<Ctx>({ theme: "paper", setTheme: () => {} });

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setThemeState] = useState<ThemeName>(() => {
    if (typeof window === "undefined") return "paper";
    try {
      const stored = localStorage.getItem(KEY) as ThemeName | null;
      return stored && VALID_THEMES.has(stored) ? stored : "paper";
    } catch {
      return "paper";
    }
  });

  const setTheme = (next: ThemeName) => {
    const safeTheme = VALID_THEMES.has(next) ? next : "paper";
    try {
      const appSettings = getAppSettings();
      if (appSettings.customTheme.enabled) {
        setAppSettings({
          ...appSettings,
          customTheme: { ...appSettings.customTheme, enabled: false },
        });
      }
    } catch {
      // ignore storage errors
    }
    setThemeState(safeTheme);
  };

  useEffect(() => {
    const root = document.documentElement;
    const meta = THEMES.find((t) => t.id === theme);
    root.setAttribute("data-theme", theme);
    root.classList.toggle("dark", meta ? meta.isDark : true);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // ignore storage errors
    }
    applyCustomTheme();
  }, [theme]);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
