/* StackCompare — client-side filters, search and compare (vanilla JS, no dependencies) */
(function () {
  "use strict";

  var dataEl = document.getElementById("sc-data");
  if (!dataEl) return;

  var DATA;
  try { DATA = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var TOOLS = DATA.tools || [];
  var CATS = DATA.categories || [];
  var ROOT = document.body.getAttribute("data-root") || "";
  var PAGE = document.body.getAttribute("data-page") || "";
  var STORE_KEY = "sc_compare_v1";
  var MAX_PICK = 2;

  var CAT = {};
  CATS.forEach(function (c) { CAT[c.slug] = c; });
  var BY = {};
  TOOLS.forEach(function (t) { BY[t.slug] = t; });

  function $(sel, el) { return (el || document).querySelector(sel); }
  function $all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function money(n) {
    var v = Math.round(n * 100) / 100;
    return "$" + (Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2));
  }
  function startPrice(t) {
    if (t.price_from_basis === "free" || t.price_from === 0) return "Free";
    return money(t.price_from) + "/mo";
  }
  function basisLabel(t) {
    if (t.price_from_basis === "free" || t.price_from === 0) return "no subscription";
    return t.price_from_basis === "annual" ? "cheapest paid, billed yearly" : "cheapest paid, billed monthly";
  }
  function officialHref(t) { return t.affiliate_url || t.official_url; }
  function officialRel(t) { return t.affiliate_url ? "noopener sponsored nofollow" : "noopener"; }
  function freeBadge(t) {
    return t.free_plan
      ? '<span class="badge badge-free">Free plan</span>'
      : '<span class="badge badge-paid">Paid only</span>';
  }

  /* ---------- compare selection store ---------- */
  function loadSel() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (s) { return !!BY[s]; }).slice(0, MAX_PICK);
    } catch (e) { return []; }
  }
  function saveSel(arr) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(arr)); } catch (e) {}
  }
  var selection = loadSel();

  function togglePick(slug) {
    var i = selection.indexOf(slug);
    if (i >= 0) { selection.splice(i, 1); }
    else {
      if (selection.length >= MAX_PICK) selection.shift(); // replace the oldest pick
      selection.push(slug);
    }
    saveSel(selection);
    reflectSelection();
  }

  function reflectSelection() {
    $all("[data-pick]").forEach(function (btn) {
      var slug = btn.getAttribute("data-pick");
      var on = selection.indexOf(slug) >= 0;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (btn.classList.contains("btn-compare")) {
        btn.textContent = on ? "✓ Selected" : "＋ Compare vs";
      }
      var card = btn.closest ? btn.closest(".card") : null;
      if (card) card.classList.toggle("selected", on);
    });
    renderTray();
  }

  function renderTray() {
    var tray = $("#compare-tray");
    if (!tray) return;
    var slots = $("#tray-slots", tray);
    var go = $("#tray-go", tray);
    if (!slots || !go) return;
    tray.classList.toggle("show", selection.length > 0);
    document.body.classList.toggle("has-tray", selection.length > 0);
    var html = "";
    for (var i = 0; i < MAX_PICK; i++) {
      var slug = selection[i];
      if (slug) {
        html += '<span class="slot">' + esc(BY[slug].name) +
          '<button type="button" data-unpick="' + esc(slug) + '" aria-label="Remove ' + esc(BY[slug].name) + ' from comparison">✕</button></span>';
      } else {
        html += '<span class="slot empty-slot">Pick a tool…</span>';
      }
    }
    slots.innerHTML = html;
    $all("[data-unpick]", slots).forEach(function (b) {
      b.addEventListener("click", function () { togglePick(b.getAttribute("data-unpick")); });
    });
    if (selection.length === 2) {
      go.removeAttribute("aria-disabled");
      go.classList.remove("is-disabled");
      go.textContent = "Compare these two →";
      go.setAttribute("href", ROOT + "compare.html?tools=" + encodeURIComponent(selection[0]) + "," + encodeURIComponent(selection[1]));
    } else {
      go.setAttribute("aria-disabled", "true");
      go.classList.add("is-disabled");
      go.textContent = selection.length === 1 ? "Pick one more…" : "Compare →";
      go.setAttribute("href", ROOT + "compare.html");
    }
  }

  /* ---------- HOME ---------- */
  function initHome() {
    var grid = $("#tool-grid");
    if (!grid) return;
    var qInput = $("#q");
    var chips = $("#cat-chips");
    var freeOnly = $("#free-only");
    var budget = $("#budget");
    var budgetOut = $("#budget-out");
    var sortSel = $("#sort");
    var countEl = $("#result-count");
    var clearBtn = $("#clear-filters");
    var searchShell = qInput ? qInput.closest(".search-shell") : null;

    var params = new URLSearchParams(location.search);
    var state = {
      q: params.get("q") || "",
      cat: params.get("cat") || "all",
      free: params.get("free") === "1",
      budget: params.get("budget") !== null ? Number(params.get("budget")) : 100,
      sort: params.get("sort") || "featured"
    };
    if (!isFinite(state.budget)) state.budget = 100;
    if (state.budget > 100) state.budget = 100;
    if (state.budget < 0) state.budget = 0;
    if (state.cat !== "all" && !CAT[state.cat]) state.cat = "all";

    if (qInput) qInput.value = state.q;
    if (freeOnly) freeOnly.checked = state.free;
    if (budget) budget.value = String(state.budget);
    if (sortSel) sortSel.value = state.sort;
    updateSearchShell();

    function updateSearchShell() {
      if (!searchShell || !qInput) return;
      searchShell.classList.toggle("has-value", qInput.value.length > 0);
    }
    function budgetText(v) {
      v = Number(v);
      if (v >= 100) return "Any budget";
      if (v === 0) return "Free only";
      return "Up to $" + v;
    }
    function syncUrl() {
      var p = new URLSearchParams();
      if (state.q) p.set("q", state.q);
      if (state.cat !== "all") p.set("cat", state.cat);
      if (state.free) p.set("free", "1");
      if (state.budget < 100) p.set("budget", String(state.budget));
      if (state.sort !== "featured") p.set("sort", state.sort);
      var qs = p.toString();
      try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "")); } catch (e) {}
    }

    function matches(t) {
      if (state.cat !== "all" && t.category !== state.cat) return false;
      if (state.free && !t.free_plan) return false;
      if (state.budget < 100) {
        // A free plan counts within any budget; otherwise the cheapest paid plan must fit.
        if (!(t.free_plan || t.price_from <= state.budget)) return false;
      }
      if (state.q) {
        var hay = [t.name, t.vendor, t.tagline, t.best_for, CAT[t.category] ? CAT[t.category].name : "", t.key_features.join(" ")].join(" ").toLowerCase();
        var words = state.q.toLowerCase().trim().split(/\s+/);
        for (var i = 0; i < words.length; i++) {
          if (words[i] && hay.indexOf(words[i]) === -1) return false;
        }
      }
      return true;
    }

    function sortList(list) {
      var out = list.slice();
      if (state.sort === "price-asc") {
        out.sort(function (a, b) { return a.price_from - b.price_from || a.name.localeCompare(b.name); });
      } else if (state.sort === "price-desc") {
        out.sort(function (a, b) { return b.price_from - a.price_from || a.name.localeCompare(b.name); });
      } else if (state.sort === "name") {
        out.sort(function (a, b) { return a.name.localeCompare(b.name); });
      } else if (state.sort === "free") {
        out.sort(function (a, b) { return (b.free_plan ? 1 : 0) - (a.free_plan ? 1 : 0) || a.price_from - b.price_from; });
      }
      return out;
    }

    function cardHtml(t) {
      var c = CAT[t.category] || { name: t.category, icon: "•" };
      var features = t.key_features.slice(0, 3).join(" · ");
      return '' +
        '<article class="card cat-' + esc(t.category) + '" data-slug="' + esc(t.slug) + '">' +
          '<div class="card-top">' +
            '<span class="badge cat-pill cat-' + esc(t.category) + '">' + esc(c.icon) + " " + esc(c.name) + '</span>' +
            freeBadge(t) +
          '</div>' +
          '<h3><a href="' + ROOT + 'tools/' + esc(t.slug) + '.html">' + esc(t.name) + '</a>' +
            '<span class="vendor">' + esc(t.vendor) + '</span></h3>' +
          '<p class="tagline">' + esc(t.tagline) + '</p>' +
          '<div class="price-box">' +
            '<span class="big">' + esc(startPrice(t)) + '</span>' +
            '<span class="per">' + esc(basisLabel(t)) + '</span>' +
          '</div>' +
          '<div class="fine">' + esc(features) + '</div>' +
          '<div class="card-actions">' +
            '<a class="btn btn-primary btn-sm" href="' + esc(officialHref(t)) + '" target="_blank" rel="' + officialRel(t) + '" data-affiliate="' + (t.affiliate_url ? "1" : "0") + '">Official Site ↗</a>' +
            '<button type="button" class="btn btn-ghost btn-sm btn-compare" data-pick="' + esc(t.slug) + '" aria-pressed="false">＋ Compare vs</button>' +
            '<a class="btn btn-ghost btn-sm" href="' + ROOT + 'tools/' + esc(t.slug) + '.html">Details</a>' +
          '</div>' +
        '</article>';
    }

    function render() {
      var list = sortList(TOOLS.filter(matches));
      if (!list.length) {
        grid.innerHTML = '<div class="empty"><h3>No tools match those filters</h3><p>Try a higher budget, another category, or clear the search.</p>' +
          '<button type="button" class="btn btn-primary" id="empty-clear">Clear all filters</button></div>';
        var ec = $("#empty-clear");
        if (ec) ec.addEventListener("click", resetAll);
      } else {
        grid.innerHTML = list.map(cardHtml).join("");
      }
      if (countEl) countEl.innerHTML = "Showing <strong>" + list.length + "</strong> of " + TOOLS.length + " tools";
      $all("[data-pick]", grid).forEach(function (btn) {
        btn.addEventListener("click", function () { togglePick(btn.getAttribute("data-pick")); });
      });
      if (budgetOut) budgetOut.textContent = budgetText(state.budget);
      if (chips) {
        $all(".chip", chips).forEach(function (ch) {
          ch.setAttribute("aria-pressed", ch.getAttribute("data-cat") === state.cat ? "true" : "false");
        });
      }
      reflectSelection();
      syncUrl();
    }

    function resetAll() {
      state.q = ""; state.cat = "all"; state.free = false; state.budget = 100; state.sort = "featured";
      if (qInput) qInput.value = "";
      if (freeOnly) freeOnly.checked = false;
      if (budget) budget.value = "100";
      if (sortSel) sortSel.value = "featured";
      updateSearchShell();
      render();
    }

    // category chips
    if (chips) {
      var counts = {};
      TOOLS.forEach(function (t) { counts[t.category] = (counts[t.category] || 0) + 1; });
      var chHtml = '<button type="button" class="chip" data-cat="all" aria-pressed="true">All<span class="count">' + TOOLS.length + '</span></button>';
      CATS.forEach(function (c) {
        chHtml += '<button type="button" class="chip" data-cat="' + esc(c.slug) + '" aria-pressed="false">' + esc(c.icon) + " " + esc(c.name) + '<span class="count">' + (counts[c.slug] || 0) + '</span></button>';
      });
      chips.innerHTML = chHtml;
      chips.addEventListener("click", function (ev) {
        var ch = ev.target.closest ? ev.target.closest(".chip") : null;
        if (!ch) return;
        state.cat = ch.getAttribute("data-cat");
        render();
      });
    }

    if (qInput) {
      var timer = null;
      qInput.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () { state.q = qInput.value.trim(); updateSearchShell(); render(); }, 120);
      });
      qInput.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); state.q = qInput.value.trim(); render(); } });
      var clearX = $(".search-clear", searchShell);
      if (clearX) clearX.addEventListener("click", function () { qInput.value = ""; state.q = ""; updateSearchShell(); render(); qInput.focus(); });
    }
    if (freeOnly) freeOnly.addEventListener("change", function () { state.free = freeOnly.checked; render(); });
    if (budget) budget.addEventListener("input", function () { state.budget = Number(budget.value); render(); });
    if (sortSel) sortSel.addEventListener("change", function () { state.sort = sortSel.value; render(); });
    if (clearBtn) clearBtn.addEventListener("click", resetAll);

    render();
  }

  /* ---------- COMPARE PAGE ---------- */
  function initCompare() {
    var selA = $("#cmp-a"), selB = $("#cmp-b"), form = $("#cmp-form"), out = $("#cmp-out");
    if (!selA || !selB || !out) return;

    var opts = '<option value="">Select a tool…</option>';
    CATS.forEach(function (c) {
      var group = TOOLS.filter(function (t) { return t.category === c.slug; });
      if (!group.length) return;
      opts += '<optgroup label="' + esc(c.name) + '">';
      group.forEach(function (t) {
        opts += '<option value="' + esc(t.slug) + '">' + esc(t.name) + " — " + esc(startPrice(t)) + '</option>';
      });
      opts += "</optgroup>";
    });
    selA.innerHTML = opts; selB.innerHTML = opts;

    var params = new URLSearchParams(location.search);
    var pair = (params.get("tools") || "").split(",").map(function (s) { return s.trim(); }).filter(function (s) { return !!BY[s]; });
    var a = pair[0] || "";
    var b = pair[1] || "";
    if (a === b) b = "";

    function fillPickers() {
      selA.value = BY[a] ? a : "";
      selB.value = BY[b] ? b : "";
    }

    function cellPrice(t) {
      return '<span class="cell-price">' + esc(startPrice(t)) + '</span><br><span class="fine">' + esc(basisLabel(t)) + "</span>";
    }
    function plansList(t) {
      return "<ul>" + t.plans.map(function (p) {
        return "<li><strong>" + esc(p.name) + "</strong> — " + esc(p.price) + (p.note ? ' <span class="fine">(' + esc(p.note) + ")</span>" : "") + "</li>";
      }).join("") + "</ul>";
    }
    function featureList(t) {
      return "<ul>" + t.key_features.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>";
    }
    function row(label, cellA, cellB) {
      return "<tr><th scope=\"row\">" + label + "</th><td>" + cellA + "</td><td>" + cellB + "</td></tr>";
    }

    function renderCompare() {
      fillPickers();
      if (!a || !b) {
        out.innerHTML = '<div class="panel"><h2>Pick two tools to compare</h2>' +
          '<p style="color:var(--muted);margin:0">Choose a tool in each dropdown above and press <strong>Compare</strong>. You can also tick “Compare vs” on any tool card.</p></div>';
        return;
      }
      var A = BY[a], B = BY[b];
      var html = '<div class="table-scroll"><table class="compare"><thead><tr><th scope="col">Compare</th>' +
        '<th scope="col">' + esc(A.name) + '<br><span class="fine">' + esc(A.vendor) + '</span></th>' +
        '<th scope="col">' + esc(B.name) + '<br><span class="fine">' + esc(B.vendor) + '</span></th></tr></thead><tbody>';

      // price
      var cheaper = A.price_from < B.price_from ? "A" : (B.price_from < A.price_from ? "B" : null);
      html += row("Cheapest paid plan",
        cellPrice(A) + (cheaper === "A" ? '<span class="win">Lower price</span>' : ""),
        cellPrice(B) + (cheaper === "B" ? '<span class="win">Lower price</span>' : ""));
      // free plan
      var freeWin = A.free_plan !== B.free_plan ? (A.free_plan ? "A" : "B") : null;
      html += row("Free plan",
        (A.free_plan ? '<strong style="color:var(--ok)">Yes</strong>' : '<strong style="color:var(--warn)">No</strong>') + '<br><span class="fine">' + esc(A.free_detail) + "</span>" + (freeWin === "A" ? '<span class="win">Has free plan</span>' : ""),
        (B.free_plan ? '<strong style="color:var(--ok)">Yes</strong>' : '<strong style="color:var(--warn)">No</strong>') + '<br><span class="fine">' + esc(B.free_detail) + "</span>" + (freeWin === "B" ? '<span class="win">Has free plan</span>' : ""));
      html += row("Plans &amp; prices", plansList(A), plansList(B));
      html += row("Best for", esc(A.best_for), esc(B.best_for));
      html += row("Key features", featureList(A), featureList(B));
      html += row("Watch out", esc(A.limits), esc(B.limits));
      html += row("Category", esc(CAT[A.category].name), esc(CAT[B.category].name));
      html += row("Official site",
        '<a class="btn btn-primary btn-sm" href="' + esc(officialHref(A)) + '" target="_blank" rel="' + officialRel(A) + '" data-affiliate="' + (A.affiliate_url ? "1" : "0") + '">Visit ' + esc(A.name) + ' ↗</a><br><span class="fine">' + esc(A.official_url) + "</span>",
        '<a class="btn btn-primary btn-sm" href="' + esc(officialHref(B)) + '" target="_blank" rel="' + officialRel(B) + '" data-affiliate="' + (B.affiliate_url ? "1" : "0") + '">Visit ' + esc(B.name) + ' ↗</a><br><span class="fine">' + esc(B.official_url) + "</span>");
      html += row("Pricing checked", esc(A.checked), esc(B.checked));
      html += "</tbody></table></div>";
      html += '<p class="disclaimer">Prices are publicly listed US prices (before tax) checked on ' + esc(DATA.meta.checked) + ' and may change. Verify on each official site before buying. Some links may be affiliate links.</p>';
      html += '<div class="pdfoot"><a class="btn btn-ghost" href="' + ROOT + 'index.html">← Browse all tools</a>' +
        '<a class="btn btn-ghost" href="' + ROOT + 'tools/' + esc(a) + '.html">' + esc(A.name) + ' details</a>' +
        '<a class="btn btn-ghost" href="' + ROOT + 'tools/' + esc(b) + '.html">' + esc(B.name) + ' details</a></div>';
      out.innerHTML = html;
      try { document.title = A.name + " vs " + B.name + " — Pricing & Features Compared | StackCompare"; } catch (e) {}
    }

    function syncUrl() {
      var p = new URLSearchParams();
      if (a) p.set("tools", b ? a + "," + b : a);
      try { history.replaceState(null, "", location.pathname + (a ? "?" + p.toString() : "")); } catch (e) {}
    }

    if (form) form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      a = selA.value; b = selB.value;
      if (a && b && a === b) b = "";
      if (a && b) {
        localStorage.setItem("sc_last_compare", a + "," + b);
      }
      syncUrl(); renderCompare();
    });
    // convenience: prefill when arriving with only one selection stored locally
    if (!a && !b) {
      var last = null;
      try { last = localStorage.getItem("sc_last_compare"); } catch (e) {}
      if (last) {
        var lp = last.split(",").filter(function (s) { return !!BY[s]; });
        if (lp.length === 2) { a = lp[0]; b = lp[1]; syncUrl(); }
      }
    }
    renderCompare();
  }

  /* ---------- TOOL PAGE (compare button) ---------- */
  function initTool() {
    $all("[data-pick-tool]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var slug = btn.getAttribute("data-pick-tool");
        if (selection.indexOf(slug) === -1) {
          if (selection.length >= MAX_PICK) selection.shift();
          selection.push(slug);
          saveSel(selection);
        }
        location.href = ROOT + "compare.html?tools=" + encodeURIComponent(selection.join(","));
      });
    });
  }

  if (PAGE === "home") initHome();
  if (PAGE === "compare") initCompare();
  if (PAGE === "tool") { reflectSelection(); initTool(); }
  if (PAGE === "other") reflectSelection();
})();
