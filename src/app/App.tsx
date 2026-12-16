import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";

import { Layout } from "./Layout";
import { ControlsPage } from "../pages/ControlsPage";
import { GamePage } from "../pages/GamePage";
import { LibraryGridPage } from "../pages/LibraryGridPage";
import { LibraryPage } from "../pages/LibraryPage";
import { NewsPage } from "../pages/NewsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { StatsPage } from "../pages/StatsPage";
import { useUiStore } from "../store/uiStore";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false },
  },
});

/** Mirror UI store flags onto <html> so CSS tokens can react to them. */
function RootAttributes() {
  const inputMode = useUiStore((state) => state.inputMode);
  const bigPicture = useUiStore((state) => state.bigPicture);

  useEffect(() => {
    document.documentElement.dataset.inputMode = inputMode;
    document.documentElement.dataset.bigPicture = String(bigPicture);
  }, [inputMode, bigPicture]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RootAttributes />
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/library" replace />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/browse" element={<LibraryGridPage />} />
            <Route path="/game/:id" element={<GamePage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/controls" element={<ControlsPage />} />
            <Route path="/stats" element={<StatsPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
}
