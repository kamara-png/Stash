import { getCurrentWindow } from "@tauri-apps/api/window";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { isPlayStationGamepad, rumble, useGamepad } from "./gamepad";
import type { GamepadAction } from "./gamepad";
import { oskShortcut } from "./oskBridge";
import { moveFocus, moveGroup, optionsFocused, selectFocused } from "./registry";
import { api } from "../lib/api";
import { useUiStore } from "../store/uiStore";
import type { GlyphOverride } from "../store/uiStore";

const TABS = ["/library", "/news", "/settings"] as const;

/**
 * Installs the controller and keyboard navigation for the whole app. Mounted
 * once inside the router.
 */
export function ControllerNav() {
  const navigate = useNavigate();
  const location = useLocation();

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const setGlyphOverride = useUiStore((state) => state.setGlyphOverride);
  useEffect(() => {
    const value = typeof settings?.buttonGlyphs === "string" ? settings.buttonGlyphs : "auto";
    if (value === "auto" || value === "xbox" || value === "playstation") {
      setGlyphOverride(value as GlyphOverride);
    }
  }, [settings?.buttonGlyphs, setGlyphOverride]);

  const bigPicture = useUiStore((state) => state.bigPicture);
  useEffect(() => {
    void getCurrentWindow()
      .setFullscreen(bigPicture)
      .catch(() => undefined);
  }, [bigPicture]);

  const dispatch = useCallback(
    (action: GamepadAction) => {
      const state = useUiStore.getState();
      switch (action) {
        case "select":
          selectFocused();
          break;
        case "back":
          if (state.osk) {
            oskShortcut("backspace");
            return;
          }
          if (state.drawerOpen) {
            state.setDrawerOpen(false);
            return;
          }
          if (state.activeModal) {
            state.closeActiveModal();
            return;
          }
          navigate(-1);
          break;
        case "options":
          optionsFocused();
          break;
        case "search":
          if (state.osk) {
            oskShortcut("space");
            return;
          }
          // Focusing the search field opens the on-screen keyboard in
          // controller mode (see useOskInput).
          document.getElementById("app-search")?.focus();
          break;
        case "tabPrev":
        case "tabNext": {
          if (state.osk) return;
          const index = TABS.findIndex((tab) => location.pathname.startsWith(tab));
          const delta = action === "tabNext" ? 1 : TABS.length - 1;
          const next = TABS[((index < 0 ? 0 : index) + delta) % TABS.length];
          navigate(next);
          break;
        }
        case "pageUp":
        case "pageDown": {
          if (state.osk) return;
          const handler =
            action === "pageUp" ? state.pageActions.pageUp : state.pageActions.pageDown;
          if (handler) {
            handler();
          } else {
            document
              .getElementById("main-scroll")
              ?.scrollBy({
                top: window.innerHeight * 0.8 * (action === "pageDown" ? 1 : -1),
                behavior: "smooth",
              });
          }
          break;
        }
        case "view":
          if (!state.osk) state.pageActions.view?.();
          break;
        case "menu":
          if (state.osk) {
            oskShortcut("done");
          } else if (state.activeModal) {
            state.closeActiveModal();
          } else {
            // Same drawer as the header's menu button.
            state.toggleDrawer();
          }
          break;
      }
    },
    [location.pathname, navigate],
  );

  const handlers = useMemo(
    () => ({
      onDirection: (direction: Parameters<typeof moveFocus>[0]) => {
        const state = useUiStore.getState();
        if (state.inputMode !== "controller") state.setInputMode("controller");
        moveFocus(direction);
      },
      onAction: (action: GamepadAction) => {
        const state = useUiStore.getState();
        if (state.inputMode !== "controller") state.setInputMode("controller");
        dispatch(action);
      },
      onScroll: (deltaY: number) => {
        document.getElementById("main-scroll")?.scrollBy({ top: deltaY });
      },
      onConnected: (id: string) => {
        const state = useUiStore.getState();
        state.setControllerKind(isPlayStationGamepad(id) ? "playstation" : "xbox");
        state.setInputMode("controller");
        if (settings?.bigPictureOnController) state.setBigPicture(true);
      },
      onDisconnected: () => {
        // Keep the current focus, just switch back to the mouse.
        useUiStore.getState().setInputMode("mouse");
      },
    }),
    [dispatch, settings?.bigPictureOnController],
  );

  useGamepad(handlers);

  // Keyboard shares the same focus system.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isText =
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.isContentEditable;
      const state = useUiStore.getState();

      if (event.key === "Escape") {
        if (isText) {
          target.blur();
          return;
        }
        event.preventDefault();
        dispatch("back");
        return;
      }
      if (isText) return;

      switch (event.key) {
        case "ArrowUp":
          event.preventDefault();
          moveFocus("up");
          break;
        case "ArrowDown":
          event.preventDefault();
          moveFocus("down");
          break;
        case "ArrowLeft":
          event.preventDefault();
          moveFocus("left");
          break;
        case "ArrowRight":
          event.preventDefault();
          moveFocus("right");
          break;
        case "Enter":
          event.preventDefault();
          selectFocused();
          break;
        case "Backspace":
          event.preventDefault();
          dispatch("back");
          break;
        case "Tab":
          event.preventDefault();
          moveGroup(event.shiftKey);
          break;
      }
      if (state.inputMode !== "keyboard" && state.inputMode !== "controller") {
        state.setInputMode("keyboard");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch]);

  // Any real mouse movement switches back to mouse mode.
  useEffect(() => {
    const onMouseMove = () => {
      const state = useUiStore.getState();
      if (state.inputMode !== "mouse") state.setInputMode("mouse");
    };
    window.addEventListener("mousemove", onMouseMove);
    return () => window.removeEventListener("mousemove", onMouseMove);
  }, []);

  return null;
}

/** Rumble helper that respects the vibration setting. */
export function useRumble() {
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });
  return useCallback(() => {
    if (settings?.vibration === false) return;
    rumble();
  }, [settings?.vibration]);
}
