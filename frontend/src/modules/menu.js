import {
  attachDishImageFallback,
  formatINR,
  getDishById,
  setLiveCatalog,
} from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import {
  addToCart,
  getCartItems,
  getCartTotals,
  getOrderingMode,
  setOrderingMode,
  updateItemQuantity,
} from './cart.js';
import {
  ORDERING_MODES,
  formatTableLabel,
  getTableContext,
  getWaiterTrackingToken,
} from './storage.js';

function createDietaryBadge(dietary) {
  const isNonVeg = dietary === 'non-veg';
  const wrap = document.createElement('span');
  wrap.className = `inline-flex h-4 w-4 items-center justify-center rounded-xs border ${
    isNonVeg ? 'border-non-veg' : 'border-veg'
  } shrink-0`;
  wrap.setAttribute('aria-label', isNonVeg ? 'Non-Vegetarian' : 'Vegetarian');

  const dot = document.createElement('span');
  dot.className = `h-2 w-2 rounded-full ${isNonVeg ? 'bg-non-veg' : 'bg-veg'}`;
  wrap.appendChild(dot);
  return wrap;
}

function getDishCartQuantity(dishId, context) {
  const entry = getCartItems(context).find(
    (item) => item.dish.id === dishId || item.dish.uuid === dishId
  );
  return entry ? entry.quantity : 0;
}

