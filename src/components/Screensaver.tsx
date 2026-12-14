import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "../lib/api";
import { artworkOf, artworkSrc } from "../lib/artwork";
import { useUiStore } from "../store/uiStore";

const IDLE_MS = 90_000;
const SLIDE_MS = 12_000;

/**
 * Big Picture screensaver: after 90 seconds without input (mouse, keyboard
 * or gamepad), cycle hero/grid artwork from the library. Any input wakes
 * back to the exact screen that was showing. Controlled by Settings →
 * Home → Screensaver in Big Picture; never starts over a modal, the OSK,
 * the drawer or Quick Access.
 */
export function Screensaver() {
  const bigPicture = useUiStore((state) => state.bigPicture);
  const drawerOpen = useUiStore((state) => state.drawerOpen);
  const qamOpen = useUiStore((state) => state.qamOpen);
  const activeModal = useUiStore((state) => state.activeModal);
  const osk = useUiStore((state) => state.osk);
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const lastActivity = useRef(Date.now());

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });
  const { data: games } = useQuery({
    queryKey: ["games"],
    queryFn: api.listGames,
  });

  const slides = useMemo(() => {
    const urls: string[] = [];
    for (const game of games ?? []) {
      const url = artworkSrc(
        artworkOf(game, "hero") ?? artworkOf(game, "wide") ?? artworkOf(game, "grid"),
      );
      if (url && !urls.includes(url)) urls.push(url);
    }
    return urls;
  }, [games]);

  const enabled = bigPicture && settings?.screensaver !== false && slides.length > 0;
  const blocked = drawerOpen || qamOpen || Boolean(activeModal) || Boolean(osk);

  // Track real input, including gamepad buttons (which emit no DOM events).
  useEffect(() => {
    const bump = () => {
      lastActivity.current = Date.now();
    };
    const throttledMove = () => bump();
    window.addEventListener("pointermove", throttledMove);
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    window.addEventListener("wheel", bump, { passive: true });

    const poll = window.setInterval(() => {
      const now = Date.now();
      if (active) return;
      const pads = navigator.getGamepads?.() ?? [];
      if (pads.some((pad) => pad && pad.buttons.some((button) => button.pressed))) {
        lastActivity.current = now;
        return;
      }
      if (enabled && !blocked && now - lastActivity.current > IDLE_MS) {
        setActive(true);
        setIndex(0);
      }
    }, 2000);

    return () => {
      window.removeEventListener("pointermove", throttledMove);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      window.removeEventListener("wheel", bump);
      window.clearInterval(poll);
    };
  }, [active, enabled, blocked]);

  // Advance the slideshow while active.
  useEffect(() => {
    if (!active || slides.length < 2) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      SLIDE_MS,
    );
    return () => window.clearInterval(timer);
  }, [active, slides.length]);

  // Any input wakes. Capture-phase so the waking press does not also
  // activate whatever sits under the screensaver.
  useEffect(() => {
    if (!active) return;
    const wake = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      lastActivity.current = Date.now();
      setActive(false);
    };
    window.addEventListener("pointerdown", wake, { capture: true });
    window.addEventListener("keydown", wake, { capture: true });
    const poll = window.setInterval(() => {
      const pads = navigator.getGamepads?.() ?? [];
      if (pads.some((pad) => pad && pad.buttons.some((button) => button.pressed))) {
        lastActivity.current = Date.now();
        setActive(false);
      }
    }, 300);
    return () => {
      window.removeEventListener("pointerdown", wake, { capture: true });
      window.removeEventListener("keydown", wake, { capture: true });
      window.clearInterval(poll);
    };
  }, [active]);

  if (!active || slides.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[80] overflow-hidden bg-black"
      role="presentation"
      aria-label="Screensaver. Press any button to return."
    >
      <motion.img
        key={slides[index % slides.length]}
        src={slides[index % slides.length]}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
    </div>
  );
}
