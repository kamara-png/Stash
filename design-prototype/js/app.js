/* Stash prototype: state, hash router, shell, actions and focus navigation. */
(function () {
  const D = window.DATA;
  const S = window.SCREENS;
  const appEl = document.getElementById("app");
  const gameById = (id) => D.games.find((g) => g.id === id);
  const money = (cents) => "$" + (cents / 100).toFixed(2);

  const STATE = (window.STATE = {
    route: "loading",
    params: {},
    loginError: false,
    cart: [],
    search: "",
    filters: { genre: null, price: null, rating: false, controller: false },
    view: "grid",
    sort: "recent",
    collection: "All",
    libraryEmpty: false,
    payment: "card",
    diskError: false,
    installProgress: 0,
    overlay: false,
    launching: true,
    settingsTab: "account",
    settings: {
      reducedMotion: false,
      backdrop: true,
      controllerHints: true,
      rumble: true,
      bigPictureOnConnect: false,
      notifInvites: true,
      notifSales: true,
      notifDownloads: true,
      notifNewsletter: false,
      language: "English",
      newsEnglish: true,
    },
    privacy: {},
    exitChoice: "tray",
    notifications: D.notifications.map((n) => ({ ...n })),
    loadingStore: true,
    storeLoaded: false,
    updateProgress: 62,
    wishlist: [],
    downloadActive: true,
    // Demo free space. Small installs fit; a 34 GB game does not.
    diskFreeGb: 24,
  });

  /* ----------------------------- icons ----------------------------- */
  const icons = {
    store: '<path d="M4 8h16l-1.2 11a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8L4 8Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
    library: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    community: '<path d="M21 12a8 8 0 0 1-8 8H6l-3 2 1-4a8 8 0 1 1 17-6Z"/>',
    friends: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15 20a5 5 0 0 1 6-4.9"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.6 12h11L21 8H7"/>',
    guide: '<path d="M4 5h9a4 4 0 0 1 4 4v10H8a4 4 0 0 0-4 4V5Z"/><path d="M20 5h-3"/>',
    flow: '<circle cx="5" cy="6" r="2.4"/><circle cx="19" cy="6" r="2.4"/><circle cx="12" cy="18" r="2.4"/><path d="M7.4 6h9.2M6 8l5 8M18 8l-5 8"/>',
    exit: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M9 8l-4 4 4 4"/><path d="M5 12h10"/>',
  };
  const icon = (name) =>
    `<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ""}</svg>`;

  /* ----------------------------- router ----------------------------- */
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const parts = raw.split("/").filter(Boolean);
    if (parts.length === 0) return { route: "loading", params: {} };
    switch (parts[0]) {
      case "loading":
        return { route: "loading", params: {} };
      case "update":
        return { route: "update", params: {} };
      case "signin":
        return { route: "signin", params: {} };
      case "store":
        return parts[1] === "game" && parts[2]
          ? { route: "game", params: { id: parts[2] } }
          : { route: "store", params: {} };
      case "cart":
        return { route: "cart", params: {} };
      case "checkout":
        return parts[1] === "confirm"
          ? { route: "confirm", params: {} }
          : { route: "checkout", params: {} };
      case "installing":
        return { route: "installing", params: {} };
      case "library":
        return parts[1] === "game" && parts[2]
          ? { route: "libraryDetail", params: { id: parts[2] } }
          : { route: "library", params: {} };
      case "launch":
        return { route: "launch", params: { id: parts[1] || "emberfall" } };
      case "profile":
        return { route: "profile", params: {} };
      case "notifications":
        return { route: "notifications", params: {} };
      case "settings":
        return { route: "settings", params: { tab: parts[1] } };
      case "exit":
        return { route: "exit", params: {} };
      case "closing":
        return { route: "closing", params: {} };
      case "community":
        return { route: "community", params: {} };
      case "friends":
        return { route: "friends", params: {} };
      case "style-guide":
        return { route: "styleGuide", params: {} };
      case "flow":
        return { route: "flow", params: {} };
      default:
        return { route: "store", params: {} };
    }
  }

  const SHELL_ROUTES = new Set([
    "store", "game", "cart", "checkout", "confirm", "library",
    "libraryDetail", "profile", "notifications", "settings", "exit",
    "community", "friends", "styleGuide", "flow",
  ]);

  /* ----------------------------- shell ----------------------------- */
  function railItem(label, iconName, hash, active) {
    return `<button class="rail-item ${active ? "active" : ""}" data-focusable data-action="go:${hash}">
      ${icon(iconName)}<span>${label}</span></button>`;
  }

  function shellLayout(content) {
    const route = STATE.route;
    const unread = STATE.notifications.filter((n) => n.unread).length;
    const online = D.friends.filter((f) => f.online);
    return `
      <div class="shell">
        <aside class="rail">
          <div class="rail-brand"><div class="rail-logo">S</div><div class="rail-name">Stash</div></div>
          <nav class="rail-nav">
            ${railItem("Store", "store", "#/store", ["store", "game"].includes(route))}
            ${railItem("Library", "library", "#/library", ["library", "libraryDetail"].includes(route))}
            ${railItem("Community", "community", "#/community", route === "community")}
            ${railItem("Friends", "friends", "#/friends", route === "friends")}
          </nav>
          <div class="rail-footer">
            ${railItem("Style guide", "guide", "#/style-guide", route === "styleGuide")}
            ${railItem("Flow map", "flow", "#/flow", route === "flow")}
            ${railItem("Exit Stash", "exit", "#/exit", route === "exit")}
            <div class="rail-hint">Prototype · 1440 × 900<br/>Adapts to 1024 × 640</div>
          </div>
        </aside>

        <header class="topbar">
          <div class="search">
            ${icon("search")}
            <input id="global-search" placeholder="Search games, studios, genres…" value="${STATE.search.replace(/"/g, "&quot;")}" autocomplete="off" aria-label="Search" />
          </div>
          <div class="topbar-actions">
            <button class="icon-btn" data-focusable data-action="go:#/notifications" aria-label="Notifications">
              ${icon("bell")}${unread ? `<span class="badge-dot">${unread}</span>` : ""}
            </button>
            <button class="icon-btn" data-focusable data-action="go:#/cart" aria-label="Cart">
              ${icon("cart")}${STATE.cart.length ? `<span class="badge-dot">${STATE.cart.length}</span>` : ""}
            </button>
            <button class="profile-btn" data-focusable data-action="go:#/profile">
              <span class="avatar accent">N</span>
              <span class="small" style="font-weight:600">${D.user.name}</span>
            </button>
          </div>
        </header>

        <main class="content" id="content">${content}</main>

        <footer class="bottombar">
          <button class="download-mini" data-focusable data-action="go:#/library">
            <div style="width:34px;height:44px;border-radius:6px;background:linear-gradient(150deg,#8A3B2A,#2E1730);flex:none"></div>
            <div class="meta">
              <div class="title">Emberfall</div>
              <div class="sub">Downloading · 62% · 18 min left</div>
              <div class="ember thin" style="margin-top:5px"><i style="--p:62%"></i></div>
            </div>
          </button>
          <button class="friends-online" data-focusable data-action="go:#/friends">
            <span class="avatar-stack">
              ${online.map((f) => `<span class="avatar sm" style="background:linear-gradient(140deg, ${f.accent}, #3b2e4e)">${f.name[0].toUpperCase()}</span>`).join("")}
            </span>
            <span>${online.length} friends online</span>
          </button>
        </footer>
      </div>`;
  }

  /* ----------------------------- render ----------------------------- */
  const screenFor = {
    loading: () => S.loading(),
    update: () => S.update(),
    signin: () => S.signin(),
    store: () => S.store(),
    game: (p) => S.game(p.id),
    cart: () => S.cart(),
    checkout: () => S.checkout(),
    confirm: () => S.confirm(),
    installing: () => S.installing(),
    library: () => S.library(),
    libraryDetail: (p) => S.libraryDetail(p.id),
    launch: (p) => S.launch(p.id),
    profile: () => S.profile(),
    notifications: () => S.notifications(),
    settings: () => S.settings(),
    exit: () => S.exit(),
    closing: () => S.closing(),
    community: () => S.community(),
    friends: () => S.friends(),
    styleGuide: () => S.styleGuide(),
    flow: () => S.flow(),
  };

  let lastRoute = null;

  function render() {
    const parsed = parseHash();
    STATE.route = parsed.route;
    STATE.params = parsed.params;
    if (parsed.route === "settings" && parsed.params.tab) STATE.settingsTab = parsed.params.tab;

    const content = screenFor[parsed.route](parsed.params);
    appEl.innerHTML = SHELL_ROUTES.has(parsed.route) ? shellLayout(content) : content;

    bindInputs();
    initFocus();

    if (parsed.route !== lastRoute) {
      lastRoute = parsed.route;
      onRouteEnter(parsed.route);
    }
  }

  function rerender() {
    render();
  }

  /* Restore focus to the control that triggered an action after re-render. */
  let pendingFocusAction = null;
  function rerenderPreservingFocus(action) {
    pendingFocusAction = action || null;
    render();
  }

  function onRouteEnter(route) {
    if (route === "loading") {
      clearTimeout(timers.loading);
      timers.loading = setTimeout(() => {
        if (STATE.route === "loading") location.hash = "#/update";
      }, 1800);
    }
    if (route === "store" && !STATE.storeLoaded) {
      STATE.loadingStore = true;
      STATE.storeLoaded = true;
      clearTimeout(timers.store);
      timers.store = setTimeout(() => {
        STATE.loadingStore = false;
        if (STATE.route === "store") render();
      }, 700);
    }
    if (route === "launch") {
      STATE.launching = true;
      STATE.overlay = false;
      clearTimeout(timers.launch);
      timers.launch = setTimeout(() => {
        STATE.launching = false;
        STATE.overlay = true;
        if (STATE.route === "launch") render();
      }, 1600);
    }
  }

  const timers = { loading: null, store: null, launch: null, install: null };

  /* ----------------------------- inputs ----------------------------- */
  function bindInputs() {
    const search = document.getElementById("global-search");
    if (search) {
      search.addEventListener("input", (event) => {
        STATE.search = event.target.value;
        if (STATE.route !== "store") history.replaceState(null, "", "#/store");
        render();
        const again = document.getElementById("global-search");
        if (again) {
          again.focus();
          again.setSelectionRange(again.value.length, again.value.length);
        }
      });
      search.addEventListener("keydown", (event) => {
        if (event.key === "Enter") location.hash = "#/store";
      });
    }

    const sort = document.getElementById("lib-sort");
    if (sort) {
      sort.addEventListener("change", (event) => {
        STATE.sort = event.target.value;
        render();
      });
    }

    const language = document.getElementById("language-select");
    if (language) {
      language.addEventListener("change", (event) => {
        STATE.settings.language = event.target.value;
      });
    }
  }

  /* ----------------------------- actions ----------------------------- */
  function handleAction(action) {
    const [verb, ...rest] = action.split(":");
    const arg = rest.join(":");
    switch (verb) {
      case "go":
        location.hash = arg;
        break;
      case "game":
        location.hash = `#/store/game/${arg}`;
        break;
      case "library-game":
        location.hash = `#/library/game/${arg}`;
        break;
      case "add-cart":
        if (!STATE.cart.includes(arg)) {
          STATE.cart.push(arg);
          toast(`${gameById(arg).title} added to your cart.`);
        } else {
          toast("That game is already in your cart.", "info");
        }
        break;
      case "remove-cart":
        STATE.cart = STATE.cart.filter((id) => id !== arg);
        break;
      case "wishlist": {
        const g = gameById(arg);
        if (STATE.wishlist.includes(arg)) {
          STATE.wishlist = STATE.wishlist.filter((id) => id !== arg);
          toast(`${g.title} removed from your wishlist.`, "info");
        } else {
          STATE.wishlist.push(arg);
          toast(`${g.title} added to your wishlist.`);
        }
        break;
      }
      case "filter": {
        const key = rest[0];
        const value = rest.slice(1).join(":");
        if (key === "rating" || key === "controller") STATE.filters[key] = !STATE.filters[key];
        else STATE.filters[key] = value || null;
        break;
      }
      case "view":
        STATE.view = arg;
        break;
      case "clear-filters":
        STATE.filters = { genre: null, price: null, rating: false, controller: false };
        STATE.search = "";
        break;
      case "collection":
        STATE.collection = arg;
        break;
      case "toggle-empty":
        STATE.libraryEmpty = !STATE.libraryEmpty;
        break;
      case "payment":
        STATE.payment = arg;
        break;
      case "place-order":
        location.hash = "#/checkout/confirm";
        break;
      case "install":
        startInstall();
        break;
      case "play":
        location.hash = `#/launch/${arg}`;
        break;
      case "open-overlay":
        STATE.overlay = true;
        break;
      case "close-overlay":
        STATE.overlay = false;
        break;
      case "stop-game":
        STATE.overlay = false;
        toast("Emberfall closed. Session saved.", "info");
        location.hash = "#/library";
        break;
      case "sign-in":
        STATE.loginError = false;
        location.hash = "#/store";
        break;
      case "failed-signin":
        STATE.loginError = true;
        location.hash = "#/signin";
        break;
      case "notif-read-all":
        STATE.notifications.forEach((n) => (n.unread = false));
        break;
      case "notif": {
        const n = STATE.notifications.find((item) => item.id === arg);
        if (n) n.unread = false;
        if (arg === "n1") location.hash = "#/friends";
        else if (arg === "n2") location.hash = "#/store";
        else location.hash = "#/library";
        break;
      }
      case "settings-tab":
        STATE.settingsTab = arg;
        location.hash = `#/settings/${arg}`;
        break;
      case "toggle-setting":
        STATE.settings[arg] = !STATE.settings[arg];
        if (arg === "reducedMotion") applyReducedMotion();
        if (arg === "backdrop") applyBackdrop();
        break;
      case "privacy":
        STATE.privacy[arg] = !(STATE.privacy[arg] ?? true);
        break;
      case "exit-choice":
        STATE.exitChoice = arg;
        break;
      case "sign-out":
        location.hash = "#/signin";
        break;
      case "restart":
        resetSession();
        location.hash = "#/loading";
        break;
      case "quit-window":
        toast("A prototype tab cannot close itself. Close the tab when you're done.", "info");
        break;
      case "toast":
        toast(arg, "info");
        break;
      case "accent":
        document.documentElement.style.setProperty("--accent", arg);
        toast("Accent updated for this session.");
        break;
      default:
        break;
    }
    rerenderPreservingFocus(action);
  }

  function resetSession() {
    STATE.cart = [];
    STATE.search = "";
    STATE.overlay = false;
    STATE.loginError = false;
    STATE.diskError = false;
    STATE.filters = { genre: null, price: null, rating: false, controller: false };
    STATE.storeLoaded = false;
    lastRoute = null;
  }

  function startInstall() {
    const cart = STATE.cart.map(gameById).filter(Boolean);
    const needed = cart.reduce((sum, g) => sum + g.sizeGb, 0);
    if (needed > STATE.diskFreeGb) {
      STATE.diskError = true;
      render();
      return;
    }
    STATE.diskError = false;
    STATE.installProgress = 0;
    location.hash = "#/installing";
    clearInterval(timers.install);
    timers.install = setInterval(() => {
      STATE.installProgress = Math.min(100, STATE.installProgress + 7);
      if (STATE.installProgress >= 100) {
        clearInterval(timers.install);
        cart.forEach((g) => (g.installed = true));
        STATE.cart = [];
        toast("Installation complete. Enjoy!");
        location.hash = "#/library";
      } else if (STATE.route === "installing") {
        render();
      }
    }, 130);
  }

  function applyReducedMotion() {
    document.documentElement.dataset.reducedMotion = String(STATE.settings.reducedMotion);
  }

  function applyBackdrop() {
    document.body.classList.toggle("no-backdrop", !STATE.settings.backdrop);
  }

  /* ----------------------------- toasts ----------------------------- */
  function toast(message, kind = "info") {
    const root = document.getElementById("toast-root");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.innerHTML = `<span class="dot"></span><span class="msg">${message}</span><button aria-label="Dismiss">✕</button>`;
    el.querySelector("button").addEventListener("click", () => el.remove());
    root.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  /* ----------------------------- focus ----------------------------- */
  let focusables = [];
  let focusedIndex = -1;
  const focusMemo = {};

  const focusKey = () => STATE.route + "|" + (STATE.params.id || "");

  function initFocus() {
    focusables = [...document.querySelectorAll("[data-focusable]")].filter(
      (el) => el.offsetParent !== null || el.getClientRects().length > 0,
    );
    const wanted = pendingFocusAction;
    pendingFocusAction = null;
    let index = wanted ? focusables.findIndex((el) => el.dataset.action === wanted) : -1;
    if (index < 0) {
      const remembered = focusMemo[focusKey()];
      index = remembered ? focusables.findIndex((el) => el.dataset.action === remembered) : -1;
    }
    if (index < 0) index = 0;
    setFocus(index, false);
  }

  function setFocus(index, scroll = true) {
    if (focusedIndex >= 0 && focusables[focusedIndex]) {
      focusables[focusedIndex].classList.remove("focus-ring");
    }
    focusedIndex = index;
    const el = focusables[index];
    if (!el) return;
    el.classList.add("focus-ring");
    focusMemo[focusKey()] = el.dataset.action || "";
    el.focus({ preventScroll: true });
    if (scroll) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }

  function centerOf(rect) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function moveFocus(direction) {
    if (focusables.length === 0) return;
    if (focusedIndex < 0) {
      setFocus(0);
      return;
    }
    const current = focusables[focusedIndex].getBoundingClientRect();
    const a = centerOf(current);
    let best = null;
    let bestScore = Infinity;
    focusables.forEach((el, index) => {
      if (index === focusedIndex) return;
      const b = centerOf(el.getBoundingClientRect());
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      let primary;
      let secondary;
      if (direction === "left") { primary = -dx; secondary = Math.abs(dy); }
      else if (direction === "right") { primary = dx; secondary = Math.abs(dy); }
      else if (direction === "up") { primary = -dy; secondary = Math.abs(dx); }
      else { primary = dy; secondary = Math.abs(dx); }
      if (primary <= 4) return;
      const score = primary + secondary * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = index;
      }
    });
    if (best !== null) setFocus(best);
  }

  function cycleFocus(delta) {
    if (focusables.length === 0) return;
    const next = (focusedIndex + delta + focusables.length) % focusables.length;
    setFocus(next);
  }

  function activateFocused() {
    const el = focusables[focusedIndex];
    if (el) el.click();
  }

  /* ----------------------------- events ----------------------------- */
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    if (STATE.route === "loading" && !event.target.closest("[data-action]")) {
      location.hash = "#/update";
      return;
    }

    // Keep mouse focus in sync with the virtual focus.
    const index = focusables.indexOf(target);
    if (index >= 0 && index !== focusedIndex) setFocus(index, false);

    handleAction(target.dataset.action);
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isInput = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

    if (event.key === "Escape") {
      if (isInput) {
        target.blur();
        return;
      }
      history.back();
      return;
    }
    if (isInput) return;

    switch (event.key) {
      case "ArrowUp": event.preventDefault(); moveFocus("up"); break;
      case "ArrowDown": event.preventDefault(); moveFocus("down"); break;
      case "ArrowLeft": event.preventDefault(); moveFocus("left"); break;
      case "ArrowRight": event.preventDefault(); moveFocus("right"); break;
      case "Enter": case " ": event.preventDefault(); activateFocused(); break;
      case "Tab": event.preventDefault(); cycleFocus(event.shiftKey ? -1 : 1); break;
      default: break;
    }
  });

  // Loading screen: click anywhere skips ahead.
  appEl.addEventListener("click", (event) => {
    if (STATE.route === "loading" && !event.target.closest("[data-action]")) {
      location.hash = "#/update";
    }
  });

  /* ----------------------------- gamepad ----------------------------- */
  const BUTTON_DIRECTIONS = { 12: "up", 13: "down", 14: "left", 15: "right" };
  let repeat = { direction: null, nextAt: 0 };
  const previousButtons = new Map();

  function pollGamepad(now) {
    requestAnimationFrame(pollGamepad);
    if (document.visibilityState !== "visible" || !document.hasFocus()) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const previous = previousButtons.get(pad.index) || [];
      pad.buttons.forEach((button, index) => {
        if (button.pressed && !previous[index]) {
          if (index === 0) activateFocused();
          else if (index === 1) history.back();
        }
      });
      previousButtons.set(pad.index, pad.buttons.map((b) => b.pressed));

      let direction = null;
      for (const [index, name] of Object.entries(BUTTON_DIRECTIONS)) {
        if (pad.buttons[index]?.pressed) direction = name;
      }
      const [x = 0, y = 0] = pad.axes;
      if (!direction && Math.abs(x) > 0.5) direction = x > 0 ? "right" : "left";
      if (!direction && Math.abs(y) > 0.5) direction = y > 0 ? "down" : "up";

      if (!direction) repeat = { direction: null, nextAt: 0 };
      else if (repeat.direction !== direction) {
        repeat = { direction, nextAt: now + 400 };
        moveFocus(direction);
      } else if (now >= repeat.nextAt) {
        repeat = { direction, nextAt: now + 110 };
        moveFocus(direction);
      }
      break;
    }
  }
  requestAnimationFrame(pollGamepad);

  /* ----------------------------- boot ----------------------------- */
  window.addEventListener("hashchange", render);
  applyReducedMotion();
  if (!location.hash) location.hash = "#/loading";
  render();

  // Expose for debugging in the console only.
  window.STASH = { STATE, render, toast };
})();
