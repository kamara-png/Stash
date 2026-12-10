import { openUrl } from "@tauri-apps/plugin-opener";
import { useQueryClient } from "@tanstack/react-query";

import { api } from "./api";
import { useUiStore } from "../store/uiStore";
import type { NewsItem } from "../types";

/** Marks a news item read and opens it in the default browser. */
export function useNewsActions() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);

  const select = async (item: NewsItem) => {
    try {
      await api.markNewsRead([item.id]);
      await openUrl(item.url);
      void queryClient.invalidateQueries({ queryKey: ["news"] });
      void queryClient.invalidateQueries({ queryKey: ["games"] });
    } catch (cause) {
      pushToast("error", cause instanceof Error ? cause.message : String(cause));
    }
  };

  return { select };
}
