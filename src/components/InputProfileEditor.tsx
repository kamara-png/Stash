import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { useFocusable } from "../controller/useFocusable";
import { useFocusableInput } from "../controller/useFocusableInput";
import { api } from "../lib/api";
import { friendlyInputError } from "../lib/inputErrors";
import {
  INPUT_TARGETS,
  PAD_BUTTON_SOURCES,
  applyBinding,
  defaultInputProfile,
  friendlySource,
  friendlyTarget,
  slugify,
} from "../lib/inputProfile";
import type { InputPhysicalMode, InputProfile } from "../types";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function SliderField({
  idPrefix,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  idPrefix: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const sliderId = `${idPrefix}-slider`;
  const slider = useFocusable({
    id: sliderId,
    group: "modal",
    onSelect: () => document.getElementById(sliderId)?.focus(),
  });
  const [text, setText] = useState(() => format(value));
  const field = useFocusableInput(`${idPrefix}-number`, "modal", text, (next) => {
    setText(next);
    const parsed = Number.parseFloat(next);
    if (Number.isFinite(parsed)) onChange(clamp(parsed, min, max));
  });
  useEffect(() => {
    if (document.activeElement !== field.ref.current) setText(format(value));
    // format is a stable pure helper from the parent render props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <label className="block">
      <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
        {label}
      </span>
      <div className="flex items-center gap-[var(--sp-3)]">
        <input
          ref={slider.ref as React.RefObject<HTMLInputElement>}
          id={sliderId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className={`min-w-0 flex-1 ${slider.focused ? "focus-ring" : ""}`}
        />
        <input
          ref={field.ref}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number.parseFloat(event.target.value);
            if (Number.isFinite(parsed)) onChange(clamp(parsed, min, max));
          }}
          onBlur={() => setText(format(value))}
          aria-label={`${label} value`}
          className={`w-24 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)] outline-none focus:border-[var(--accent)] ${field.focused ? "focus-ring" : ""}`}
        />
      </div>
    </label>
  );
}

function PadMappingRow({
  device,
  source,
  label,
  target,
  keysMode,
  captured,
  onTargetChange,
}: {
  device: string;
  source: string;
  label: string;
  target: string;
  keysMode: boolean;
  captured: boolean;
  onTargetChange: (device: string, source: string, target: string) => void;
}) {
  const slug = `${slugify(device)}-${slugify(source)}`;
  const keyValue = target.startsWith("key:") ? target.slice("key:".length) : target;
  const keyField = useFocusableInput(`input-pad-key-${slug}`, "modal", keyValue, (next) => {
    const trimmed = next.trim().replace(/^key:/, "");
    onTargetChange(device, source, trimmed ? `key:${trimmed}` : "");
  });

  const cycleTarget = () => {
    const options = ["", ...INPUT_TARGETS];
    const next = options[(options.indexOf(target) + 1) % options.length];
    onTargetChange(device, source, next);
  };

  return (
    <div
      className={`flex items-center gap-[var(--sp-3)] rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] ${
        captured ? "bg-[rgba(var(--accent-rgb),0.18)]" : ""
      }`}
    >
      <span className="w-28 shrink-0 text-[length:var(--text-sm)] font-medium">{label}</span>
      {keysMode ? (
        <input
          ref={keyField.ref}
          value={keyValue}
          placeholder="Key code, for example Space"
          aria-label={`${label} key code for ${device}`}
          onChange={(event) => {
            const trimmed = event.target.value.trim().replace(/^key:/, "");
            onTargetChange(device, source, trimmed ? `key:${trimmed}` : "");
          }}
          className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)] outline-none focus:border-[var(--accent)] ${keyField.focused ? "focus-ring" : ""}`}
        />
      ) : (
        <FocusableButton
          id={`input-pad-target-${slug}`}
          group="modal"
          aria-label={`${label} target for ${device}: ${target ? friendlyTarget(target) : "standard mapping"}. Activate to change`}
          onSelect={cycleTarget}
          className="flex min-w-0 flex-1 items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)]"
        >
          <span className="truncate">{target ? friendlyTarget(target) : "Standard (not mapped)"}</span>
          <span aria-hidden="true" className="text-[var(--text-muted)]">›</span>
        </FocusableButton>
      )}
    </div>
  );
}

export function InputProfileEditor({
  gameId,
  gameTitle,
  onClose,
  onSaved,
}: {
  gameId: string;
  gameTitle: string;
  onClose: () => void;
  onSaved?: (profile: InputProfile) => void;
}) {
  const queryClient = useQueryClient();
  const { data: loaded, isPending, isError, error } = useQuery({
    queryKey: ["input-profile", gameId],
    queryFn: () => api.inputGetProfile(gameId),
  });
  const { data: detected } = useQuery({
    queryKey: ["input-pads"],
    queryFn: api.inputDetectPads,
  });
  const { data: status } = useQuery({
    queryKey: ["input-status"],
    queryFn: api.inputStatus,
  });

  const [draft, setDraft] = useState<InputProfile | null>(null);
  const [listeningTarget, setListeningTarget] = useState<string | null>(null);
  const [capturingDevice, setCapturingDevice] = useState<string | null>(null);
  const [captured, setCaptured] = useState<{ device: string; source: string } | null>(null);
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const captureTimer = useRef<number | null>(null);

  useEffect(() => {
    if (loaded && draft === null) setDraft(loaded);
  }, [loaded, draft]);

  useEffect(
    () => () => {
      if (captureTimer.current !== null) window.clearInterval(captureTimer.current);
    },
    [],
  );

  // While a row is listening, the next keydown (capture phase, so modal and
  // navigation handlers do not also see it) becomes that row's binding.
  useEffect(() => {
    if (!listeningTarget) return;
    const target = listeningTarget;
    const handler = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      // The panic chord is never bindable.
      if (event.code === "F10" && event.ctrlKey && event.altKey) {
        setListeningTarget(null);
        return;
      }
      setDraft((prev) =>
        prev ? { ...prev, bindings: applyBinding(prev.bindings, target, `key:${event.code}`) } : prev,
      );
      setListeningTarget(null);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [listeningTarget]);

  const devices = [...new Set([...(detected ?? []), ...(status?.physicalDevices ?? [])])];

  const update = (patch: Partial<InputProfile>) =>
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));

  const bindSource = (target: string, source: string) => {
    setDraft((prev) =>
      prev ? { ...prev, bindings: applyBinding(prev.bindings, target, source) } : prev,
    );
    setListeningTarget(null);
  };

  const clearTarget = (target: string) =>
    setDraft((prev) =>
      prev ? { ...prev, bindings: prev.bindings.filter((b) => b.target !== target) } : prev,
    );

  const setPadTarget = (device: string, source: string, target: string) =>
    setDraft((prev) => {
      if (!prev) return prev;
      const mappings = prev.padMappings.some((m) => m.device === device)
        ? prev.padMappings
        : [...prev.padMappings, { device, bindings: [] }];
      const withMapping = mappings.map((mapping) =>
        mapping.device === device
          ? {
              ...mapping,
              bindings: target
                ? [
                    ...mapping.bindings.filter((b) => b.source !== source),
                    { source, target },
                  ]
                : mapping.bindings.filter((b) => b.source !== source),
            }
          : mapping,
      );
      return { ...prev, padMappings: withMapping.filter((m) => m.bindings.length > 0) };
    });

  const stopCapture = () => {
    if (captureTimer.current !== null) {
      window.clearInterval(captureTimer.current);
      captureTimer.current = null;
    }
    setCapturingDevice(null);
  };

  const startCapture = async (device: string) => {
    if (capturingDevice !== null) {
      stopCapture();
      return;
    }
    setCaptureMessage(null);
    setCaptured(null);
    try {
      await api.inputPadCaptureStart(device);
    } catch (cause) {
      setCaptureMessage(
        `Capture needs a running runtime. Start test mode below first, then try again. ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
      );
      return;
    }
    setCapturingDevice(device);
    let polls = 0;
    captureTimer.current = window.setInterval(() => {
      void (async () => {
        polls += 1;
        try {
          const value = await api.inputPadCapturePoll();
          if (value) {
            stopCapture();
            setCaptured({ device, source: value });
            setCaptureMessage(
              `Captured ${friendlySource(value)} on ${device}. Set its target in the list below.`,
            );
          } else if (polls >= 60) {
            stopCapture();
            setCaptureMessage("Capture timed out. Press a pad button while capture is active.");
          }
        } catch {
          // Keep polling until the poll budget runs out.
        }
      })();
    }, 300);
  };

  const save = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("Profile is still loading.");
      return api.inputSetProfile(gameId, draft);
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["game", gameId] });
      void queryClient.invalidateQueries({ queryKey: ["input-profile", gameId] });
      onSaved?.(saved);
      onClose();
    },
    onError: (cause) =>
      setErrorText(cause instanceof Error ? cause.message : String(cause)),
  });

  const cyclePhysicalMode = () => {
    if (!draft) return;
    const order: InputPhysicalMode[] = ["off", "virtual", "keys"];
    const next = order[(order.indexOf(draft.physicalMode) + 1) % order.length];
    update({ physicalMode: next });
  };

  const physicalLabel =
    draft?.physicalMode === "keys"
      ? "Keyboard keys"
      : draft?.physicalMode === "virtual"
        ? "Virtual Xbox pad"
        : "Off";

  return (
    <Modal title={`Stash Input bindings - ${gameTitle}`} onClose={onClose} width="min(760px, 94vw)">
      {isPending || !draft ? (
        isError ? (
          <p className="text-[length:var(--text-sm)] text-[var(--danger)]">
            {error instanceof Error ? error.message : String(error)}
          </p>
        ) : (
          <p className="text-[var(--text-muted)]">Loading bindings…</p>
        )
      ) : (
        <div className="flex flex-col gap-[var(--sp-5)]">
          <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
            Click Bind on a controller button, then press a keyboard key or choose a mouse button.
            Ctrl+Alt+F10 always turns Stash Input off and cannot be remapped.
          </p>

          <div className="flex flex-col gap-[var(--sp-1)]">
            {INPUT_TARGETS.map((target) => {
              const binding = draft.bindings.find((b) => b.target === target);
              const listening = listeningTarget === target;
              return (
                <div
                  key={target}
                  className={`flex flex-wrap items-center gap-[var(--sp-2)] rounded-[var(--radius-sm)] px-[var(--sp-2)] py-[var(--sp-1)] ${
                    listening ? "bg-[rgba(var(--accent-rgb),0.18)]" : ""
                  }`}
                >
                  <span className="w-36 shrink-0 text-[length:var(--text-sm)] font-medium">
                    {friendlyTarget(target)}
                  </span>
                  <span className="min-w-32 flex-1 text-[length:var(--text-sm)] text-[var(--text-muted)]">
                    {listening
                      ? "Press a key, or choose a mouse button:"
                      : binding
                        ? friendlySource(binding.source)
                        : "Not bound"}
                  </span>
                  {listening ? (
                    <>
                      {(["left", "right", "middle"] as const).map((button) => (
                        <FocusableButton
                          key={button}
                          id={`input-mouse-${target}-${button}`}
                          group="modal"
                          onSelect={() => bindSource(target, `mouse:${button}`)}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                        >
                          {button === "left"
                            ? "Left mouse"
                            : button === "right"
                              ? "Right mouse"
                              : "Middle mouse"}
                        </FocusableButton>
                      ))}
                      <FocusableButton
                        id={`input-bind-cancel-${target}`}
                        group="modal"
                        onSelect={() => setListeningTarget(null)}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                      >
                        Cancel
                      </FocusableButton>
                    </>
                  ) : (
                    <>
                      <FocusableButton
                        id={`input-bind-${target}`}
                        group="modal"
                        aria-label={`Bind ${friendlyTarget(target)}${binding ? `, currently ${friendlySource(binding.source)}` : ", not bound"}`}
                        onSelect={() => setListeningTarget(target)}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                      >
                        Bind
                      </FocusableButton>
                      {binding && (
                        <FocusableButton
                          id={`input-clear-${target}`}
                          group="modal"
                          aria-label={`Clear binding for ${friendlyTarget(target)}`}
                          onSelect={() => clearTarget(target)}
                          className="px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-sm)] text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                          Clear
                        </FocusableButton>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-[var(--sp-4)] md:grid-cols-2">
            <SliderField
              idPrefix="input-mouse-sensitivity"
              label="Mouse sensitivity"
              value={draft.mouseSensitivity}
              min={0.0005}
              max={0.02}
              step={0.0005}
              format={(v) => String(v)}
              onChange={(v) => update({ mouseSensitivity: v })}
            />
            <SliderField
              idPrefix="input-mouse-deadzone"
              label="Mouse deadzone (0 to 0.5)"
              value={draft.mouseDeadzone}
              min={0}
              max={0.5}
              step={0.01}
              format={(v) => String(v)}
              onChange={(v) => update({ mouseDeadzone: v })}
            />
            <SliderField
              idPrefix="input-mouse-curve"
              label="Mouse response curve"
              value={draft.mouseCurve}
              min={0.5}
              max={2.5}
              step={0.1}
              format={(v) => String(v)}
              onChange={(v) => update({ mouseCurve: v })}
            />
            <SliderField
              idPrefix="input-mouse-return"
              label="Mouse return half-life (ms)"
              value={draft.mouseReturnHalfLifeMs}
              min={20}
              max={500}
              step={5}
              format={(v) => String(Math.round(v))}
              onChange={(v) => update({ mouseReturnHalfLifeMs: Math.round(v) })}
            />
          </div>

          <div className="flex flex-col gap-[var(--sp-4)]">
            <div className="block">
              <span className="mb-[var(--sp-1)] block text-[length:var(--text-sm)] text-[var(--text-muted)]">
                Physical controller mode
              </span>
              <FocusableButton
                id="input-physical-mode"
                group="modal"
                aria-label={`Physical controller mode: ${physicalLabel}. Activate to change`}
                onSelect={cyclePhysicalMode}
                className="flex w-64 items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
              >
                <span>{physicalLabel}</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">›</span>
              </FocusableButton>
            </div>
            <SliderField
              idPrefix="input-pad-deadzone"
              label="Pad stick deadzone (0 to 0.5)"
              value={draft.padDeadzone}
              min={0}
              max={0.5}
              step={0.01}
              format={(v) => String(v)}
              onChange={(v) => update({ padDeadzone: v })}
            />
          </div>

          <div className="flex flex-col gap-[var(--sp-3)]">
            <h3 className="text-[length:var(--text-base)] font-semibold">Physical pads</h3>
            <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
              Capture needs a running runtime. Start test mode below first, then use Capture from
              pad and press a button on the pad.
            </p>
            {captureMessage && (
              <p aria-live="polite" className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                {captureMessage}
              </p>
            )}
            {devices.length === 0 ? (
              <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                No physical pads detected. Connect a pad, then reopen this editor to map it.
              </p>
            ) : (
              devices.map((device) => {
                const mapping = draft.padMappings.find((m) => m.device === device);
                const capturing = capturingDevice === device;
                return (
                  <div key={device} className="flex flex-col gap-[var(--sp-1)]">
                    <div className="flex flex-wrap items-center gap-[var(--sp-3)]">
                      <h4 className="min-w-0 flex-1 truncate text-[length:var(--text-sm)] font-semibold">
                        {device}
                      </h4>
                      <FocusableButton
                        id={`input-capture-${slugify(device)}`}
                        group="modal"
                        aria-label={
                          capturing
                            ? `Stop capture on ${device}`
                            : `Capture from pad ${device}. Start test mode below first if capture does not start`
                        }
                        onSelect={() => void startCapture(device)}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-1)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
                      >
                        {capturing ? "Stop capture" : "Capture from pad"}
                      </FocusableButton>
                    </div>
                    {capturing && (
                      <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                        Press a button on {device} now.
                      </p>
                    )}
                    {PAD_BUTTON_SOURCES.map((entry) => (
                      <PadMappingRow
                        key={entry.source}
                        device={device}
                        source={entry.source}
                        label={entry.label}
                        target={
                          mapping?.bindings.find((b) => b.source === entry.source)?.target ?? ""
                        }
                        keysMode={draft.physicalMode === "keys"}
                        captured={captured?.device === device && captured.source === entry.source}
                        onTargetChange={setPadTarget}
                      />
                    ))}
                  </div>
                );
              })
            )}
          </div>

          {errorText &&
            (() => {
              const friendly = friendlyInputError(errorText);
              return friendly ? (
                <p className="text-[length:var(--text-sm)] text-[var(--warning)]">
                  {friendly.title}. {friendly.detail}
                </p>
              ) : (
                <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{errorText}</p>
              );
            })()}

          <div className="flex flex-wrap items-center gap-[var(--sp-2)] border-t border-[var(--border)] pt-[var(--sp-4)]">
            <FocusableButton
              id="input-reset-default"
              group="modal"
              onSelect={() => {
                setDraft(defaultInputProfile());
                setListeningTarget(null);
                setCaptured(null);
                setCaptureMessage(null);
              }}
              className="mr-auto rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]"
            >
              Reset to default profile
            </FocusableButton>
            <FocusableButton
              id="input-editor-cancel"
              group="modal"
              onSelect={onClose}
              className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)]"
            >
              Cancel
            </FocusableButton>
            <FocusableButton
              id="input-editor-save"
              group="modal"
              disabled={save.isPending}
              onSelect={() => save.mutate()}
              className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50"
            >
              Save bindings
            </FocusableButton>
          </div>
        </div>
      )}
    </Modal>
  );
}