function createDishCard(dish, variant, context) {
  const isDesktop = variant === 'desktop';
  const baseClass = isDesktop ? 'd-dish-card h-full' : 'dish-card';
  const paddingClass = isDesktop ? 'p-gutter-xl' : 'p-gutter-lg';
  const gapClass = isDesktop ? 'gap-gutter-xl' : 'gap-gutter-lg';
  const imgSizeClass = isDesktop ? 'h-28 w-28' : 'h-24 w-24';

  const card = document.createElement('div');
  if (dish.available) {
    card.className = `${baseClass} group rounded-md border border-light-outline-variant bg-light-surface-container-lowest ${paddingClass} flex flex-col justify-between gap-gutter-md transition-colors duration-state-change ease-state-change hover:border-light-primary`;
    card.dataset.componentId = 'card-interactive';
    card.dataset.componentType = 'card';
    card.dataset.componentVariant = 'interactive';
  } else {
    card.setAttribute('aria-disabled', 'true');
    card.className = `${baseClass} rounded-md border border-light-outline-variant bg-light-surface-container-low ${paddingClass} flex flex-col justify-between gap-gutter-md opacity-75`;
  }

  card.dataset.tags = dish.tags.join(' ');
  card.dataset.name = dish.searchText;
  card.dataset.dishId = dish.id;

  const infoLink = document.createElement(dish.available ? 'a' : 'div');
  if (dish.available) {
    infoLink.href = buildRouteUrl(ROUTES.dish, { ...context, id: dish.id });
  }
  infoLink.className = `flex items-start justify-between ${gapClass} min-w-0`;

  const left = document.createElement('div');
  left.className = isDesktop
    ? 'flex flex-col justify-between h-full gap-gutter-sm min-w-0'
    : 'flex flex-col gap-gutter-xs min-w-0';

  const topGroup = document.createElement('div');
  topGroup.className = 'flex flex-col gap-gutter-xs';

  const badgesRow = document.createElement('div');
  badgesRow.className = 'flex flex-wrap items-center gap-gutter-sm';
  badgesRow.appendChild(createDietaryBadge(dish.dietary));

  if (!dish.available) {
    const unavail = document.createElement('span');
    unavail.dataset.designTextToken = 'label-md';
    unavail.className =
      'font-label text-label-md rounded-full bg-light-error-container px-gutter-sm py-0.5 text-light-on-error-container';
    unavail.textContent = 'Unavailable';
    badgesRow.appendChild(unavail);
  } else if (dish.badge) {
    const highlight = document.createElement('span');
    highlight.dataset.designTextToken = 'label-md';
    highlight.className =
      'font-label text-label-md rounded-full bg-light-secondary-container px-gutter-sm py-0.5 text-light-on-secondary-container';
    highlight.textContent = dish.badge;
    badgesRow.appendChild(highlight);
  }

  const title = document.createElement('h4');
  title.dataset.designTextToken = isDesktop ? 'title-lg' : 'title-md';
  title.className = isDesktop
    ? dish.available
      ? 'font-title text-title-lg text-light-on-surface group-hover:text-light-primary'
      : 'font-title text-title-lg text-light-on-surface'
    : dish.available
      ? 'font-title text-title-md text-light-on-surface group-hover:text-light-primary'
      : 'font-title text-title-md text-light-on-surface';
  title.textContent = dish.name;

  const desc = document.createElement('p');
  desc.dataset.designTextToken = isDesktop ? 'body-md' : 'body-sm';
  desc.className = isDesktop
    ? 'font-body text-body-md text-light-on-surface-variant line-clamp-2'
    : 'font-body text-body-sm text-light-on-surface-variant line-clamp-2';
  desc.textContent = dish.shortDescription;

  const price = document.createElement('p');
  price.dataset.designTextToken = 'mono-md';
  price.className = `${
    dish.available ? 'text-light-on-surface' : 'text-light-on-surface-variant'
  } font-mono text-mono-md tabular-nums ${isDesktop ? '' : 'pt-gutter-xs'}`.trim();
  price.textContent = formatINR(dish.price);

  if (isDesktop) {
    topGroup.appendChild(badgesRow);
    topGroup.appendChild(title);
    topGroup.appendChild(desc);
    left.appendChild(topGroup);
    left.appendChild(price);
  } else {
    left.appendChild(badgesRow);
    left.appendChild(title);
    left.appendChild(desc);
    left.appendChild(price);
  }

  const img = document.createElement('img');
  img.src = dish.image;
  img.alt = dish.name;
  img.className = `${imgSizeClass} shrink-0 rounded-sm object-cover border border-light-outline-variant${
    dish.available ? '' : ' grayscale'
  }`;
  attachDishImageFallback(img);

  infoLink.appendChild(left);
  infoLink.appendChild(img);
  card.appendChild(infoLink);

  // Zomato-style Add to Cart / Quantity Stepper below the dish
  const actionRow = document.createElement('div');
  actionRow.className =
    'flex items-center justify-between gap-gutter-md border-t border-light-outline-variant pt-gutter-sm';

  if (dish.available) {
    const detailsHint = document.createElement('a');
    detailsHint.href = buildRouteUrl(ROUTES.dish, { ...context, id: dish.id });
    detailsHint.className =
      'font-label text-label-md text-light-on-surface-variant hover:text-light-primary';
    detailsHint.textContent = 'View details';
    actionRow.appendChild(detailsHint);

    const controlSlot = document.createElement('div');
    controlSlot.className = 'flex items-center gap-gutter-xs shrink-0';

    const renderActionControl = () => {
      controlSlot.replaceChildren();
      const qty = getDishCartQuantity(dish.id, context);

      if (qty <= 0) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className =
          'dish-card-add-btn inline-flex items-center gap-gutter-xs rounded-sm border border-light-primary bg-light-surface-container-lowest px-gutter-md py-gutter-xs font-label text-label-md text-light-primary transition-colors duration-state-change ease-state-change hover:bg-light-primary hover:text-light-on-primary';
        addBtn.setAttribute('aria-label', `Add ${dish.name} to cart`);
        addBtn.textContent = '+ Add to Cart';
        addBtn.addEventListener('click', () => {
          const res = addToCart(dish.id, 1, context);
          if (res.ok) {
            renderActionControl();
            syncMenuCartSummary(variant, context);
          }
        });
        controlSlot.appendChild(addBtn);
      } else {
        const stepper = document.createElement('div');
        stepper.className =
          'inline-flex items-center rounded-sm bg-light-primary text-light-on-primary';

        const decBtn = document.createElement('button');
        decBtn.type = 'button';
        decBtn.className =
          'dish-card-qty-dec px-gutter-sm py-gutter-xs font-label text-label-md hover:bg-light-primary-container rounded-l-sm';
        decBtn.setAttribute('aria-label', `Decrease ${dish.name} quantity`);
        decBtn.textContent = '−';
        decBtn.addEventListener('click', () => {
          updateItemQuantity(dish.id, qty - 1, context);
          renderActionControl();
          syncMenuCartSummary(variant, context);
        });

        const qtyVal = document.createElement('span');
        qtyVal.className =
          'dish-card-qty-val px-gutter-sm font-mono text-mono-sm tabular-nums';
        qtyVal.textContent = String(qty);

        const incBtn = document.createElement('button');
        incBtn.type = 'button';
        incBtn.className =
          'dish-card-qty-inc px-gutter-sm py-gutter-xs font-label text-label-md hover:bg-light-primary-container rounded-r-sm';
        incBtn.setAttribute('aria-label', `Increase ${dish.name} quantity`);
        incBtn.textContent = '+';
        incBtn.addEventListener('click', () => {
          updateItemQuantity(dish.id, qty + 1, context);
          renderActionControl();
          syncMenuCartSummary(variant, context);
        });

        stepper.appendChild(decBtn);
        stepper.appendChild(qtyVal);
        stepper.appendChild(incBtn);
        controlSlot.appendChild(stepper);
      }
    };

    renderActionControl();
    actionRow.appendChild(controlSlot);
  } else {
    const unavailNote = document.createElement('span');
    unavailNote.className = 'font-label text-label-md text-light-on-surface-variant';
    unavailNote.textContent = 'Currently unavailable';
    actionRow.appendChild(unavailNote);
  }

  card.appendChild(actionRow);
  return card;
}

