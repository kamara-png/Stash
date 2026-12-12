/* Every screen of the Stash prototype. Each function returns HTML for the
   content area; app.js wraps it in the shell when the route calls for one. */
(function () {
  const D = window.DATA;
  const S = {};
  window.SCREENS = S;

  const gameById = (id) => D.games.find((g) => g.id === id);
  const money = (cents) => "$" + (cents / 100).toFixed(2);
  const finalPrice = (g) => Math.round((g.price * (100 - g.discount)) / 100);
  const stars = (rating) => {
    const n = Math.round(rating);
    return "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
  };
  const ember = (percent, cls = "") =>
    `<div class="ember ${cls}"><i style="--p:${percent}%"></i></div>`;
  const cover = (g, opts = {}) => `
    <div class="cover ${opts.wide ? "wide" : ""}" style="background:linear-gradient(150deg, ${g.c1}, ${g.c2})">
      ${opts.tag ? `<span class="tag ${opts.tagClass || "accent"}">${opts.tag}</span>` : ""}
      <div class="cover-title">${g.title}</div>
    </div>`;
  const priceRow = (g) => {
    if (g.discount > 0) {
      return `<div class="price-row"><span class="discount">-${g.discount}%</span>
        <span class="price-old">${money(g.price)}</span>
        <span class="price">${money(finalPrice(g))}</span></div>`;
    }
    return `<div class="price-row"><span class="price">${money(g.price)}</span></div>`;
  };
  const pageHead = (title, sub, actions = "") => `
    <div class="page-head">
      <div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>
      <div class="page-head-actions">${actions}</div>
    </div>`;
  const tag = (text, cls = "") => `<span class="tag ${cls}">${text}</span>`;

  /* ------------------------------------------------------------------ */
  /* 1. Loading                                                          */
  /* ------------------------------------------------------------------ */
  S.loading = () => `
    <div class="loading">
      <div class="loading-inner">
        <div class="loading-logo">S</div>
        <div class="display" style="font-size:26px">Stash</div>
        ${ember(window.STATE.updateProgress, "thick")}
        <div class="loading-status" id="loading-status">Checking for updates…</div>
        <div class="xs faint">Your library loads after this · click anywhere to skip</div>
        <button class="btn btn-ghost btn-sm mt-2" data-focusable data-action="go:#/update">Skip</button>
      </div>
    </div>`;

  /* ------------------------------------------------------------------ */
  /* 2. Update                                                           */
  /* ------------------------------------------------------------------ */
  S.update = () => `
    <div class="content" style="display:grid;place-items:center">
      <div class="update-card">
        <div class="row row-2">
          <div class="rail-logo" style="width:48px;height:48px">S</div>
          <div class="grow">
            <h2>Stash 0.9.4 is ready</h2>
            <div class="muted small">A new version is available to install.</div>
          </div>
          <span class="version-pill">v0.9.4</span>
        </div>
        <div class="row row-2 muted small">
          <span>Download size: 86 MB</span><span>·</span><span>About 30 seconds on your connection</span>
        </div>
        ${ember(100, "thick")}
        <div class="callout">Stash will restart to finish updating. Any active download resumes automatically afterwards.</div>
        <div class="row row-1" style="justify-content:flex-end">
          <button class="btn btn-ghost" data-focusable data-action="go:#/signin">Restart later</button>
          <button class="btn btn-primary" data-focusable data-action="go:#/signin">Restart now</button>
        </div>
      </div>
    </div>`;

  /* ------------------------------------------------------------------ */
  /* Sign in (with the failed-login state)                               */
  /* ------------------------------------------------------------------ */
  S.signin = () => `
    <div class="content"><div class="signin-wrap"><div class="signin">
      <div class="brand"><div class="rail-logo">S</div><div class="rail-name">Stash</div></div>
      <h2>Welcome back</h2>
      <p class="muted small">Sign in to your Stash account to reach your library.</p>
      <div class="field"><label for="signin-user">Username or email</label>
        <input class="input" id="signin-user" value="nightowl" autocomplete="off" /></div>
      <div class="field"><label for="signin-pass">Password</label>
        <input class="input" id="signin-pass" type="password" value="starlight" autocomplete="off" /></div>
      ${
        window.STATE.loginError
          ? `<div class="callout error"><div><b>We couldn't sign you in.</b><br/>Check your username and password, then try again. If it keeps failing, reset your password from the e-mail you received.</div></div>`
          : ""
      }
      <button class="btn btn-primary btn-block mt-1" data-focusable data-action="sign-in">Sign in</button>
      <div class="row row-2 small muted" style="justify-content:space-between">
        <span>New here? Create an account</span>
        <button class="btn btn-ghost btn-sm" data-focusable data-action="failed-signin">Demo: failed sign-in</button>
      </div>
      <div class="hr-label">or</div>
      <button class="btn btn-secondary btn-block" data-focusable data-action="sign-in">Continue as guest</button>
    </div></div></div>`;

  /* ------------------------------------------------------------------ */
  /* 5. Store / browse & search                                          */
  /* ------------------------------------------------------------------ */
  function filteredGames() {
    const st = window.STATE;
    const f = st.filters;
    const term = st.search.trim().toLowerCase();
    return D.games.filter((g) => {
      if (term) {
        const hay = `${g.title} ${g.genre} ${g.studio} ${g.tagline}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      if (f.genre && g.genre !== f.genre) return false;
      const price = finalPrice(g) / 100;
      if (f.price === "under20" && price >= 20) return false;
      if (f.price === "20to30" && (price < 20 || price > 30)) return false;
      if (f.price === "over30" && price <= 30) return false;
      if (f.rating && g.rating < 4.5) return false;
      if (f.controller && !g.controller) return false;
      return true;
    });
  }

  function storeCard(g) {
    return `<button class="game-card" data-focusable data-action="game:${g.id}">
      ${cover(g, { tag: g.installed ? "Installed" : null, tagClass: "success" })}
      <div class="game-title">${g.title}</div>
      <div class="game-meta"><span>${g.genre}</span><span>·</span><span class="stars">${stars(g.rating)}</span></div>
      ${priceRow(g)}
    </button>`;
  }

  function storeRow(g) {
    return `<button class="game-row" data-focusable data-action="game:${g.id}">
      ${cover(g)}
      <div class="info">
        <div class="title">${g.title}</div>
        <div class="muted small">${g.studio} · ${g.genre}</div>
        <div class="small muted" style="max-width:64ch">${g.tagline}</div>
        <div class="row row-1" style="margin-top:auto">
          <span class="stars">${stars(g.rating)}</span>
          <span class="xs faint">${g.rating.toFixed(1)}</span>
          ${g.controller ? tag("Controller", "success") : ""}
          ${g.installed ? tag("In library") : ""}
          <span class="grow"></span>
          ${priceRow(g)}
        </div>
      </div>
    </button>`;
  }

  const GENRES = [...new Set(D.games.map((g) => g.genre))];

  S.store = () => {
    const st = window.STATE;
    const games = filteredGames();
    const featured = gameById("emberfall");
    const skeleton = `
      <div class="grid-games">
        ${Array.from({ length: 8 }, () => `
          <div class="stack stack-1">
            <div class="skeleton cover-sk"></div>
            <div class="skeleton line"></div>
            <div class="skeleton line short"></div>
          </div>`).join("")}
      </div>`;

    return `
      <section class="store-hero" style="background:linear-gradient(120deg, ${featured.c1}, ${featured.c2} 70%)">
        <div class="store-hero-content">
          <span class="kicker">Featured tonight</span>
          <h1>${featured.title}</h1>
          <p class="desc">${featured.tagline}</p>
          <div class="row row-1 mt-2">
            <button class="btn btn-primary" data-focusable data-action="game:${featured.id}">View game</button>
            <button class="btn btn-secondary" data-focusable data-action="add-cart:${featured.id}">Add to cart · ${money(finalPrice(featured))}</button>
          </div>
        </div>
      </section>

      <div class="filters">
        <span class="chip ${!st.filters.genre ? "active" : ""}" data-focusable data-action="filter:genre:">All genres</span>
        ${GENRES.map((genre) => `<span class="chip ${st.filters.genre === genre ? "active" : ""}" data-focusable data-action="filter:genre:${genre}">${genre}</span>`).join("")}
        <span style="width:8px"></span>
        <span class="chip ${st.filters.price === "under20" ? "active" : ""}" data-focusable data-action="filter:price:under20">Under $20</span>
        <span class="chip ${st.filters.price === "20to30" ? "active" : ""}" data-focusable data-action="filter:price:20to30">$20–$30</span>
        <span class="chip ${st.filters.price === "over30" ? "active" : ""}" data-focusable data-action="filter:price:over30">$30+</span>
        <span class="chip ${st.filters.rating ? "active" : ""}" data-focusable data-action="filter:rating:">Rated 4.5+</span>
        <span class="chip ${st.filters.controller ? "active" : ""}" data-focusable data-action="filter:controller:">Controller support</span>
        <span class="grow"></span>
        <div class="seg">
          <button class="${st.view === "grid" ? "active" : ""}" data-focusable data-action="view:grid">Grid</button>
          <button class="${st.view === "list" ? "active" : ""}" data-focusable data-action="view:list">List</button>
        </div>
      </div>

      ${
        st.loadingStore
          ? skeleton
          : games.length === 0
            ? `<div class="state">
                 <div class="glyph">⌕</div>
                 <h3>No games found</h3>
                 <p class="hint">Nothing matches “${st.search || "these filters"}”. Try a shorter search, or clear the filters to see everything again.</p>
                 <button class="btn btn-secondary" data-focusable data-action="clear-filters">Clear filters</button>
               </div>`
            : st.view === "grid"
              ? `<div class="grid-games">${games.map(storeCard).join("")}</div>`
              : `<div class="stack stack-2">${games.map(storeRow).join("")}</div>`
      }`;
  };

  /* ------------------------------------------------------------------ */
  /* 6. Game page                                                        */
  /* ------------------------------------------------------------------ */
  S.game = (id) => {
    const g = gameById(id) || D.games[0];
    const inWishlist = window.STATE.wishlist.includes(g.id);
    return `
      <div class="game-hero" style="background:linear-gradient(120deg, ${g.c1}, ${g.c2} 75%)">
        <div>
          <div class="row row-1">${tag(g.genre, "accent")}${g.controller ? tag("Controller support", "success") : ""}${g.installed ? tag("In your library") : ""}</div>
          <h1 class="mt-2">${g.title}</h1>
          <div class="studio">${g.studio} · <span class="stars">${stars(g.rating)}</span> ${g.rating.toFixed(1)}</div>
        </div>
      </div>

      <div class="game-layout">
        <div class="stack stack-3">
          <div class="trailer"><button class="play" data-focusable data-action="toast:Trailer playback is not part of this prototype." aria-label="Play trailer">▶</button></div>
          <div class="shots">
            ${[1, 2, 3].map((i) => `<button class="shot" style="background:linear-gradient(${140 + i * 30}deg, ${g.c1}, ${g.c2})" data-focusable data-action="toast:Screenshot ${i} would open full-screen."></button>`).join("")}
          </div>

          <div>
            <div class="hr-label">About this game</div>
            <p class="muted mt-2" style="line-height:1.6">${g.description}</p>
          </div>

          <div>
            <div class="hr-label">System requirements</div>
            <table class="req-table mt-2">
              <thead><tr><th></th><th>Minimum</th><th>Recommended</th></tr></thead>
              <tbody>
                ${["OS", "CPU", "RAM", "GPU", "Storage"].map((key) => `<tr><th>${key}</th><td>${g.min[key]}</td><td>${g.rec[key]}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>

          <div>
            <div class="hr-label">Reviews</div>
            ${g.reviews.map((r) => `<div class="review">
              <div class="avatar sm" style="background:linear-gradient(140deg, var(--accent), #ff8a3c)">${r.who[0].toUpperCase()}</div>
              <div><div class="who">${r.who}<span class="when">${r.when}</span></div>
                <div class="stars">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</div>
                <div class="body">${r.body}</div></div>
            </div>`).join("")}
          </div>
        </div>

        <aside class="card buy-card">
          ${cover(g, { tag: g.discount > 0 ? `-${g.discount}%` : null, tagClass: "success" })}
          <div class="row row-1" style="align-items:baseline">
            <div class="big-price">${money(finalPrice(g))}</div>
            ${g.discount > 0 ? `<span class="price-old">${money(g.price)}</span>` : ""}
          </div>
          ${g.installed
            ? `<button class="btn btn-primary btn-block" data-focusable data-action="go:#/library">In your library · Open</button>`
            : `<button class="btn btn-primary btn-block" data-focusable data-action="add-cart:${g.id}">Add to cart</button>`}
          <button class="btn btn-secondary btn-block" data-focusable data-action="wishlist:${g.id}">${inWishlist ? "♥ In your wishlist" : "♡ Add to wishlist"}</button>
          <div class="divider"></div>
          <div class="small muted stack stack-1">
            <div class="row row-1"><b style="color:var(--text)">Developer</b><span class="grow"></span>${g.studio}</div>
            <div class="row row-1"><b style="color:var(--text)">Release</b><span class="grow"></span>2026</div>
            <div class="row row-1"><b style="color:var(--text)">Size</b><span class="grow"></span>${g.sizeGb} GB</div>
            <div class="row row-1"><b style="color:var(--text)">Controller</b><span class="grow"></span>${g.controller ? "Yes" : "No"}</div>
          </div>
        </aside>
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 7. Cart, checkout, confirmation                                     */
  /* ------------------------------------------------------------------ */
  S.cart = () => {
    const cart = window.STATE.cart.map(gameById).filter(Boolean);
    if (cart.length === 0) {
      return `${pageHead("Your cart", "Games you add from the store land here.")}
        <div class="state">
          <div class="glyph">🛒</div>
          <h3>Your cart is empty</h3>
          <p class="hint">Head back to the store and add something warm to the pile.</p>
          <button class="btn btn-primary" data-focusable data-action="go:#/store">Browse the store</button>
        </div>`;
    }
    const subtotal = cart.reduce((sum, g) => sum + finalPrice(g), 0);
    return `${pageHead("Your cart", `${cart.length} ${cart.length === 1 ? "game" : "games"} · prices include the current sale.`)}
      <div class="cart-layout">
        <div class="stack stack-2">
          ${cart.map((g) => `<div class="cart-item">
            <div style="width:64px">${cover(g)}</div>
            <div class="grow">
              <div style="font-weight:700">${g.title}</div>
              <div class="muted small">${g.studio} · ${g.genre}</div>
            </div>
            <div class="stack stack-1" style="align-items:flex-end">
              ${priceRow(g)}
              <button class="btn btn-ghost btn-sm" data-focusable data-action="remove-cart:${g.id}">Remove</button>
            </div>
          </div>`).join("")}
        </div>
        <aside class="card summary">
          <h4>Order summary</h4>
          <div class="summary-row"><span>Subtotal</span><span>${money(cart.reduce((s, g) => s + g.price, 0))}</span></div>
          <div class="summary-row"><span>Discounts</span><span style="color:var(--success)">−${money(cart.reduce((s, g) => s + (g.price - finalPrice(g)), 0))}</span></div>
          <div class="summary-row"><span>Estimated tax</span><span>${money(Math.round(subtotal * 0.08))}</span></div>
          <div class="summary-row total"><span>Total</span><span>${money(subtotal + Math.round(subtotal * 0.08))}</span></div>
          <button class="btn btn-primary btn-block" data-focusable data-action="go:#/checkout">Continue to checkout</button>
          <button class="btn btn-ghost btn-block" data-focusable data-action="go:#/store">Keep shopping</button>
        </aside>
      </div>`;
  };

  S.checkout = () => {
    const cart = window.STATE.cart.map(gameById).filter(Boolean);
    if (cart.length === 0) return S.cart();
    const subtotal = cart.reduce((sum, g) => sum + finalPrice(g), 0);
    const tax = Math.round(subtotal * 0.08);
    return `${pageHead("Checkout", "One step left. You can review the order on the right.")}
      <div class="cart-layout">
        <div class="stack stack-3">
          <div class="card stack stack-2">
            <h4>Payment method</h4>
            ${[["card", "Stash Wallet · •••• 4821", "Balance $54.10"], ["wallet2", "Night Market Card · •••• 7714", "Visa · expires 08/28"], ["paypal", "Aurora Pay", "Pay with your Aurora Pay account"]]
              .map(([key, name, sub]) => `<button class="pay-option ${window.STATE.payment === key ? "active" : ""}" data-focusable data-action="payment:${key}">
                <span class="radio"></span>
                <span class="grow"><b>${name}</b><br/><span class="muted small">${sub}</span></span>
              </button>`).join("")}
          </div>
          <div class="card stack stack-2">
            <h4>Billing details</h4>
            <div class="row row-2 wrap">
              <div class="field grow"><label>Name on card</label><input class="input" value="Night Owl" /></div>
              <div class="field grow"><label>ZIP / Postal code</label><input class="input" value="94103" /></div>
            </div>
          </div>
          <div class="callout">By placing the order you agree to the Stash Purchase Terms. Codes are delivered instantly and can be refunded within 14 days if unplayed.</div>
        </div>
        <aside class="card summary">
          <h4>Review</h4>
          ${cart.map((g) => `<div class="summary-row"><span>${g.title}</span><span>${money(finalPrice(g))}</span></div>`).join("")}
          <div class="summary-row"><span>Tax</span><span>${money(tax)}</span></div>
          <div class="summary-row total"><span>Total</span><span>${money(subtotal + tax)}</span></div>
          <button class="btn btn-primary btn-block" data-focusable data-action="place-order">Place order</button>
          <button class="btn btn-ghost btn-block" data-focusable data-action="go:#/cart">Back to cart</button>
        </aside>
      </div>`;
  };

  S.confirm = () => {
    const cart = window.STATE.cart.map(gameById).filter(Boolean);
    const total = cart.reduce((sum, g) => sum + finalPrice(g), 0);
    return `${pageHead("Order confirmed", "A receipt was sent to your e-mail.")}
      <div class="card confirm-box">
        <div class="confirm-check">✓</div>
        <h2>You're all set!</h2>
        <p class="muted" style="max-width:46ch;line-height:1.6">
          ${cart.length} ${cart.length === 1 ? "game is" : "games are"} now in your library. Install now to start playing, or do it later from the library.
        </p>
        <div class="muted small">Total paid · ${money(total)}</div>
        ${window.STATE.diskError ? `<div class="callout error" style="text-align:left;max-width:520px">
          <div><b>Not enough disk space.</b><br/>${cart.map((g) => g.title).join(" + ")} need${cart.length === 1 ? "s" : ""} ${cart.reduce((sum, g) => sum + g.sizeGb, 0)} GB but only ${window.STATE.diskFreeGb} GB is free on C:. Free some space or choose another drive in Storage settings, then try again.</div>
        </div>` : ""}
        <div class="row row-1 mt-2">
          <button class="btn btn-secondary" data-focusable data-action="go:#/library">Go to library</button>
          <button class="btn btn-primary" data-focusable data-action="install">Install now</button>
        </div>
        ${window.STATE.diskError ? `<button class="btn btn-ghost btn-sm" data-focusable data-action="go:#/settings/storage">Manage storage</button>` : ""}
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* Installing                                                          */
  /* ------------------------------------------------------------------ */
  S.installing = () => `
    <div class="content" style="display:grid;place-items:center">
      <div class="update-card">
        <div class="row row-2">
          <div class="rail-logo" style="width:48px;height:48px">S</div>
          <div class="grow"><h2>Installing…</h2><div class="muted small">You can keep browsing while this finishes.</div></div>
          <span class="version-pill">${window.STATE.installProgress}%</span>
        </div>
        ${ember(window.STATE.installProgress, "thick")}
        <div class="row row-1" style="justify-content:flex-end">
          <button class="btn btn-secondary" data-focusable data-action="go:#/library">Go to library</button>
        </div>
      </div>
    </div>`;

  /* ------------------------------------------------------------------ */
  /* 8. Library and detail                                               */
  /* ------------------------------------------------------------------ */
  S.library = () => {
    const st = window.STATE;
    if (st.libraryEmpty) {
      return `${pageHead("Library", "Everything you own lives here.")}
        <div class="state">
          <div class="glyph">▤</div>
          <h3>Your library is empty</h3>
          <p class="hint">Games you buy or add appear here with playtime, achievements and news. Start with something from the store.</p>
          <div class="row row-1">
            <button class="btn btn-primary" data-focusable data-action="go:#/store">Browse the store</button>
            <button class="btn btn-secondary" data-focusable data-action="toggle-empty">Back to full library</button>
          </div>
        </div>`;
    }

    let installed = D.games.filter((g) => g.installed);
    if (st.collection === "Favorites") installed = installed.slice(0, 2);
    if (st.collection === "Cozy night") installed = installed.filter((g) => ["Cozy Sim", "Puzzle Adventure"].includes(g.genre));
    if (st.collection === "Finished") installed = installed.filter((g) => g.playtimeMin > 1000);
    if (st.sort === "az") installed = [...installed].sort((a, b) => a.title.localeCompare(b.title));
    if (st.sort === "playtime") installed = [...installed].sort((a, b) => b.playtimeMin - a.playtimeMin);

    return `
      ${pageHead(
        "Library",
        `${D.games.filter((g) => g.installed).length} installed · ${D.games.length} owned`,
        `<select class="select" data-focusable id="lib-sort">
           <option value="recent" ${st.sort === "recent" ? "selected" : ""}>Recently played</option>
           <option value="az" ${st.sort === "az" ? "selected" : ""}>A to Z</option>
           <option value="playtime" ${st.sort === "playtime" ? "selected" : ""}>Most played</option>
         </select>
         <button class="btn btn-ghost btn-sm" data-focusable data-action="toggle-empty">Preview empty state</button>`,
      )}
      <div class="collection-row">
        ${D.collections.map((c) => `<span class="chip ${st.collection === c ? "active" : ""}" data-focusable data-action="collection:${c}">${c}</span>`).join("")}
      </div>
      <div class="grid-games">
        ${installed.map((g) => `<button class="game-card" data-focusable data-action="library-game:${g.id}">
          ${cover(g, { tag: g.playtimeMin > 1000 ? "Favorite" : null, tagClass: "accent" })}
          <div class="game-title">${g.title}</div>
          <div class="game-meta">${Math.floor(g.playtimeMin / 60)}h ${g.playtimeMin % 60}m · ${g.lastPlayed}</div>
        </button>`).join("")}
      </div>`;
  };

  S.libraryDetail = (id) => {
    const g = gameById(id) || D.games[0];
    const news = [
      { label: "Hearthlight Studio", official: true, when: "2 days ago", title: "Patch 1.4: lantern balancing and ultrawide fixes", body: "We tuned ember drain, fixed two softlocks in the Cinder Marsh, and added proper ultrawide support." },
      { label: "Lamp & Ledger", official: false, when: "5 days ago", title: "Emberfall's economy is more interesting than it looks", body: "A deep dive into how the lantern district quietly teaches you to budget." },
    ];
    return `
      <button class="btn btn-ghost btn-sm" data-focusable data-action="go:#/library">← Back to library</button>
      <div class="lib-detail mt-2">
        <div class="stack stack-2">
          ${cover(g)}
          <button class="btn btn-primary btn-block" data-focusable data-action="play:${g.id}">▶ Play</button>
          <button class="btn btn-secondary btn-block" data-focusable data-action="go:#/store/game/${g.id}">Store page</button>
        </div>
        <div class="stack stack-3">
          <div>
            <h1>${g.title}</h1>
            <div class="muted">${g.studio} · ${g.genre}</div>
          </div>
          <div class="card row row-3" style="flex-wrap:wrap">
            <div><div class="xs faint">Playtime</div><div class="display" style="font-size:24px">${Math.floor(g.playtimeMin / 60)}h ${g.playtimeMin % 60}m</div></div>
            <div><div class="xs faint">Last played</div><div class="display" style="font-size:24px">${g.lastPlayed || "Never"}</div></div>
            <div><div class="xs faint">Achievements</div><div class="display" style="font-size:24px">${g.achievements.filter((a) => a.unlocked).length}/${g.achievements.length}</div></div>
            <div><div class="xs faint">Installed</div><div class="display" style="font-size:24px">${g.sizeGb} GB</div></div>
          </div>
          <div>
            <div class="hr-label">Achievements</div>
            <div class="stack stack-1 mt-2">
              ${g.achievements.map((a) => `<div class="ach ${a.unlocked ? "" : "locked"}">
                <div class="medal">${a.unlocked ? "🏅" : "🔒"}</div>
                <div><div class="name">${a.name}</div><div class="desc">${a.desc}</div></div>
              </div>`).join("")}
            </div>
          </div>
          <div>
            <div class="hr-label">News</div>
            <div class="stack stack-2 mt-2">
              ${news.map((n) => `<div class="card stack stack-1">
                <div class="row row-1 small">
                  ${n.official ? tag("Official", "accent") : tag("Press")}
                  <span class="muted">${n.label}</span><span class="faint">· ${n.when}</span>
                </div>
                <div style="font-weight:700">${n.title}</div>
                <div class="muted small">${n.body}</div>
              </div>`).join("")}
            </div>
          </div>
        </div>
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 10. Launch and overlay                                              */
  /* ------------------------------------------------------------------ */
  S.launch = (id) => {
    const g = gameById(id) || D.games[0];
    const st = window.STATE;
    return `
      <div style="position:fixed;inset:0;background:linear-gradient(150deg, ${g.c1}, ${g.c2} 70%, #120c1a);display:grid;place-items:center">
        <div class="launch-inner">
          <div style="width:200px">${cover(g)}</div>
          <h2>${g.title}</h2>
          <div class="muted small">${st.launching ? "Launching… this can take a moment while the updater checks your files." : "Ready"}</div>
          ${ember(st.launching ? 72 : 100, "thick")}
          <div class="row row-1 mt-2">
            <button class="btn btn-primary" data-focusable data-action="open-overlay">Open in-game overlay</button>
            <button class="btn btn-ghost" data-focusable data-action="go:#/library">Cancel</button>
          </div>
        </div>
      </div>
      ${st.overlay ? S.overlay(g) : ""}`;
  };

  S.overlay = (g) => {
    const friends = D.friends.filter((f) => f.online);
    return `
      <div class="overlay">
        <div class="overlay-panel">
          <div class="row row-2">
            <div style="width:52px">${cover(g)}</div>
            <div class="grow"><div style="font-weight:800;font-family:var(--font-head);font-size:20px">${g.title}</div>
              <div class="muted small">In game · 1h 12m this session</div></div>
          </div>
          ${ember(58, "thin")}
          <div class="xs faint">Session progress toward the next achievement · 58%</div>
          <div class="hr-label">Friends online</div>
          <div>
            ${friends.map((f) => `<div class="friend-line">
              <div class="avatar sm" style="background:linear-gradient(140deg, ${f.accent}, #3b2e4e)">${f.name[0].toUpperCase()}</div>
              <div class="grow"><div style="font-weight:600;font-size:13px">${f.name}</div><div class="status">${f.status}</div></div>
              <span class="dot-online"></span>
            </div>`).join("")}
          </div>
          <button class="btn btn-secondary btn-block" data-focusable data-action="go:#/friends">See all friends</button>
        </div>

        <div class="overlay-panel">
          <div class="row row-2">
            <h3 class="grow">Overlay</h3>
            <button class="btn btn-ghost btn-sm" data-focusable data-action="close-overlay">Resume game (Esc)</button>
          </div>
          <div class="perf">
            <div class="metric"><div class="value">118</div><div class="label">FPS</div></div>
            <div class="metric"><div class="value">8.4<small style="font-size:11px">ms</small></div><div class="label">Frame time</div></div>
            <div class="metric"><div class="value">62%</div><div class="label">GPU</div></div>
          </div>
          <div class="hr-label">Screenshots</div>
          <div class="shot-grid">
            ${[1, 2, 3, 4].map((i) => `<button class="shot" style="background:linear-gradient(${120 + i * 40}deg, ${g.c1}, ${g.c2})" data-focusable data-action="toast:Screenshot ${i} saved to your gallery."></button>`).join("")}
          </div>
          <span class="grow"></span>
          <button class="btn btn-danger btn-block" data-focusable data-action="stop-game">Stop game</button>
        </div>
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 13. Profile                                                         */
  /* ------------------------------------------------------------------ */
  S.profile = () => {
    const u = D.user;
    return `
      <div class="profile-head">
        <div class="avatar lg">N</div>
        <div class="grow">
          <h1>${u.name}</h1>
          <div class="muted">${u.handle} · ${u.joined}</div>
          <div class="row row-2 mt-1">
            <span>${tag("Level " + u.level, "accent")}</span>
            <div style="width:160px">${ember(u.xp, "thin")}</div>
            <span class="xs faint">${u.xp}% to level ${u.level + 1}</span>
          </div>
        </div>
        <button class="btn btn-secondary" data-focusable data-action="go:#/settings/account">Edit profile</button>
      </div>

      <div class="profile-stats card" style="margin-bottom:24px">
        <div><b>${D.games.length}</b><span class="muted small">Games</span></div>
        <div><b>17</b><span class="muted small">Achievements</span></div>
        <div><b>64h</b><span class="muted small">Played</span></div>
        <div><b>8</b><span class="muted small">Friends</span></div>
      </div>

      <div class="game-layout" style="grid-template-columns:1fr 320px">
        <div class="stack stack-3">
          <div>
            <div class="hr-label">Recent activity</div>
            <div class="mt-1">
              <div class="activity-item"><div class="avatar sm">E</div><div>Played <b>Emberfall</b> · unlocked <b>Old Debts</b></div><span class="when">2h ago</span></div>
              <div class="activity-item"><div class="avatar sm" style="background:linear-gradient(140deg,var(--accent),#ff8a3c)">Q</div><div>Wishlisted <b>Neon Pilgrim</b></div><span class="when">Yesterday</span></div>
              <div class="activity-item"><div class="avatar sm" style="background:linear-gradient(140deg,#B18CFF,#3b2e4e)">H</div><div><b>hexpilot</b> invited you to Brass Harbor</div><span class="when">2d ago</span></div>
            </div>
          </div>
          <div>
            <div class="hr-label">Achievements</div>
            <div class="grid-games mt-2" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">
              ${["First Light", "Ash Walker", "Old Debts", "Warm Hands"].map((name) => `<div class="ach"><div class="medal">🏅</div><div><div class="name">${name}</div><div class="desc">Unlocked in Emberfall</div></div></div>`).join("")}
            </div>
          </div>
        </div>
        <aside class="card stack stack-2">
          <h4>Privacy controls</h4>
          ${[
            ["Public profile", "profilePublic", true],
            ["Show playtime", "showPlaytime", true],
            ["Show friends list", "showFriends", false],
            ["Allow game invites", "allowInvites", true],
          ].map(([label, key, on]) => `<div class="setting-row" style="padding:8px 0">
            <div class="meta"><div style="font-weight:600;font-size:13px">${label}</div></div>
            <button class="toggle ${window.STATE.privacy[key] ?? on ? "on" : ""}" data-focusable data-action="privacy:${key}" aria-label="${label}"></button>
          </div>`).join("")}
          <div class="divider"></div>
          <button class="btn btn-ghost btn-block" data-focusable data-action="toast:Profile link copied to clipboard.">Copy profile link</button>
        </aside>
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 14. Notifications                                                   */
  /* ------------------------------------------------------------------ */
  S.notifications = () => {
    const items = window.STATE.notifications;
    return `${pageHead(
      "Notifications",
      "Invites, sales and finished downloads.",
      `<button class="btn btn-secondary btn-sm" data-focusable data-action="notif-read-all">Mark all read</button>`,
    )}
      <div class="stack stack-2">
        ${items.map((n) => `<button class="notif ${n.unread ? "unread" : ""}" data-focusable data-action="notif:${n.id}">
          <div class="ico">${n.icon}</div>
          <div class="grow" style="text-align:left">
            <div class="title">${n.title}</div>
            <div class="body">${n.body}</div>
          </div>
          <div class="stack" style="align-items:flex-end;gap:6px">
            <span class="when">${n.when}</span>
            ${n.unread ? `<span class="tag accent">New</span>` : ""}
          </div>
        </button>`).join("")}
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 15. Settings                                                        */
  /* ------------------------------------------------------------------ */
  const SETTINGS_TABS = [
    ["account", "Account"],
    ["storage", "Storage"],
    ["controller", "Controller"],
    ["appearance", "Appearance"],
    ["notifications", "Notifications"],
    ["language", "Language"],
  ];

  S.settings = () => {
    const st = window.STATE;
    const tab = st.settingsTab;
    const row = (label, desc, key, fallback = false) => `<div class="setting-row">
      <div class="meta"><div style="font-weight:600">${label}</div><div class="desc">${desc}</div></div>
      <button class="toggle ${st.settings[key] ?? fallback ? "on" : ""}" data-focusable data-action="toggle-setting:${key}" aria-label="${label}"></button>
    </div>`;

    const panels = {
      account: `<h4>Account</h4>
        <div class="stack stack-2 mt-2">
          <div class="field"><label>Display name</label><input class="input" value="${D.user.name}" /></div>
          <div class="field"><label>E-mail</label><input class="input" value="nightowl@example.com" /></div>
          <div class="row row-1"><button class="btn btn-secondary" data-focusable data-action="toast:Password reset e-mail sent.">Change password</button>
          <button class="btn btn-danger" data-focusable data-action="go:#/exit">Sign out…</button></div>
        </div>`,
      storage: `<h4>Storage</h4>
        <div class="stack stack-2 mt-2">
          <div class="card">
            <div class="row row-1"><b>Install drive</b><span class="grow"></span>
              <select class="select" data-focusable><option>C: · 24 GB free</option><option>D: · 412 GB free</option></select>
            </div>
            <div class="mt-2">${ember(95, "thin")}</div>
            <div class="xs faint mt-1">C: · 24 GB free of 512 GB · Stash uses 38 GB for games and artwork</div>
          </div>
          <div class="row row-1">
            <button class="btn btn-secondary" data-focusable data-action="toast:Opened the Stash data folder.">Open data folder</button>
            <button class="btn btn-secondary" data-focusable data-action="toast:2.1 GB of cached images cleared.">Clear artwork cache</button>
          </div>
        </div>`,
      controller: `<h4>Controller</h4>
        <div class="callout success mt-2">Controller detected · Xbox Wireless Controller</div>
        ${row("Show button hints", "Draw the hint bar while a controller is connected.", "controllerHints", true)}
        ${row("Rumble", "Short vibration when you launch a game.", "rumble", true)}
        ${row("Big Picture when a controller connects", "Switch to the 10-foot layout automatically.", "bigPictureOnConnect")}
        <div class="setting-row"><div class="meta"><div style="font-weight:600">Button glyphs</div><div class="desc">Match your controller's labels.</div></div>
          <select class="select" data-focusable><option>Auto</option><option>Xbox</option><option>PlayStation</option></select></div>`,
      appearance: `<h4>Appearance</h4>
        ${row("Show game backdrop", "Blur the current game's artwork behind the content.", "backdrop", true)}
        ${row("Reduced motion", "Shortens transitions to instant and stops shimmer animations.", "reducedMotion")}
        <div class="setting-row"><div class="meta"><div style="font-weight:600">Accent</div><div class="desc">The ember colour used across the app.</div></div>
          <div class="row row-1">
            ${["#FFB22E", "#5FD3A6", "#FF6B6B", "#B18CFF"].map((c) => `<button style="width:24px;height:24px;border-radius:50%;background:${c}" data-focusable data-action="accent:${c}" aria-label="Accent ${c}"></button>`).join("")}
          </div></div>`,
      notifications: `<h4>Notifications</h4>
        ${row("Friend invites", "When someone invites you to play.", "notifInvites", true)}
        ${row("Sales and wishlist", "When a game you want is discounted.", "notifSales", true)}
        ${row("Download finished", "When an install completes.", "notifDownloads", true)}
        ${row("Newsletter", "A monthly note from the Stash team.", "notifNewsletter")}`,
      language: `<h4>Language</h4>
        <div class="setting-row"><div class="meta"><div style="font-weight:600">App language</div><div class="desc">Takes effect after a restart.</div></div>
          <select class="select" id="language-select" data-focusable>
            ${["English", "Français", "Español", "Deutsch", "日本語"].map((l) => `<option ${st.settings.language === l ? "selected" : ""}>${l}</option>`).join("")}
          </select></div>
        ${row("Show news in my language when available", "Steam news uses English as a fallback.", "newsEnglish", true)}`,
    };

    return `${pageHead("Settings", "Everything is stored locally on this PC.")}
      <div class="settings-layout">
        <nav class="settings-nav">
          ${SETTINGS_TABS.map(([key, label]) => `<button class="${tab === key ? "active" : ""}" data-focusable data-action="settings-tab:${key}">${label}</button>`).join("")}
        </nav>
        <div class="card" style="min-height:420px">${panels[tab] || panels.account}</div>
      </div>`;
  };

  /* ------------------------------------------------------------------ */
  /* 16. Exit and closing                                                */
  /* ------------------------------------------------------------------ */
  S.exit = () => {
    const st = window.STATE;
    return `<div class="exit-wrap"><div class="exit-card">
      <h1>Leaving already?</h1>
      <p class="muted">Choose what happens when you close Stash.</p>
      ${[["tray", "Keep running in the tray", "Downloads finish and games stay launchable from the tray."], ["quit", "Quit completely", "Stops downloads and ends any tracked play session."]]
        .map(([key, label, desc]) => `<button class="radio-row ${st.exitChoice === key ? "active" : ""}" data-focusable data-action="exit-choice:${key}">
          <span class="radio"></span><span class="grow"><b>${label}</b><br/><span class="muted small">${desc}</span></span>
        </button>`).join("")}
      ${st.downloadActive ? `<div class="callout"><div><b>Emberfall is still downloading (62%).</b><br/>If you quit now the download pauses and resumes next time.</div></div>` : ""}
      <div class="row row-1 mt-2" style="justify-content:flex-end">
        <button class="btn btn-ghost" data-focusable data-action="go:#/library">Cancel</button>
        <button class="btn btn-secondary" data-focusable data-action="sign-out">Sign out</button>
        <button class="btn btn-primary" data-focusable data-action="go:#/closing">Exit Stash</button>
      </div>
    </div></div>`;
  };

  S.closing = () => `
    <div class="closing">
      <div class="closing-inner">
        <div class="loading-logo" style="width:64px;height:64px;font-size:32px;border-radius:18px">S</div>
        <h2>See you next time</h2>
        <p class="muted small">${window.STATE.exitChoice === "tray" ? "Stash keeps running in the tray, so your downloads and games stay ready." : "All downloads paused. Your library is safe on this PC."}</p>
        ${ember(100, "thick")}
        <div class="row row-1 mt-2">
          <button class="btn btn-primary" data-focusable data-action="restart">Reopen Stash</button>
          <button class="btn btn-ghost" data-focusable data-action="quit-window">Quit prototype</button>
        </div>
      </div>
    </div>`;

  /* ------------------------------------------------------------------ */
  /* Community and friends                                               */
  /* ------------------------------------------------------------------ */
  S.community = () => `${pageHead("Community", "A quiet corner for the people playing the same games. This prototype is offline.")}
    <div class="game-layout" style="grid-template-columns:1fr 320px">
      <div class="stack stack-2">
        ${D.community.map((post) => `<div class="card stack stack-1">
          <div class="row row-1">${tag(post.tag, "accent")}<span class="muted small">posted by ${post.by}</span></div>
          <div style="font-weight:700;font-size:15px">${post.title}</div>
          <div class="muted small" style="line-height:1.5">${post.body}</div>
        </div>`).join("")}
      </div>
      <aside class="card stack stack-2">
        <h4>Happening this week</h4>
        ${D.events.map((e) => `<div><div class="row row-1"><b>${e.title}</b><span class="grow"></span><span class="tag accent">${e.when}</span></div><div class="muted small mt-1">${e.body}</div></div>`).join("")}
      </aside>
    </div>`;

  S.friends = () => `${pageHead("Friends", "Who is around tonight.")}
    <div class="stack stack-2">
      ${D.friends.map((f) => `<div class="card row row-2">
        <div class="avatar" style="background:linear-gradient(140deg, ${f.accent}, #3b2e4e)">${f.name[0].toUpperCase()}</div>
        <div class="grow"><div style="font-weight:700">${f.name}</div><div class="muted small">${f.status}</div></div>
        ${f.online ? `<span class="dot-online"></span>` : `<span class="tag">Away</span>`}
        <button class="btn btn-secondary btn-sm" data-focusable data-action="toast:Invite sent to ${f.name}.">Invite</button>
      </div>`).join("")}
    </div>`;

  /* ------------------------------------------------------------------ */
  /* Style guide                                                         */
  /* ------------------------------------------------------------------ */
  S.styleGuide = () => {
    const swatches = [
      ["Background", "#231A2E", "var(--bg)"],
      ["Panel", "#322642", "var(--panel)"],
      ["Panel raised", "#3B2E4E", "var(--panel-2)"],
      ["Text", "#F3EFF7", "var(--text)"],
      ["Marigold", "#FFB22E", "var(--accent)"],
      ["Success", "#5FD3A6", "var(--success)"],
      ["Error", "#FF6B6B", "var(--error)"],
    ];
    const types = [
      ["Display / H1", "Bricolage Grotesque 700 · 34px", "The lantern district"],
      ["Heading / H2", "Bricolage Grotesque 700 · 26px", "Featured tonight"],
      ["Heading / H3", "Bricolage Grotesque 700 · 20px", "Friends online"],
      ["Body", "Figtree 400 · 14px", "Warm light, quiet streets, one more run."],
      ["Small", "Figtree 500 · 12.5px", "Recently played · 42h 15m"],
      ["Caption", "Figtree 600 · 11px · uppercase", "Install size · 82 GB"],
    ];
    return `${pageHead("Style guide", "The visual language behind every screen. Tokens live in css/tokens.css.")}

      <div class="hr-label">Colour</div>
      <div class="swatches mt-2">
        ${swatches.map(([name, hex, varName]) => `<div class="swatch"><div class="color" style="background:${varName}"></div>
          <div class="info"><div class="name">${name}</div><div class="hex">${hex}</div></div></div>`).join("")}
      </div>

      <div class="hr-label mt-3">Type</div>
      <div class="mt-2">
        ${types.map(([name, meta, sample]) => `<div class="type-row"><div class="sample" style="${name.startsWith("Display") ? "font-family:var(--font-head);font-size:34px;font-weight:700" : name.startsWith("Heading") ? "font-family:var(--font-head);font-size:22px;font-weight:700" : name === "Caption" ? "font-size:11px;text-transform:uppercase;letter-spacing:.1em;font-weight:700" : name === "Small" ? "font-size:12.5px" : ""}">${sample}</div>
          <div class="meta">${name} · ${meta}</div></div>`).join("")}
      </div>

      <div class="hr-label mt-3">Spacing · 8px grid</div>
      <div class="row row-2 mt-2" style="align-items:flex-end">
        ${[8, 16, 24, 32, 40, 48].map((n) => `<div class="stack" style="align-items:center;gap:4px"><div style="width:${n}px;height:24px;background:var(--accent);border-radius:4px"></div><span class="xs faint">${n}</span></div>`).join("")}
      </div>

      <div class="hr-label mt-3">Components</div>
      <div class="comp-grid mt-2">
        <div class="comp-cell"><div class="label">Buttons</div>
          <div class="row row-1 wrap"><button class="btn btn-primary" data-focusable data-action="toast:Primary action">Primary</button>
          <button class="btn btn-secondary" data-focusable data-action="toast:Secondary action">Secondary</button>
          <button class="btn btn-ghost" data-focusable data-action="toast:Ghost action">Ghost</button></div>
          <div class="row row-1"><button class="btn btn-primary" disabled>Disabled</button><button class="btn btn-danger" data-focusable data-action="toast:Danger action">Danger</button></div>
        </div>
        <div class="comp-cell"><div class="label">Chips & tags</div>
          <div class="row row-1 wrap"><span class="chip active">Active</span><span class="chip">Default</span></div>
          <div class="row row-1 wrap">${tag("Genre")}${tag("Official", "accent")}${tag("Installed", "success")}${tag("Error", "error")}</div>
        </div>
        <div class="comp-cell"><div class="label">Input</div>
          <div class="field"><label>Search</label><input class="input" placeholder="Search games…" /></div>
        </div>
        <div class="comp-cell"><div class="label">Toggle</div>
          <div class="row row-2"><span class="toggle on"></span><span class="toggle"></span></div>
        </div>
        <div class="comp-cell"><div class="label">Ember line</div>
          ${ember(64, "thick")}<div class="xs faint">Signature progress element · loading, downloads, shutdown</div>
        </div>
        <div class="comp-cell"><div class="label">Skeleton</div>
          <div class="stack stack-1"><div class="skeleton line"></div><div class="skeleton line short"></div></div>
        </div>
        <div class="comp-cell"><div class="label">States</div>
          <div class="callout success">Download complete.</div>
          <div class="callout error">Not enough disk space. Free space or pick another drive.</div>
        </div>
        <div class="comp-cell"><div class="label">Avatar & tabs</div>
          <div class="row row-1"><div class="avatar">N</div><div class="avatar accent">M</div><div class="avatar sm">H</div></div>
          <div class="tabs"><button class="tab active">Library</button><button class="tab">Store</button><button class="tab">News</button></div>
        </div>
      </div>

      <div class="hr-label mt-3">Motion & focus</div>
      <p class="muted mt-2" style="line-height:1.6;max-width:80ch">
        Transitions last 150–250 ms with an ease-out curve. Focus grows the element by 3% and draws a 2 px marigold ring with a soft glow.
        The reduced-motion setting sets every duration token to 0 and stops shimmer loops.
      </p>

      <div class="hr-label mt-3">Adapting to 1024 × 640</div>
      <p class="muted mt-2" style="line-height:1.6;max-width:80ch">
        The 1024 × 640 layout keeps the same structure but compresses it: the left rail shrinks from 224 px to 76 px and shows icons only,
        page padding drops from 32 px to 20 px, the top and bottom bars lose 8 px each, the hero heading steps down from 46 px to 34 px,
        and the game grids fall back to 150 px cards (one fewer column). Everything stays reachable with the same navigation order,
        and content remains scrollable instead of clipping.
      </p>`;
  };

  /* ------------------------------------------------------------------ */
  /* Flow map                                                            */
  /* ------------------------------------------------------------------ */
  S.flow = () => {
    const node = (label, hash, cls = "") =>
      `<button class="flow-node ${cls}" data-focusable ${hash ? `data-action="go:${hash}"` : ""}>${label}</button>`;
    const arrow = `<span class="flow-arrow">→</span>`;
    return `${pageHead("User-flow map", "Every screen and where it leads. Click a node to jump there.")}
      <div class="flow">
        <div class="flow-group">
          <div class="flow-label">Boot</div>
          <div class="flow-nodes">
            ${node("Loading", "#/loading", "entry")}${arrow}${node("Update", "#/update")}${arrow}${node("Sign in", "#/signin")}
            ${arrow}<span class="xs faint">failed login loops back with an error</span>
          </div>
          <div class="flow-note">Loading runs an ember progress line through "Checking for updates" and "Loading your library", then hands over to the update screen when a new version exists.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Browse & discover</div>
          <div class="flow-nodes">
            ${node("Store", "#/store")}${arrow}${node("Search & filters", "#/store")}${arrow}${node("Game page", "#/store/game/emberfall")}
          </div>
          <div class="flow-note">Search lives in the top bar and narrows the store grid live. Filters are genre, price, rating and controller support. Empty results offer a "Clear filters" escape.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Purchase</div>
          <div class="flow-nodes">
            ${node("Cart", "#/cart")}${arrow}${node("Checkout", "#/checkout")}${arrow}${node("Confirmation", "#/checkout/confirm")}${arrow}${node("Install", "#/installing")}${arrow}${node("Library", "#/library")}
          </div>
          <div class="flow-note">Installing a game larger than the free space (Comet Drift, 34 GB, with 24 GB free) surfaces the "Not enough disk space" state and links to Storage settings.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Play</div>
          <div class="flow-nodes">
            ${node("Library", "#/library")}${arrow}${node("Game detail", "#/library/game/emberfall")}${arrow}${node("Launching", "#/launch/emberfall")}${arrow}${node("In-game overlay", "#/launch/emberfall")}${arrow}${node("Back to library", "#/library")}
          </div>
          <div class="flow-note">The overlay opens over the running game with friends, screenshots and a performance readout; "Stop game" ends the session and returns to the library.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Personal</div>
          <div class="flow-nodes">
            ${node("Profile", "#/profile")}${node("Notifications", "#/notifications")}${node("Settings", "#/settings")}${node("Community", "#/community")}${node("Friends", "#/friends")}
          </div>
          <div class="flow-note">All five are reachable from the left rail or the top bar at any time, so the flow is never a dead end.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Exit</div>
          <div class="flow-nodes">
            ${node("Exit", "#/exit")}${arrow}${node("Closing screen", "#/closing", "exit")}${arrow}${node("Quit / reopen", "#/loading")}
          </div>
          <div class="flow-note">Exit warns about an active download and lets you choose tray vs quit before signing out.</div>
        </div>

        <div class="flow-group">
          <div class="flow-label">Error states</div>
          <div class="flow-nodes">
            ${node("Failed login", "#/signin", "dead-end")}${node("No search results", "#/store", "dead-end")}${node("Empty library", "#/library", "dead-end")}${node("Not enough disk space", "#/checkout/confirm", "dead-end")}
          </div>
          <div class="flow-note">Every error says what happened and what to do next, and offers a way out (retry, clear filters, browse, manage storage).</div>
        </div>
      </div>`;
  };
})();
