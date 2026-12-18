# Third-party components shipped with Stash

## VIIPER server (viiper-windows-amd64.exe, v0.10.1)

- Project: https://github.com/Alia5/VIIPER
- Licence: GNU General Public License v3.0 (see VIIPER-GPL-3.0.txt in this
  folder). Copyright: the VIIPER contributors.
- Stash ships the unmodified upstream release binary as a separate sidecar
  process and talks to it only over its public TCP management/device API
  (port 3242). No VIIPER server code is linked into Stash.
- Corresponding source for the exact binary shipped: the v0.10.1 source tag
  at https://github.com/Alia5/VIIPER/tree/v0.10.1 . This README section is
  the written offer of that source under GPLv3 section 6 for three years
  from the release date of the Stash version that bundles it.
- Stash starts the sidecar with `--update-notify=none` and never installs
  anything elevated.

## viiper-client Rust crate (linked into Stash)

- Licence: MIT. Copyright: the VIIPER contributors.
- Used only as a client of the public TCP protocol above.

## usbip-win2 driver (NOT shipped, NOT installed by Stash)

- Project: https://github.com/vadimgrn/usbip-win2 (BSD-2-Clause)
- VIIPER on Windows needs this signed kernel driver to present the virtual
  USB Xbox 360 pad. Installing it needs administrator rights and may need a
  reboot. Stash never installs it and never bundles its installer; it only
  detects VIIPER/driver absence and explains what to install, after the
  user explicitly agrees.

## gilrs Rust crate (linked into Stash)

- Licence: Apache-2.0 / MIT. Used to read physical controllers.

## HidHide (NOT shipped, NOT installed by Stash)

- Project: https://github.com/nefarius/HidHide (MIT)
- Optional driver that hides a physical pad from games. Installing it
  needs administrator rights. Stash only detects an existing install and
  calls its CLI (unprivileged) when the user asks to cloak, and always
  restores visibility on exit.