function syncMenuCartSummary(variant, context) {
  const totals = getCartTotals(context);
  const tableLabel = formatTableLabel(context.table);

  if (variant === 'mobile') {
    const meta = document.getElementById('mobile-cart-meta');
    const total = document.getElementById('mobile-cart-total');
    if (meta) {
      const noun = totals.itemCount === 1 ? 'item' : 'items';
      meta.textContent = `${tableLabel} · ${totals.itemCount} ${noun}`;
    }
    if (total) {
      total.textContent = formatINR(totals.subtotal);
    }
  } else {
    const desktopCartLabel = document.getElementById('desktop-cart-label');
    if (desktopCartLabel) {
      desktopCartLabel.textContent =
        totals.itemCount > 0
          ? `Cart (${totals.itemCount} · ${formatINR(totals.subtotal)})`
          : 'Cart (0)';
    }
  }
}

function initMenuOrderingMode(variant, context) {
  const directCard = document.getElementById('menu-mode-direct');
  const waiterCard = document.getElementById('menu-mode-waiter');
  const waiterTrigger = document.getElementById('menu-mode-waiter-btn');
  const directBadge = document.getElementById('menu-mode-direct-badge');
  const waiterBadge = document.getElementById('menu-mode-waiter-badge');
  const directIcon = document.getElementById('menu-mode-direct-icon');
  const waiterIcon = document.getElementById('menu-mode-waiter-icon');

  if (!directCard || !waiterCard || !directBadge || !waiterBadge) return;

  const ACTIVE_BADGE =
    'mode-badge font-label text-label-md rounded-full bg-light-primary px-gutter-sm py-0.5 text-light-on-primary';
  const INACTIVE_BADGE =
    'mode-badge font-label text-label-md rounded-full border border-light-outline-variant px-gutter-sm py-0.5 text-light-on-surface-variant';

  function renderMode(mode) {
    const isDirect = mode === ORDERING_MODES.DIRECT;
    const pad = variant === 'desktop' ? 'p-gutter-xl' : 'p-gutter-md';
    const iconSize = variant === 'desktop' ? 'h-10 w-10' : 'mt-0.5 h-8 w-8';

    directCard.setAttribute('aria-pressed', String(isDirect));
    if (waiterTrigger) waiterTrigger.setAttribute('aria-pressed', String(!isDirect));

    if (variant === 'desktop') {
      directCard.className = `${
        isDirect
          ? 'border-2 border-light-primary'
          : 'border border-light-outline-variant'
      } text-left rounded-md bg-light-surface-container-lowest ${pad} flex items-start justify-between gap-gutter-lg transition-colors duration-state-change ease-state-change`;
      waiterCard.className = `${
        !isDirect
          ? 'border-2 border-light-primary'
          : 'border border-light-outline-variant'
      } rounded-md bg-light-surface-container-lowest ${pad} flex items-center justify-between gap-gutter-lg transition-colors duration-state-change ease-state-change`;
    } else {
      directCard.className = `mode-card text-left rounded-md ${
        isDirect
          ? 'border-2 border-light-primary'
          : 'border border-light-outline-variant'
      } bg-light-surface-container-lowest ${pad} flex items-start gap-gutter-md transition-colors duration-state-change ease-state-change`;
      waiterCard.className = `mode-card rounded-md ${
        !isDirect
          ? 'border-2 border-light-primary'
          : 'border border-light-outline-variant'
      } bg-light-surface-container-lowest ${pad} flex flex-col gap-gutter-md transition-colors duration-state-change ease-state-change`;
    }

    directBadge.className = isDirect ? ACTIVE_BADGE : INACTIVE_BADGE;
    directBadge.textContent = isDirect ? 'Active' : 'Select';
    waiterBadge.className = !isDirect ? ACTIVE_BADGE : INACTIVE_BADGE;
    waiterBadge.textContent = !isDirect ? 'Active' : 'Select';

    if (directIcon) {
      directIcon.className = `inline-flex ${iconSize} shrink-0 items-center justify-center rounded-full ${
        isDirect
          ? 'bg-light-primary text-light-on-primary'
          : 'bg-light-surface-container text-light-primary'
      }`;
    }
    if (waiterIcon) {
      waiterIcon.className = `inline-flex ${iconSize} shrink-0 items-center justify-center rounded-full ${
        !isDirect
          ? 'bg-light-primary text-light-on-primary'
          : 'bg-light-surface-container text-light-primary'
      }`;
    }
  }

  renderMode(getOrderingMode(context));

  directCard.addEventListener('click', () => {
    renderMode(setOrderingMode(ORDERING_MODES.DIRECT, context));
  });

  if (waiterTrigger) {
    waiterTrigger.addEventListener('click', () => {
      renderMode(setOrderingMode(ORDERING_MODES.WAITER_ASSISTED, context));
    });
  }
}

