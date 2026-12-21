import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode } from "react";

import { api } from "../api/client";
import type { ServerSettings } from "../api/types";
import { useServerSettings, useStatus } from "../hooks/queries";
import { useDisconnect } from "../hooks/useDisconnect";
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
