/**
 * Friendly explanations for Stash Input setup failures. The backend already
 * humanises what it can; this is the safety net so a raw daemon string
 * (HTTP codes, "exec: ... not found in %PATH%") never reaches the user.
 * Returns null for errors that are not recognisable Stash Input setup
 * problems, so callers can show their normal error treatment.
 */
export interface InputErrorExplanation {
  title: string;
  detail: string;
}

const USBIP_INSTALL =
  "Install usbip-win2 from github.com/vadimgrn/usbip-win2 (as administrator), then try again.";

export function friendlyInputError(message: string): InputErrorExplanation | null {
  const lower = message.toLowerCase();
  // Already humanised by the backend (friendly_input_error): keep it in a
  // guidance panel instead of falling back to raw red error text.
  if (lower.includes("needs one more piece")) {
    return { title: "One more piece is needed for the virtual pad", detail: message };
  }
  if (lower.includes("couldn't be created") || lower.includes("never showed it as an xbox")) {
    return { title: "The virtual pad couldn't be created", detail: message };
  }
  if (lower.includes("started but didn't respond") || lower.includes("viiper started but")) {
    return { title: "VIIPER didn't respond", detail: message };
  }
  if (lower.includes("install usbip-win2") || lower.includes("usbip-win2 tool")) {
    return { title: "Stash Input needs the usbip-win2 tool", detail: message };
  }
  if (lower.includes("usbip") && (lower.includes("not found") || lower.includes("could not find"))) {
    return {
      title: "One more piece is needed for the virtual pad",
      detail: `VIIPER creates the pad with the usbip tool, and it isn't on this PC yet. ${USBIP_INSTALL} Controls lists the full setup status.`,
    };
  }
  if (lower.includes("auto-attach") || lower.includes("409")) {
    return {
      title: "The virtual pad couldn't be created",
      detail: `Make sure the usbip-win2 driver is installed. ${USBIP_INSTALL}`,
    };
  }
  if (lower.includes("never appeared") || lower.includes("xinput device")) {
    return {
      title: "Windows didn't show the virtual pad",
      detail: `The pad was created but never appeared as an Xbox controller. Install or repair the usbip-win2 driver. ${USBIP_INSTALL}`,
    };
  }
  if (lower.includes("did not answer")) {
    return {
      title: "VIIPER didn't respond",
      detail: "Close Stash and try again. If it keeps happening, reinstall Stash.",
    };
  }
  if (lower.includes("no executable was found") || lower.includes("viiper is not running")) {
    return {
      title: "VIIPER isn't available",
      detail:
        "The VIIPER daemon that creates the virtual pad isn't running and no copy was found next to Stash. Reinstalling Stash restores it.",
    };
  }
  return null;
}
