import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type { AppErrorPayload } from "../types";

/** A command error with a stable code the UI can map to a friendly message. */
export class StashError extends Error {
  readonly code: string;

  constructor(payload: AppErrorPayload) {
    super(payload.message);
    this.name = "StashError";
    this.code = payload.code;
  }
}

function isAppError(value: unknown): value is AppErrorPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    "message" in value &&
    typeof (value as AppErrorPayload).code === "string" &&
    typeof (value as AppErrorPayload).message === "string"
  );
}

/** Typed wrapper around Tauri's invoke that normalises typed Rust errors. */
export async function invoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  try {
    return await tauriInvoke<T>(command, args);
  } catch (error) {
    if (isAppError(error)) {
      throw new StashError(error);
    }
    throw new StashError({
      code: "UNKNOWN",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
