import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode } from "react";

import { api } from "../api/client";
import type { ServerSettings } from "../api/types";
import { useServerSettings, useStatus } from "../hooks/queries";
import { useDisconnect } from "../hooks/useDisconnect";
import {
  BACKGROUNDS,
  HIGHLIGHTS,
  LYRICS_FONTS,
  LYRICS_FONT_FAMILIES,
  LYRICS_SIZES,
  MAX_INTENSITY,
  MIN_INTENSITY,
  resetAppearance,
  setAppearance,
  useAppearance,
} from "../lib/appearance";
import { UI_LANGUAGES, setUiLanguage, uiLanguage, type UiLanguage } from "../lib/locale";
import { clearOffsets, useAdjustedSongCount } from "../lib/lyricsOffset";
import { strings } from "../lib/strings";
import { TRANSLATION_LANGUAGES, displayLanguage, useTranslationSettings } from "../lib/translation";
import { usePlayback } from "../playback/PlaybackProvider";

const SELECT =
  "h-10 w-full max-w-xs cursor-pointer rounded-full bg-transparent px-4 text-sm text-ink ring-1 ring-line transition-colors hover:bg-line disabled:cursor-default disabled:opacity-50 [&>option]:bg-bg-deep [&>option]:text-ink";
const TEXT_BUTTON =
  "cursor-pointer text-sm text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent";