function updateMenuHeaderProfile(restaurant, variant) {
  if (!restaurant) return;
  document.title = `${restaurant.name} — Digital Menu`;

  const h1 = document.querySelector('header h1');
  if (h1) h1.textContent = restaurant.name;
  const h2 = document.querySelector('main h2');
  if (h2) h2.textContent = restaurant.name;

  const logoImg = document.querySelector('header img');
  if (logoImg) {
    logoImg.src = restaurant.logo_url || '/images/restaurant/kesar-logo.jpg';
    logoImg.alt = `${restaurant.name} logo`;
    logoImg.addEventListener('error', () => {
      if (logoImg.dataset.fallbackApplied === '1') return;
      logoImg.dataset.fallbackApplied = '1';
      logoImg.src = '/images/restaurant/kesar-logo.jpg';
    });
  }

  const heroImg = document.querySelector('main section img');
  if (heroImg) {
    heroImg.src = restaurant.hero_image_url || '/images/restaurant/kesar-hero.jpg';
    heroImg.alt = `${restaurant.name} dining room`;
    heroImg.addEventListener('error', () => {
      if (heroImg.dataset.fallbackApplied === '1') return;
      heroImg.dataset.fallbackApplied = '1';
      heroImg.src = '/images/restaurant/kesar-hero.jpg';
    });
  }

  const statusBadge = document.querySelector('[data-component-id="badge-success"]');
  if (statusBadge) {
    const textSpan = statusBadge.querySelector('span[data-design-text-token]');
    if (restaurant.is_open) {
      statusBadge.className =
        'inline-flex items-center gap-gutter-xs rounded-full bg-light-tertiary-container px-gutter-md py-gutter-xs text-light-on-tertiary-container';
      if (textSpan) {
        textSpan.textContent =
          variant === 'desktop' && restaurant.opening_hours
            ? `Open · ${restaurant.opening_hours}`
            : 'Open';
      }
    } else {
      statusBadge.className =
        'inline-flex items-center gap-gutter-xs rounded-full bg-light-error-container px-gutter-md py-gutter-xs text-light-on-error-container';
      if (textSpan) textSpan.textContent = 'Closed';
    }
  }
}

