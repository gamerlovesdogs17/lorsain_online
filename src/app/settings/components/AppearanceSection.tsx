"use client";

import { useTranslations } from "next-intl";
import { fetchJson } from "@/lib/observability/fetchJson";
import { useTheme, type Theme } from "@/contexts/ThemeContext";
import type { InterfaceMode } from "@/contexts/InterfaceContext";
import {
  STATUS_BAR_LAYOUT_KEY,
  useDeviceStatusBarLayout,
  type StatusBarLayout,
} from "@/components/statusbar/useStatusBarLayout";
import { LanguageSection } from "./LanguageSection";

const THEME_CHOICES: Array<{
  value: Theme;
  swatches: [string, string, string];
  roleKey: string;
}> = [
  {
    value: "default",
    swatches: ["#121a33", "#212529", "#1d58a5"],
    roleKey: "appearance.themeDarkNote",
  },
  {
    value: "light",
    swatches: ["#15234d", "#ffffff", "#bdc8de"],
    roleKey: "appearance.themeLightNote",
  },
];

interface Props {
  interfaceMode: InterfaceMode;
  interfaceModeSaving: boolean;
  onInterfaceModeChange: (value: InterfaceMode) => void;
}

export function AppearanceSection({
  interfaceMode,
  interfaceModeSaving,
  onInterfaceModeChange,
}: Props) {
  const t = useTranslations("settings");
  const { theme, setTheme } = useTheme();
  const statusBarLayout = useDeviceStatusBarLayout() ?? "standard";

  const handleLayoutChange = (layout: StatusBarLayout) => {
    localStorage.setItem(STATUS_BAR_LAYOUT_KEY, layout);
    window.dispatchEvent(
      new StorageEvent("storage", { key: STATUS_BAR_LAYOUT_KEY, newValue: layout })
    );
    fetchJson("/api/settings/status-bar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layout }),
      feature: "settings-status-bar-layout",
    }).catch(() => {});
  };

  return (
    <>
      <p className="text-body text-muted mb-5">{t("appearance.intro")}</p>

      <div className="rounded-xl border border-card-border bg-card-muted p-4 mb-5">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-body font-medium text-foreground">
            {t("appearance.themeLabel")}
          </span>
          <span className="text-body-sm text-muted">{t("appearance.themeMeta")}</span>
        </div>
        <div className="theme-choice-grid" role="group" aria-label={t("appearance.themeLabel")}>
          {THEME_CHOICES.map((option) => {
            const selected = (theme === "light") === (option.value === "light");
            return (
              <button
                key={option.value}
                type="button"
                className="theme-choice"
                aria-pressed={selected}
                onClick={() => setTheme(option.value)}
              >
                <span className="theme-choice-swatch" aria-hidden="true">
                  {option.swatches.map((color) => (
                    <span key={color} style={{ background: color, flex: 1 }} />
                  ))}
                </span>
                <span>
                  <span className="theme-choice-name">
                    {t(`appearance.themes.${option.value}`)}
                  </span>
                  <span className="theme-choice-role">{t(option.roleKey)}</span>
                </span>
                {selected ? (
                  <span
                    aria-hidden="true"
                    className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                  >
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted">
          {t("appearance.selectedLabel")}{" "}
          <span className="font-semibold text-foreground">
            {t(`appearance.themes.${theme === "light" ? "light" : "default"}`)}
          </span>
        </p>
      </div>

      <LanguageSection />

      <div className="border-t border-card-border pt-6">
        <div className="mb-3 flex items-center gap-2">
          <h3 className="text-body-lg font-medium">{t("appearance.interfaceTitle")}</h3>
        </div>
        <fieldset
          className="grid gap-3 sm:grid-cols-2"
          aria-busy={interfaceModeSaving}
          aria-label={t("appearance.interfaceTitle")}
        >
          {(["modern", "classic"] as const).map((mode) => {
            const selected = interfaceMode === mode;
            return (
              <label
                key={mode}
                data-interface-option
                data-selected={selected ? "true" : undefined}
                className={`relative rounded-xl border px-4 py-3 text-left transition-all ${
                  interfaceModeSaving ? "cursor-wait opacity-70" : "cursor-pointer"
                } ${
                  selected
                    ? "border-primary bg-primary/10 shadow-sm"
                    : "border-card-border bg-card hover:border-primary/50 hover:bg-card-elevated"
                } focus-within:outline-none focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background`}
              >
                <input
                  type="radio"
                  name="interface-mode"
                  value={mode}
                  checked={selected}
                  disabled={interfaceModeSaving}
                  onChange={() => onInterfaceModeChange(mode)}
                  className="sr-only"
                />
                <span className="flex items-center justify-between gap-3 text-body font-semibold text-foreground">
                  {t(`appearance.${mode}Ui`)}
                  <span
                    aria-hidden="true"
                    className={`flex h-4 w-4 items-center justify-center rounded-full border text-body-sm ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-card-border text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                </span>
                <span className="mt-1 block text-body-sm leading-relaxed text-muted">
                  {t(`appearance.${mode}UiHint`)}
                </span>
              </label>
            );
          })}
        </fieldset>
      </div>

      <div className="border-t border-card-border pt-6">
        <h3 className="text-body-lg font-medium mb-1">{t("appearance.statusBar")}</h3>
        <p className="text-body-sm text-muted mb-4">{t("appearance.statusBarHint")}</p>
        <div className="flex gap-3 flex-wrap">
          {(["standard", "corp", "elections", "full", "minimal"] as StatusBarLayout[])
            .map((value) => ({
              value,
              label: t(`appearance.layouts.${value}.label`),
              desc: t(`appearance.layouts.${value}.desc`),
            }))
            .map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleLayoutChange(opt.value)}
                aria-pressed={statusBarLayout === opt.value}
                className={`flex-1 min-w-[140px] rounded-xl border px-4 py-3 text-left text-body transition-all ${
                  statusBarLayout === opt.value
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-card-border bg-background text-muted hover:border-card-border hover:bg-card-elevated hover:text-foreground"
                }`}
              >
                <span className="block font-medium mb-0.5">{opt.label}</span>
                <span className="block text-body-sm opacity-70">{opt.desc}</span>
              </button>
            ))}
        </div>
        {statusBarLayout === "corp" && (
          <p className="mt-3 text-body-sm text-muted">{t("appearance.corpNote")}</p>
        )}
        {statusBarLayout === "elections" && (
          <p className="mt-3 text-body-sm text-muted">{t("appearance.electionsNote")}</p>
        )}
        {statusBarLayout === "full" && (
          <p className="mt-3 text-body-sm text-muted">{t("appearance.fullNote")}</p>
        )}
        {statusBarLayout === "minimal" && (
          <p className="mt-3 text-body-sm text-muted">{t("appearance.minimalNote")}</p>
        )}
      </div>
    </>
  );
}
