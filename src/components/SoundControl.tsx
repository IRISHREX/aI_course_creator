import { Volume2, VolumeX, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { playLessonSound, useSoundSettings } from "@/lib/lessonExperience";
import { cn } from "@/lib/utils";

export function SoundControl({
  triggerClassName = "h-10 w-10 rounded-xl",
  tooltipSide = "bottom",
}: {
  triggerClassName?: string;
  tooltipSide?: "top" | "right" | "bottom" | "left";
}) {
  const [soundSettings, updateSound] = useSoundSettings();

  const toggleSound = () => {
    const nextEnabled = !soundSettings.enabled;
    updateSound({ enabled: nextEnabled });
    if (nextEnabled) {
      window.setTimeout(() => playLessonSound("tap", true), 20);
    }
  };

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={soundSettings.enabled ? "Sound options (On)" : "Sound options (Muted)"}
              className={cn(
                "shrink-0",
                soundSettings.enabled ? "text-primary" : "text-muted-foreground",
                triggerClassName,
              )}
            >
              {soundSettings.enabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side={tooltipSide}>
          {soundSettings.enabled ? `Sound: On (${Math.round(soundSettings.volume * 100)}%)` : "Sound: Muted"}
        </TooltipContent>
      </Tooltip>

      <PopoverContent align="end" className="z-[140] w-72 space-y-3.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Label className="text-xs font-semibold">Sound Effects</Label>
            <p className="text-[11px] text-muted-foreground">Master audio for UI & lessons</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={soundSettings.enabled ? "hero" : "outline"}
            onClick={toggleSound}
            className="h-7 px-2.5 text-xs"
          >
            {soundSettings.enabled ? (
              <>
                <Volume2 className="mr-1 h-3.5 w-3.5" /> On
              </>
            ) : (
              <>
                <VolumeX className="mr-1 h-3.5 w-3.5" /> Off
              </>
            )}
          </Button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Volume</span>
            <span className="font-mono">{Math.round(soundSettings.volume * 100)}%</span>
          </div>
          <Slider
            min={0}
            max={1}
            step={0.05}
            value={[soundSettings.volume]}
            disabled={!soundSettings.enabled}
            onValueChange={([volume]) => updateSound({ volume })}
          />
        </div>

        <label className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-2">
          <span className="text-xs">
            <span className="block font-medium">Theme & reload cues</span>
            <span className="text-[10px] text-muted-foreground">Audio feedback on actions</span>
          </span>
          <Switch
            checked={soundSettings.uiSounds}
            disabled={!soundSettings.enabled}
            onCheckedChange={(uiSounds) => {
              updateSound({ uiSounds });
              if (uiSounds && soundSettings.enabled) {
                playLessonSound("tap", true);
              }
            }}
          />
        </label>

        <div className="space-y-1.5 border-t border-border/60 pt-2.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-primary" /> Test sound
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!soundSettings.enabled}
              onClick={() => playLessonSound("tap", true)}
              className="h-7 text-xs"
            >
              Tap
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!soundSettings.enabled}
              onClick={() => playLessonSound("success", true)}
              className="h-7 text-xs"
            >
              Success
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!soundSettings.enabled}
              onClick={() => playLessonSound("whoosh", true)}
              className="h-7 text-xs"
            >
              Whoosh
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