function renderCategoryTabs(categories, variant) {
  const isDesktop = variant === 'desktop';
  const tabClass = isDesktop ? 'd-cat-tab' : 'cat-tab';
  const tablist = document.querySelector('[role="tablist"]');
  if (!tablist || !Array.isArray(categories) || categories.length === 0) {
    return document.querySelectorAll(`.${tabClass}`);
  }

  const tabsData = [{ slug: 'all', name: 'All' }, ...categories];
  tablist.replaceChildren();

  const ACTIVE_TAB_CLASS = `${tabClass} shrink-0 rounded-full bg-light-primary px-gutter-lg py-gutter-sm text-light-on-primary transition-colors duration-state-change ease-state-change`;
  const INACTIVE_TAB_CLASS = `${tabClass} shrink-0 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-sm text-light-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low`;

  tabsData.forEach((cat, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
    btn.dataset.category = cat.slug;
    btn.className = idx === 0 ? ACTIVE_TAB_CLASS : INACTIVE_TAB_CLASS;

    const span = document.createElement('span');
    span.dataset.designTextToken = 'label-lg';
    span.className = 'font-label text-label-lg';
    span.textContent = cat.name;
    btn.appendChild(span);
    tablist.appendChild(btn);
  });

  return document.querySelectorAll(`.${tabClass}`);
}