export function SettingsView() {
  const { notify } = usePlayback();
  const queryClient = useQueryClient();
  const status = useStatus();
  const server = useServerSettings();
  const translation = useTranslationSettings();
  const adjusted = useAdjustedSongCount();
  const disconnect = useDisconnect();

  const change = useMutation({
    mutationFn: api.changeSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData(["settings"], settings);
      notify(strings.settings.saved);
    },
    onError: () => notify(strings.settings.failed),
  });
  const save = (changes: Partial<ServerSettings>) => change.mutate(changes);

  const aiEnabled = status.data?.ai_enabled ?? false;
  const settings = server.data;

  return (
    <div className="mx-auto max-w-3xl px-6 py-10 lg:px-12 lg:py-14">
      <h1 className="text-[clamp(2.2rem,4vw,3.25rem)] leading-none font-[720] tracking-[-0.03em] [font-stretch:88%]">
        {strings.settings.title}
      </h1>

      <Group title={strings.settings.interface.heading}>
        <Field label={strings.settings.interface.label} htmlFor="ui-language" note={strings.settings.interface.note}>
          <select
            id="ui-language"
            value={uiLanguage}
            onChange={(event) => setUiLanguage(event.target.value as UiLanguage)}
            className={SELECT}
          >
            {UI_LANGUAGES.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </Group>

      <AppearanceGroup onReset={() => notify(strings.settings.appearance.resetDone)} />

      <Group title={strings.settings.ai.heading}>
        {!aiEnabled && <p className="text-sm text-ink-soft">{strings.settings.ai.disabled}</p>}
        <Field label={strings.settings.ai.factsLanguage} htmlFor="facts-language" note={strings.settings.ai.factsNote}>
          <select
            id="facts-language"
            value={settings?.facts_language ?? ""}
            disabled={!settings || change.isPending}
            onChange={(event) => save({ facts_language: event.target.value })}
            className={SELECT}
          >
            {!settings && <option value="">{strings.settings.server.loading}</option>}
            {settings && !(TRANSLATION_LANGUAGES as readonly string[]).includes(settings.facts_language) && (
              <option value={settings.facts_language}>{settings.facts_language}</option>
            )}
            {TRANSLATION_LANGUAGES.map((name) => (
              <option key={name} value={name}>
                {displayLanguage(name)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={strings.settings.ai.translationLanguage}
          htmlFor="translation-language"
          note={strings.settings.ai.translationNote}
        >
          <select
            id="translation-language"
            value={translation.language}
            onChange={(event) => {
              translation.setLanguage(event.target.value);
              notify(strings.settings.saved);
            }}
            className={SELECT}
          >
            {TRANSLATION_LANGUAGES.map((name) => (
              <option key={name} value={name}>
                {displayLanguage(name)}
              </option>
            ))}
          </select>
        </Field>
      </Group>

      <Group title={strings.settings.lyrics.heading}>
        <p className="text-sm text-ink-soft">{strings.settings.lyrics.adjusted(adjusted)}</p>
        {adjusted > 0 && (
          <button
            type="button"
            onClick={() => {
              clearOffsets();
              notify(strings.settings.lyrics.cleared);
            }}
            className={TEXT_BUTTON}
          >
            {strings.settings.lyrics.reset}
          </button>
        )}
      </Group>

      <Group title={strings.settings.server.heading}>
        {server.isError && <p className="text-sm text-ink-soft">{strings.settings.server.unavailable}</p>}
        <Toggle
          label={strings.settings.server.background}
          note={strings.settings.server.backgroundNote}
          checked={settings?.background_history}
          disabled={!settings || change.isPending}
          onChange={(value) => save({ background_history: value })}
        />
        <Toggle
          label={strings.settings.server.prefetch}
          note={strings.settings.server.prefetchNote}
          checked={settings?.prefetch_next}
          disabled={!settings || change.isPending}
          onChange={(value) => save({ prefetch_next: value })}
        />
      </Group>

      <Group title={strings.settings.account.heading}>
        <p className="text-sm text-ink-soft">{strings.settings.account.note}</p>
        <button
          type="button"
          onClick={disconnect}
          className="h-10 w-fit cursor-pointer rounded-full px-4 text-sm text-ink ring-1 ring-line transition-colors hover:bg-line"
        >
          {strings.settings.account.disconnect}
        </button>
      </Group>
    </div>
  );
}

/** Colors, background and lyrics look; kept in this browser and applied at once. */
function AppearanceGroup({ onReset }: { onReset: () => void }) {
  const look = useAppearance();
  const t = strings.settings.appearance;

  return (
    <Group title={t.heading}>
      <Toggle
        label={t.albumColors}
        note={t.albumColorsNote}
        checked={look.albumColors}
        disabled={false}
        onChange={(value) => setAppearance({ albumColors: value })}
      />

      <Field label={t.intensity} htmlFor="color-intensity">
        <div className={`flex w-full max-w-xs items-center gap-3 ${look.albumColors ? "" : "opacity-50"}`}>
          <span className="text-xs text-ink-faint" aria-hidden="true">
            {t.muted}
          </span>
          <input
            id="color-intensity"
            type="range"
            min={MIN_INTENSITY}
            max={MAX_INTENSITY}
            step={5}
            value={look.intensity}
            disabled={!look.albumColors}
            aria-valuetext={t.intensityValue(look.intensity)}
            onChange={(event) => setAppearance({ intensity: Number(event.target.value) })}
            className="min-w-0 flex-1 cursor-pointer accent-[var(--c-accent)] disabled:cursor-default"
          />
          <span className="text-xs text-ink-faint" aria-hidden="true">
            {t.vivid}
          </span>
        </div>
      </Field>

      <Choice
        legend={t.background}
        name="background"
        options={BACKGROUNDS.map((value) => ({ value, label: t.backgrounds[value] }))}
        value={look.background}
        onChange={(background) => setAppearance({ background })}
        note={look.background === "moving" ? t.movingNote : undefined}
      />

      <Choice
        legend={t.lyricsFont}
        name="lyrics-font"
        options={LYRICS_FONTS.map((value) => ({
          value,
          label: t.fonts[value],
          style: { fontFamily: LYRICS_FONT_FAMILIES[value] },
        }))}
        value={look.lyricsFont}
        onChange={(lyricsFont) => setAppearance({ lyricsFont })}
      />

      <Choice
        legend={t.lyricsSize}
        name="lyrics-size"
        options={LYRICS_SIZES.map((value) => ({ value, label: t.sizes[value] }))}
        value={look.lyricsSize}
        onChange={(lyricsSize) => setAppearance({ lyricsSize })}
      />

      <Choice
        legend={t.highlight}
        name="lyrics-highlight"
        options={HIGHLIGHTS.map((value) => ({ value, label: t.highlights[value] }))}
        value={look.highlight}
        onChange={(highlight) => setAppearance({ highlight })}
      />

      <LyricsPreview />

      <button
        type="button"
        onClick={() => {
          resetAppearance();
          onReset();
        }}
        className={TEXT_BUTTON}
      >
        {t.reset}
      </button>
    </Group>
  );
}

/** Three lines styled like the real lyrics, so font, size and highlight can be judged here. */
function LyricsPreview() {
  const { highlight } = useAppearance();
  const [before, current, after] = strings.settings.appearance.previewLines;
  const base = "lyric-line block leading-[1.12] tracking-[-0.015em]";
  const scale = (active: boolean) => (highlight === "scale" ? (active ? "scale-100" : "scale-[0.94]") : "");

  return (
    <figure className="w-full">
      <figcaption className="text-sm text-ink">{strings.settings.appearance.preview}</figcaption>
      <div aria-hidden="true" className="mt-2 overflow-hidden rounded-2xl px-5 py-4 ring-1 ring-line">
        <p className={`${base} ${scale(false)} py-1 font-[480] text-ink-ghost [font-variation-settings:'wght'_480]`}>{before}</p>
        <p
          className={`${base} ${scale(true)} ${highlight === "glow" ? "lyric-glow" : ""} py-1 font-[760] text-accent [font-variation-settings:'wght'_760]`}
        >
          {current}
        </p>
        <p className={`${base} ${scale(false)} py-1 font-[480] text-ink-soft [font-variation-settings:'wght'_480]`}>{after}</p>
      </div>
    </figure>
  );
}

/** A row of pill-shaped radio buttons (real radios, so arrow keys work). */
function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  note,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string; style?: React.CSSProperties }[];
  value: T;
  onChange: (value: T) => void;
  note?: string;
}) {
  return (
    <fieldset className="flex w-full flex-col gap-2">
      <legend className="text-sm text-ink">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              style={option.style}
              className="flex h-10 cursor-pointer items-center rounded-full px-4 text-sm text-ink-soft ring-1 ring-line transition-colors hover:bg-line hover:text-ink peer-checked:bg-accent peer-checked:text-bg-deep peer-checked:ring-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-accent"
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {note && <p className="max-w-xl text-xs text-ink-faint">{note}</p>}
    </fieldset>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 border-t border-line pt-6">
      <h2 className="text-lg font-[650] text-ink">{title}</h2>
      <div className="mt-4 flex flex-col items-start gap-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  note,
  children,
}: {
  label: string;
  htmlFor: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm text-ink">
        {label}
      </label>
      {children}
      {note && <p className="max-w-xl text-xs text-ink-faint">{note}</p>}
    </div>
  );
}

/** An on/off switch with its label and an explanation. */
function Toggle({
  label,
  note,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  note: string;
  checked: boolean | undefined;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const on = Boolean(checked);
  return (
    <div className="flex w-full items-start justify-between gap-6">
      <div className="min-w-0">
        <p className="text-sm text-ink">{label}</p>
        <p className="mt-1 max-w-xl text-xs text-ink-faint">{note}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-default disabled:opacity-50 ${
          on ? "bg-accent" : "bg-line"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 left-1 size-5 rounded-full transition-transform ${
            on ? "translate-x-5 bg-bg-deep" : "bg-ink-soft"
          }`}
        />
      </button>
    </div>
  );
}
