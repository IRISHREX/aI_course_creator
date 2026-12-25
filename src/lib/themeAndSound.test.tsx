import { describe, expect, it, beforeEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { THEMES, ThemeProvider, useTheme } from "@/hooks/useTheme";
import { DEFAULT_SOUND_SETTINGS, getSoundSettings, setSoundSettings } from "@/lib/lessonExperience";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe("Theme & sound options", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.className = "";
  });

  it("includes retro, futuristic, meta, and doom themes with distinct futuristic palette", () => {
    const ids = THEMES.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(["retro", "futuristic", "meta", "doom", "paper", "dark", "light"]));
    const futuristic = THEMES.find((t) => t.id === "futuristic");
    const dark = THEMES.find((t) => t.id === "dark");
    expect(futuristic).toBeDefined();
    expect(dark).toBeDefined();
    expect(futuristic?.swatches).not.toEqual(dark?.swatches);
    expect(futuristic?.description.toLowerCase()).toContain("violet");

    const meta = THEMES.find((t) => t.id === "meta");
    expect(meta).toBeDefined();
    expect(meta?.description).toMatch(/WhatsApp.*FB.*Insta/i);
    expect(meta?.swatchGradient).toContain("#25d366");
    expect(meta?.swatchGradient).toContain("#0866ff");
    expect(meta?.swatchGradient).toContain("#e1306c");
  });

  it("applies data-theme and dark class on ThemeProvider switches", () => {
    function Harness() {
      const { theme, setTheme } = useTheme();
      return (
        <div>
          <span data-testid="current">{theme}</span>
          <button onClick={() => setTheme("futuristic")}>futuristic</button>
          <button onClick={() => setTheme("meta")}>meta</button>
          <button onClick={() => setTheme("doom")}>doom</button>
          <button onClick={() => setTheme("retro")}>retro</button>
          <button onClick={() => setTheme("paper")}>paper</button>
        </div>
      );
    }

    const { getByText, getByTestId } = render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );

    expect(getByTestId("current").textContent).toBe("paper");
    expect(document.documentElement.getAttribute("data-theme")).toBe("paper");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    for (const id of ["futuristic", "meta", "doom", "retro"] as const) {
      act(() => {
        fireEvent.click(getByText(id));
      });
      expect(getByTestId("current").textContent).toBe(id);
      expect(document.documentElement.getAttribute("data-theme")).toBe(id);
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(localStorage.getItem("signal-theme")).toBe(id);
    }
  });

  it("persists and clamps global sound settings", () => {
    expect(getSoundSettings()).toEqual(DEFAULT_SOUND_SETTINGS);

    setSoundSettings({ enabled: false, volume: 1.5, uiSounds: false });
    expect(getSoundSettings()).toEqual({ enabled: false, volume: 1, uiSounds: false });

    setSoundSettings({ enabled: true, volume: -0.4, uiSounds: true });
    expect(getSoundSettings()).toEqual({ enabled: true, volume: 0, uiSounds: true });
  });
});