export async function initMenuPage(variant) {
  const isDesktop = variant === 'desktop';
  const listEl = document.getElementById(isDesktop ? 'd-menu-list' : 'menu-list');
  if (!listEl) return;

  const context = getTableContext();
  const tableLabel = formatTableLabel(context.table);

  const headerTableBadge = document.getElementById('menu-table-badge');
  const modeTableLabel = document.getElementById('menu-mode-table');
  if (headerTableBadge) headerTableBadge.textContent = tableLabel;
  if (modeTableLabel) {
    modeTableLabel.textContent = isDesktop
      ? `Choose Your Ordering Experience · ${tableLabel}`
      : tableLabel;
  }

  if (isDesktop) {
    const trackLink = document.getElementById('desktop-track-request-link');
    const wrToken = getWaiterTrackingToken('', context);
    if (trackLink && wrToken) {
      trackLink.href = buildRouteUrl(ROUTES.waiterRequestStatus, {
        ...context,
        token: wrToken,
      });
    }
  }

  initMenuOrderingMode(variant, context);
  syncMenuCartSummary(variant, context);

  // Loading notice while PostgreSQL menu loads
  listEl.replaceChildren();
  const loadingMsg = document.createElement('p');
  loadingMsg.className =
    'col-span-full py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant';
  loadingMsg.textContent = 'Loading menu from kitchen...';
  listEl.appendChild(loadingMsg);

  let menuData;
  try {
    menuData = await apiRequest(`/api/menu/${encodeURIComponent(context.restaurant)}`);
  } catch (err) {
    listEl.replaceChildren();
    const errBox = document.createElement('div');
    errBox.className =
      'col-span-full rounded-md border border-light-error bg-light-error-container p-gutter-xl text-light-on-error-container';
    errBox.textContent = err?.message || 'Unable to load menu. Please try again shortly.';
    listEl.appendChild(errBox);
    return;
  }

  updateMenuHeaderProfile(menuData.restaurant, variant);
  const dishes = setLiveCatalog(menuData.items, menuData.restaurant?.gst_rate);
  syncMenuCartSummary(variant, context);

  listEl.replaceChildren();
  const cards = dishes.map((dish) => {
    const card = createDishCard(dish, variant, context);
    listEl.appendChild(card);
    return card;
  });

  const tabClass = isDesktop ? '.d-cat-tab' : '.cat-tab';
  const tabs = renderCategoryTabs(menuData.categories, variant);
  const searchInput = document.getElementById(isDesktop ? 'desktop-search' : 'menu-search');
  const heading = document.getElementById(
    isDesktop ? 'd-heading' : 'active-category-heading'
  );
  const countEl = document.getElementById(isDesktop ? 'd-dish-count' : 'dish-count');
  const emptyEl = document.getElementById(isDesktop ? 'd-empty' : 'empty-state');

  let activeCat = 'all';

  function filterMenu() {
    const query = (searchInput?.value || '').trim().toLowerCase();
    let visible = 0;

    for (const card of cards) {
      const tags = (card.dataset.tags || '').split(' ');
      const name = (card.dataset.name || '').toLowerCase();
      const matchesCat = activeCat === 'all' || tags.includes(activeCat);
      const matchesQuery = !query || name.includes(query);
      const show = matchesCat && matchesQuery;
      card.hidden = !show;
      if (show) visible++;
    }

    if (countEl) {
      const unit = isDesktop
        ? visible === 1
          ? 'dish'
          : 'dishes'
        : visible === 1
          ? 'item'
          : 'items';
      countEl.textContent = `${visible} ${unit}`;
    }
    if (emptyEl) {
      emptyEl.hidden = visible > 0;
    }
  }

  const ACTIVE_TAB_CLASS = `${tabClass.slice(
    1
  )} shrink-0 rounded-full bg-light-primary px-gutter-lg py-gutter-sm text-light-on-primary transition-colors duration-state-change ease-state-change`;
  const INACTIVE_TAB_CLASS = `${tabClass.slice(
    1
  )} shrink-0 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-sm text-light-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low`;

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activeCat = tab.dataset.category || 'all';
      if (heading) {
        heading.textContent = activeCat === 'all' ? 'All Dishes' : tab.textContent.trim();
      }
      tabs.forEach((t) => {
        const selected = t === tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.className = selected ? ACTIVE_TAB_CLASS : INACTIVE_TAB_CLASS;
      });
      filterMenu();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', filterMenu);
  }

  filterMenu();

  window.addEventListener('pageshow', () => {
    syncMenuCartSummary(variant, context);
  });
}

