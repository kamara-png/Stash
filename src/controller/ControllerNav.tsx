import { getCurrentWindow } from "@tauri-apps/api/window";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { isPlayStationGamepad, rumble, useGamepad } from "./gamepad";
import type { GamepadAction } from "./gamepad";
import { oskShortcut } from "./oskBridge";
import { getFocusedId, moveFocus, moveGroup, optionsFocused, selectFocused } from "./registry";
import { api } from "../lib/api";
import { playBack, playMove, playOpen, playSelect, setSoundsEnabled } from "../lib/sounds";
import { useUiStore } from "../store/uiStore";
import type { GlyphOverride } from "../store/uiStore";

const TABS = ["/library", "/news", "/settings"] as const;

/** Friendly device name for the drawer status line. */
function friendlyControllerLabel(id: string): string {
  if (isPlayStationGamepad(id)) return "PlayStation controller";
  if (/xbox|microsoft/i.test(id)) return "Xbox controller";
  return "Generic controller";
}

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
    if (value === "auto" || value === "xbox" || value === "playstation" || value === "generic") {
      setGlyphOverride(value as GlyphOverride);
    }
  }, [settings?.buttonGlyphs, setGlyphOverride]);

  useEffect(() => {
    setSoundsEnabled(settings?.interfaceSounds !== false);
  }, [settings?.interfaceSounds]);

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
          if (state.wifiMenuOpen) {
            state.setWifiMenuOpen(false);
            return;
          }
          if (state.clockMenuOpen) {
            state.setClockMenuOpen(false);
            return;
          }
          if (state.bellMenuOpen) {
            state.setBellMenuOpen(false);
            return;
          }
          if (state.qamOpen) {
            state.setQamOpen(false);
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
          // Local modals (Modal component) handle Back themselves via Esc;
          // do not also navigate away underneath them.
          if (document.querySelector('[data-overlay="modal"]')) return;
          // Card context menus are local state: ask them to close first.
          if (document.querySelector("[data-context-menu]")) {
            window.dispatchEvent(new CustomEvent("stash:close-context-menu"));
            return;
          }
          // On Home, Back opens the hamburger menu; elsewhere it goes back.
          if (location.pathname === "/library") {
            state.setDrawerOpen(true);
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
          }
          break;
        case "tabPrev":
        case "tabNext": {
          if (state.osk) return;
          // Pages (Big Art home tabs) may claim LB/RB before route cycling.
          const handled =
            action === "tabNext"
              ? state.pageActions.tabNext?.()
              : state.pageActions.tabPrev?.();
          if (handled) return;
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
          } else if (state.wifiMenuOpen) {
            state.setWifiMenuOpen(false);
          } else if (state.clockMenuOpen) {
            state.setClockMenuOpen(false);
          } else if (state.bellMenuOpen) {
            state.setBellMenuOpen(false);
          } else if (state.qamOpen) {
            state.setQamOpen(false);
          } else if (document.querySelector('[data-overlay="modal"]') && !state.activeModal) {
            window.dispatchEvent(new CustomEvent("stash:close-modal"));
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

  const moveWithSound = useCallback((direction: Parameters<typeof moveFocus>[0]) => {
    const before = getFocusedId();
    moveFocus(direction);
    if (getFocusedId() !== before) playMove();
  }, []);

  const handlers = useMemo(
    () => ({
      onDirection: (direction: Parameters<typeof moveFocus>[0]) => {
        const state = useUiStore.getState();
        if (state.inputMode !== "controller") state.setInputMode("controller");
        moveWithSound(direction);
      },
      onAction: (action: GamepadAction) => {
        const state = useUiStore.getState();
        if (state.inputMode !== "controller") state.setInputMode("controller");
        if (action === "select") playSelect();
        else if (action === "back") playBack();
        else if (action === "menu") playOpen();
        else if (action === "tabPrev" || action === "tabNext") playMove();
        dispatch(action);
      },
      onScroll: (deltaY: number) => {
        document.getElementById("main-scroll")?.scrollBy({ top: deltaY });
      },
      onConnected: (id: string) => {
        const state = useUiStore.getState();
        state.setControllerKind(isPlayStationGamepad(id) ? "playstation" : "xbox");
        state.setControllerLabel(friendlyControllerLabel(id));
        state.setInputMode("controller");
        if (settings?.bigPictureOnController) state.setBigPicture(true);
      },
      onDisconnected: () => {
        // Keep the current focus, just switch back to the mouse.
        const state = useUiStore.getState();
        state.setControllerLabel(null);
        state.setInputMode("mouse");
      },
    }),
    [dispatch, moveWithSound, settings?.bigPictureOnController],
  );

  useGamepad(handlers);

  // A pad connected before the app launched may not fire an event we catch;
  // check once on mount so the drawer status is right from the start.
  useEffect(() => {
    const pad = (navigator.getGamepads?.() ?? []).find(Boolean);
    if (!pad) return;
    const state = useUiStore.getState();
    if (!state.controllerLabel) {
      state.setControllerKind(isPlayStationGamepad(pad.id) ? "playstation" : "xbox");
      state.setControllerLabel(friendlyControllerLabel(pad.id));
    }
  }, []);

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

      // While the on-screen keyboard is open, physical typing feeds it too.
      if (
        state.osk &&
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        oskShortcut({ char: event.key });
        return;
      }

      if (event.key === "F1") {
        event.preventDefault();
        state.toggleQam();
        return;
      }

      switch (event.key) {
        case "ArrowUp":
          event.preventDefault();
          moveWithSound("up");
          break;
        case "ArrowDown":
          event.preventDefault();
          moveWithSound("down");
          break;
        case "ArrowLeft":
          event.preventDefault();
          moveWithSound("left");
          break;
        case "ArrowRight":
          event.preventDefault();
          moveWithSound("right");
          break;
        case "Enter":
          event.preventDefault();
          playSelect();
          selectFocused();
          break;
        case "Backspace":
          event.preventDefault();
          playBack();
          dispatch("back");
          break;
        case "Tab":
          event.preventDefault();
          playMove();
          moveGroup(event.shiftKey);
          break;
      }
      if (state.inputMode !== "keyboard" && state.inputMode !== "controller") {
        state.setInputMode("keyboard");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, moveWithSound]);

  // Mouse clicks on controls get the same soft click as controller selects.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = (event.target as HTMLElement).closest(
        "[data-focusable], button, a",
      );
      if (target) playSelect();
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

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
