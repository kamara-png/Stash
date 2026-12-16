import { open } from "@tauri-apps/plugin-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { FocusableButton } from "./FocusableButton";
import { Modal } from "./Modal";
import { api } from "../lib/api";
import { emptyDraft, useUiStore } from "../store/uiStore";
import type { DetectedGame } from "../types";

type Source = "steam" | "epic" | "folder";

const sourceButton =
  "rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-3)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]";

export function ScanModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [source, setSource] = useState<Source | null>(null);
  const [candidates, setCandidates] = useState<DetectedGame[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const runScan = async (next: Source) => {
    setError(null);
    setSummary(null);
    setScanning(true);
    setSource(next);
    try {
      let found: DetectedGame[];
      if (next === "steam") found = await api.scanSteam();
      else if (next === "epic") found = await api.scanEpic();
      else {
        const picked = await open({ multiple: false, directory: true });
        if (typeof picked !== "string") {
          setScanning(false);
          return;
        }
        found = await api.scanFolder(picked);
      }
      setCandidates(found);
      setSelected(new Set(found.map((_, i) => i)));
      if (found.length === 0) setError("Nothing found there. Try another source or folder.");
    } catch (cause) {
      setCandidates([]);
      setSelected(new Set());
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setScanning(false);
    }
  };

  const toggle = (index: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const addSelected = async () => {
    const chosen = candidates.filter((_, i) => selected.has(i));
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    let added = 0;
    let skipped = 0;
    for (const candidate of chosen) {
      try {
        const game = await api.addGame({
          ...emptyDraft(),
          title: candidate.title,
          launchType: candidate.launchType,
          exePath: candidate.exePath,
          launchUrl: candidate.launchUrl,
          workingDir: candidate.workingDir,
          launchArgs: candidate.launchArgs,
          steamAppId: candidate.steamAppId,
        });
        added += 1;
        void api.refreshMetadata(game.id).catch(() => undefined);
      } catch {
        skipped += 1;
      }
    }
    void queryClient.invalidateQueries({ queryKey: ["games"] });
    setBusy(false);
    pushToast(
      "info",
      `Added ${added} game${added === 1 ? "" : "s"}${skipped > 0 ? `, skipped ${skipped} already in your library` : ""}.`,
    );
    if (added > 0) onClose();
    else setSummary("Nothing was added — those games are already in your library.");
  };

  return (
    <Modal title="Import games already on this PC" onClose={onClose} width="min(760px, 94vw)">
      <p className="mb-[var(--sp-4)] text-[length:var(--text-sm)] text-[var(--text-muted)]">
        Scan your Steam and Epic libraries or a folder of games. Review the list,
        then add everything ticked — artwork downloads afterwards.
      </p>
      <div className="mb-[var(--sp-4)] flex flex-wrap gap-[var(--sp-2)]">
        <FocusableButton id="scan-steam" group="modal" aria-pressed={source === "steam"} onSelect={() => void runScan("steam")} className={`${sourceButton} ${source === "steam" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : ""}`}>
          Steam library
        </FocusableButton>
        <FocusableButton id="scan-epic" group="modal" aria-pressed={source === "epic"} onSelect={() => void runScan("epic")} className={`${sourceButton} ${source === "epic" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : ""}`}>
          Epic library
        </FocusableButton>
        <FocusableButton id="scan-folder" group="modal" aria-pressed={source === "folder"} onSelect={() => void runScan("folder")} className={`${sourceButton} ${source === "folder" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : ""}`}>
          Choose a folder…
        </FocusableButton>
        {candidates.length > 0 && (
          <>
            <FocusableButton id="scan-all" group="modal" onSelect={() => setSelected(new Set(candidates.map((_, i) => i)))} className={sourceButton}>
              Select all
            </FocusableButton>
            <FocusableButton id="scan-none" group="modal" onSelect={() => setSelected(new Set())} className={sourceButton}>
              Select none
            </FocusableButton>
          </>
        )}
      </div>

      {scanning && <p className="text-[var(--text-muted)]">Scanning…</p>}
      {error && <p className="text-[length:var(--text-sm)] text-[var(--danger)]">{error}</p>}
      {summary && <p className="text-[length:var(--text-sm)] text-[var(--text-muted)]">{summary}</p>}

      {candidates.length > 0 && (
        <div className="mb-[var(--sp-4)] max-h-[45vh] overflow-auto rounded-[var(--radius-sm)] border border-[var(--border)]">
          {candidates.map((candidate, index) => {
            const checked = selected.has(index);
            return (
              <FocusableButton
                key={`${candidate.launchType}-${candidate.exePath ?? candidate.launchUrl ?? ""}-${index}`}
                id={`scan-row-${index}`}
                group="modal"
                aria-pressed={checked}
                aria-label={`${candidate.title}, ${candidate.source}`}
                onSelect={() => toggle(index)}
                className="flex w-full items-center gap-[var(--sp-3)] border-b border-[var(--border)] px-[var(--sp-3)] py-[var(--sp-2)] text-left last:border-0 hover:bg-[var(--surface-hover)]"
              >
                <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border text-[length:var(--text-xs)] ${checked ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]" : "border-[var(--border-strong)]"}`}>
                  {checked ? "✓" : ""}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[length:var(--text-sm)] font-medium">{candidate.title}</span>
                  <span className="block truncate text-[length:var(--text-xs)] text-[var(--text-muted)]">
                    {candidate.exePath ?? candidate.launchUrl ?? ""}
                  </span>
                </span>
                <span className="shrink-0 rounded-[var(--radius-pill)] bg-[var(--surface-2)] px-[var(--sp-2)] py-[var(--sp-1)] text-[length:var(--text-xs)] text-[var(--text-muted)]">
                  {candidate.source}
                </span>
              </FocusableButton>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-[var(--sp-2)]">
        <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
          {candidates.length > 0 ? `${selected.size} of ${candidates.length} selected` : ""}
        </span>
        <div className="flex gap-[var(--sp-2)]">
          <FocusableButton id="scan-cancel" group="modal" onSelect={onClose} className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] hover:bg-[var(--surface-hover)]">
            Cancel
          </FocusableButton>
          <FocusableButton id="scan-add" group="modal" disabled={busy || selected.size === 0} onSelect={() => void addSelected()} className="rounded-[var(--radius-sm)] bg-[var(--accent)] px-[var(--sp-4)] py-[var(--sp-2)] text-[length:var(--text-sm)] font-semibold text-[var(--accent-ink)] disabled:opacity-50">
            {busy ? "Adding…" : `Add ${selected.size} game${selected.size === 1 ? "" : "s"}`}
          </FocusableButton>
        </div>
      </div>
    </Modal>
  );
}