export async function initDishDetailsPage() {
  const titleEl = document.getElementById('dish-title');
  if (!titleEl) return;

  const context = getTableContext();
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');

  const headerCategory = document.getElementById('dish-header-category');
  const headerTable = document.getElementById('dish-table-badge');
  const imgEl = document.getElementById('dish-image');
  const dietaryBorder = document.getElementById('dish-dietary-border');
  const dietaryDot = document.getElementById('dish-dietary-dot');
  const dietaryLabel = document.getElementById('dish-dietary-label');
  const highlightBadge = document.getElementById('dish-highlight-badge');
  const highlightLabel = document.getElementById('dish-highlight-label');
  const availBadge = document.getElementById('dish-availability-badge');
  const availDot = document.getElementById('dish-availability-dot');
  const availLabel = document.getElementById('dish-availability-label');
  const priceEl = document.getElementById('dish-price');
  const descEl = document.getElementById('dish-description');
  const portionEl = document.getElementById('dish-portion');
  const spiceEl = document.getElementById('dish-spice');
  const prepEl = document.getElementById('dish-prep');
  const ingredientsEl = document.getElementById('dish-ingredients');
  const allergenEl = document.getElementById('dish-allergen');
  const backLinkEl = document.getElementById('dish-back-link');

  if (headerTable) {
    headerTable.textContent = formatTableLabel(context.table);
  }
  if (backLinkEl) {
    backLinkEl.href = buildRouteUrl(ROUTES.menuMobile, context);
  }

  let menuData;
  try {
    menuData = await apiRequest(`/api/menu/${encodeURIComponent(context.restaurant)}`);
    setLiveCatalog(menuData.items, menuData.restaurant?.gst_rate);
  } catch (err) {
    titleEl.textContent = 'Unable to load dish';
    if (descEl) {
      descEl.textContent = err?.message || 'Menu data could not be loaded from server.';
    }
    return;
  }

  const dish = requestedId ? getDishById(requestedId) : getDishById(menuData.items?.[0]?.slug || '');

  if (!dish) {
    document.title = 'Dish Not Found — Kesar Courtyard';
    if (headerCategory) headerCategory.textContent = menuData.restaurant?.name || 'Kesar Courtyard';
    titleEl.textContent = 'Dish not found';
    if (descEl) {
      descEl.textContent = 'The requested dish could not be found on this menu.';
    }
    return;
  }

  document.title = `${dish.name} — ${menuData.restaurant?.name || 'Kesar Courtyard'}`;
  if (headerCategory) {
    headerCategory.textContent = `${menuData.restaurant?.name || 'Kesar Courtyard'} · ${
      dish.categoryLabel
    }`;
  }

  if (imgEl) {
    imgEl.src = dish.image;
    imgEl.alt = dish.name;
    imgEl.className = `h-full w-full object-cover${dish.available ? '' : ' grayscale'}`;
    attachDishImageFallback(imgEl);
  }

  const isNonVeg = dish.dietary === 'non-veg';
  if (dietaryBorder && dietaryDot && dietaryLabel) {
    dietaryBorder.className = `inline-flex h-3.5 w-3.5 items-center justify-center rounded-xs border ${
      isNonVeg ? 'border-non-veg' : 'border-veg'
    }`;
    dietaryDot.className = `h-1.5 w-1.5 rounded-full ${isNonVeg ? 'bg-non-veg' : 'bg-veg'}`;
    dietaryLabel.textContent = isNonVeg ? 'Non-Vegetarian' : 'Vegetarian';
  }

  if (highlightBadge && highlightLabel) {
    if (dish.badge) {
      highlightBadge.hidden = false;
      highlightLabel.textContent = dish.badge;
    } else {
      highlightBadge.hidden = true;
    }
  }

  if (availBadge && availDot && availLabel) {
    if (dish.available) {
      availBadge.className =
        'inline-flex items-center gap-gutter-xs rounded-full bg-light-tertiary-container px-gutter-md py-gutter-xs text-light-on-tertiary-container';
      availDot.className = 'h-1.5 w-1.5 rounded-full bg-light-on-tertiary-container';
      availLabel.textContent = 'Available';
    } else {
      availBadge.className =
        'inline-flex items-center gap-gutter-xs rounded-full bg-light-error-container px-gutter-md py-gutter-xs text-light-on-error-container';
      availDot.className = 'h-1.5 w-1.5 rounded-full bg-light-on-error-container';
      availLabel.textContent = 'Unavailable';
    }
  }

  titleEl.textContent = dish.name;
  if (priceEl) priceEl.textContent = formatINR(dish.price);
  if (descEl) descEl.textContent = dish.detailDescription || dish.shortDescription;
  if (portionEl) portionEl.textContent = dish.portion;
  if (spiceEl) spiceEl.textContent = dish.spiceLevel;
  if (prepEl) prepEl.textContent = dish.prepTime;
  if (ingredientsEl) ingredientsEl.textContent = dish.ingredients;
  if (allergenEl) allergenEl.textContent = dish.allergenNote;
}
