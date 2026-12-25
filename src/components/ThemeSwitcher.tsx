import { useTheme, THEMES, ThemeName } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { playLessonSound, useSoundSettings } from "@/lib/lessonExperience";
import { cn } from "@/lib/utils";
import { BookOpen, Check, Cpu, Flame, Moon, Orbit, Palette, Sun, Terminal } from "lucide-react";

const THEME_ICONS: Record<ThemeName, typeof Palette> = {
  retro: Terminal,
  futuristic: Cpu,
  meta: Orbit,
  doom: Flame,
  paper: BookOpen,
  dark: Moon,
  light: Sun,
};

export const ThemeSwitcher = ({
  triggerClassName = "h-10 w-10 rounded-xl",
  tooltipSide = "bottom",
}: {
  triggerClassName?: string;
  tooltipSide?: "top" | "right" | "bottom" | "left";
}) => {
  const { theme, setTheme } = useTheme();
  const [soundSettings] = useSoundSettings();

  const selectTheme = (next: ThemeName) => {
    setTheme(next);
    window.setTimeout(() => {
      playLessonSound("theme", soundSettings.enabled && soundSettings.uiSounds);
    }, 20);
  };

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Theme options"
              className={cn("shrink-0", triggerClassName)}
            >
              <Palette className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side={tooltipSide}>Theme options</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="z-[140] w-56">
        <DropdownMenuLabel className="text-xs font-semibold">Theme Options</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {THEMES.map((t) => {
          const Icon = THEME_ICONS[t.id] || Palette;
          const active = theme === t.id;
          return (
            <DropdownMenuItem
              key={t.id}
              onClick={() => selectTheme(t.id)}
              className="group cursor-pointer flex items-center justify-between gap-2 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {(() => {
                  const gradientRing =
                    t.swatchGradient ||
                    (t.id === "futuristic"
                      ? "linear-gradient(135deg, #b45eff, #3b82f6, #facc15, #22c55e)"
                      : undefined);
                  return (
                    <span
                      className={cn(
                        "grid h-6 w-6 shrink-0 place-items-center rounded-md border",
                        gradientRing ? "border-transparent p-[1px]" : "border-white/15",
                      )}
                      style={
                        gradientRing
                          ? { background: gradientRing }
                          : {
                              background: t.swatches[1],
                              color: t.swatches[0],
                            }
                      }
                    >
                      {gradientRing ? (
                        <span
                          className="grid h-full w-full place-items-center rounded-[5px]"
                          style={{ background: t.swatches[1], color: t.swatches[0] }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <Icon className="h-3.5 w-3.5" />
                      )}
                    </span>
                  );
                })()}
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-none">{t.label}</div>
                  <div className="mt-0.5 truncate text-[10px] text-muted-foreground group-focus:text-accent-foreground/85">{t.description}</div>
                </div>
              </div>
              {active && <Check className="h-3.5 w-3.5 shrink-0 text-primary group-focus:text-accent-foreground" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
