import { FALLBACK_DISH_IMAGE, attachDishImageFallback, formatINR } from '../data/menu.js';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';

function createDietaryBadge(dietary) {
  const isNonVeg = dietary === 'non-veg';
  const outer = document.createElement('span');
  outer.className = `inline-flex h-3.5 w-3.5 items-center justify-center rounded-xs border ${
    isNonVeg ? 'border-non-veg' : 'border-veg'
  } shrink-0`;
  outer.setAttribute('aria-label', isNonVeg ? 'Non-Vegetarian' : 'Vegetarian');
  const dot = document.createElement('span');
  dot.className = `h-1.5 w-1.5 rounded-full ${isNonVeg ? 'bg-non-veg' : 'bg-veg'}`;
  outer.appendChild(dot);
  return outer;
}

function createAdminDishRow(dish, restaurantId, onToggleAvailability, onDeleteDish) {
  const tr = document.createElement('tr');
  tr.className = 'dish-row';
  tr.dataset.dishId = dish.id;
  tr.dataset.name = dish.name.toLowerCase();
  tr.dataset.cat = dish.category_name;
  tr.dataset.status = dish.is_available ? 'available' : 'unavailable';

  // Dish cell
  const tdDish = document.createElement('td');
  tdDish.className = 'px-gutter-lg py-gutter-md';
  const wrap = document.createElement('div');
  wrap.className = 'flex items-center gap-gutter-md';

  const img = document.createElement('img');
  img.src = dish.image_url || FALLBACK_DISH_IMAGE;
  img.alt = dish.name;
  img.className = `h-12 w-12 rounded-sm object-cover border border-light-outline-variant shrink-0${
    dish.is_available ? '' : ' grayscale'
  }`;
  attachDishImageFallback(img);

  const info = document.createElement('div');
  const titleRow = document.createElement('div');
  titleRow.className = 'flex items-center gap-gutter-sm';
  titleRow.appendChild(createDietaryBadge(dish.dietary));

  const titleSpan = document.createElement('span');
  titleSpan.dataset.designTextToken = 'title-md';
  titleSpan.className = 'font-title text-title-md text-light-on-surface';
  titleSpan.textContent = dish.name;
  titleRow.appendChild(titleSpan);

  if (dish.badge) {
    const badgeSpan = document.createElement('span');
    badgeSpan.className =
      'rounded-full bg-light-secondary-container px-gutter-sm py-0.5 font-label text-label-md text-light-on-secondary-container';
    badgeSpan.textContent = dish.badge;
    titleRow.appendChild(badgeSpan);
  }

  const desc = document.createElement('p');
  desc.dataset.designTextToken = 'body-sm';
  desc.className = 'font-body text-body-sm text-light-on-surface-variant';
  desc.textContent = dish.short_description;

  info.appendChild(titleRow);
  info.appendChild(desc);
  wrap.appendChild(img);
  wrap.appendChild(info);
  tdDish.appendChild(wrap);

  // Category cell
  const tdCat = document.createElement('td');
  tdCat.className = 'px-gutter-lg py-gutter-md font-body text-body-md text-light-on-surface';
  tdCat.textContent = dish.category_name;

  // Price cell
  const tdPrice = document.createElement('td');
  tdPrice.className =
    'px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums';
  tdPrice.textContent = formatINR(dish.price);

  // Availability toggle cell
  const tdAvail = document.createElement('td');
  tdAvail.className = 'px-gutter-lg py-gutter-md';
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.setAttribute('role', 'switch');
  toggleBtn.setAttribute('aria-checked', String(dish.is_available));
  toggleBtn.className = dish.is_available
    ? 'avail-toggle inline-flex items-center gap-gutter-xs rounded-full bg-light-tertiary-container px-gutter-md py-gutter-xs text-light-on-tertiary-container'
    : 'avail-toggle inline-flex items-center gap-gutter-xs rounded-full bg-light-error-container px-gutter-md py-gutter-xs text-light-on-error-container';

  const dot = document.createElement('span');
  dot.className = dish.is_available
    ? 'h-2 w-2 rounded-full bg-light-on-tertiary-container'
    : 'h-2 w-2 rounded-full bg-light-on-error-container';
  const lbl = document.createElement('span');
  lbl.className = 'font-label text-label-md';
  lbl.textContent = dish.is_available ? 'Available' : 'Unavailable';

  toggleBtn.appendChild(dot);
  toggleBtn.appendChild(lbl);
  toggleBtn.addEventListener('click', () => onToggleAvailability(dish, toggleBtn));
  tdAvail.appendChild(toggleBtn);

  // Actions cell
  const tdAct = document.createElement('td');
  tdAct.className = 'px-gutter-lg py-gutter-md text-right';
  const actWrap = document.createElement('div');
  actWrap.className = 'inline-flex items-center gap-gutter-sm';

  const editLink = document.createElement('a');
  editLink.href = buildRouteUrl(ROUTES.adminMenuEdit, {
    restaurant: restaurantId,
    id: dish.id,
  });
  editLink.className =
    'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
  editLink.textContent = 'Edit';

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.setAttribute('aria-label', `Delete ${dish.name}`);
  delBtn.className =
    'rounded-sm border border-light-outline-variant p-gutter-xs text-light-error hover:bg-light-error-container';
  const delIcon = document.createElement('span');
  delIcon.className = 'material-symbols-outlined text-title-md';
  delIcon.textContent = 'delete';
  delBtn.appendChild(delIcon);
  delBtn.addEventListener('click', () => onDeleteDish(dish, delBtn));

  actWrap.appendChild(editLink);
  actWrap.appendChild(delBtn);
  tdAct.appendChild(actWrap);

  tr.appendChild(tdDish);
  tr.appendChild(tdCat);
  tr.appendChild(tdPrice);
  tr.appendChild(tdAvail);
  tr.appendChild(tdAct);
  return tr;
}

export async function initAdminMenuPage(session) {
  const tbody = document.getElementById('admin-menu-tbody');
  if (!tbody || !session) return;

  const restaurantId = session.restaurantId;
  const searchInput = document.getElementById('admin-dish-search');
  const catFilter = document.getElementById('admin-cat-filter');
  const statusFilter = document.getElementById('admin-status-filter');
  const feedbackEl = document.getElementById('admin-menu-feedback');

  let dishes = [];

  function showFeedback(message, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.hidden = false;
    feedbackEl.className = isError
      ? 'rounded-sm border border-light-error bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container'
      : 'rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface';
    feedbackEl.textContent = message;
  }

  function renderTableRows() {
    const q = (searchInput?.value || '').trim().toLowerCase();
    const cat = catFilter?.value || 'all';
    const st = statusFilter?.value || 'all';

    const filtered = dishes.filter((dish) => {
      const okName =
        !q ||
        dish.name.toLowerCase().includes(q) ||
        dish.short_description.toLowerCase().includes(q);
      const okCat = cat === 'all' || dish.category_name === cat || dish.category_slug === cat;
      const okStatus =
        st === 'all' ||
        (st === 'available' && dish.is_available) ||
        (st === 'unavailable' && !dish.is_available);
      return okName && okCat && okStatus;
    });

    tbody.replaceChildren();
    if (filtered.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.className =
        'px-gutter-lg py-gutter-2xl text-center font-body text-body-md text-light-on-surface-variant';
      td.textContent =
        dishes.length === 0
          ? 'No menu items created yet. Click "Add Dish" to add your first item.'
          : 'No dishes match the current filters.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const dish of filtered) {
      tbody.appendChild(
        createAdminDishRow(
          dish,
          restaurantId,
          async (targetDish, btn) => {
            btn.disabled = true;
            try {
              const updated = await apiRequest(`/api/admin/menu/${targetDish.id}`, {
                method: 'PATCH',
                auth: true,
                body: { is_available: !targetDish.is_available },
              });
              dishes = dishes.map((d) => (d.id === updated.id ? updated : d));
              showFeedback(
                `${updated.name} marked ${
                  updated.is_available ? 'Available' : 'Unavailable'
                }.`
              );
              renderTableRows();
            } catch (err) {
              if (handleAdminApiError(err)) return;
              showFeedback(err?.message || 'Unable to update availability.', true);
            } finally {
              btn.disabled = false;
            }
          },
          async (targetDish, btn) => {
            btn.disabled = true;
            try {
              await apiRequest(`/api/admin/menu/${targetDish.id}`, {
                method: 'DELETE',
                auth: true,
              });
              dishes = dishes.filter((d) => d.id !== targetDish.id);
              showFeedback(`Removed "${targetDish.name}" from active menu.`);
              renderTableRows();
            } catch (err) {
              if (handleAdminApiError(err)) return;
              showFeedback(err?.message || 'Unable to remove dish.', true);
            } finally {
              btn.disabled = false;
            }
          }
        )
      );
    }
  }

  async function loadData() {
    tbody.replaceChildren();
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.className =
      'px-gutter-lg py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant';
    td.textContent = 'Loading menu items...';
    tr.appendChild(td);
    tbody.appendChild(tr);

    try {
      const [, catList, menuList] = await Promise.all([
        syncAdminSidebarBadges(),
        apiRequest('/api/admin/categories', { auth: true }),
        apiRequest('/api/admin/menu', { auth: true }),
      ]);

      if (catFilter && Array.isArray(catList)) {
        catFilter.replaceChildren();
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = 'All Categories';
        catFilter.appendChild(allOpt);
        for (const cat of catList) {
          const opt = document.createElement('option');
          opt.value = cat.slug;
          opt.textContent = cat.name;
          catFilter.appendChild(opt);
        }
      }

      dishes = Array.isArray(menuList) ? menuList : [];
      renderTableRows();
    } catch (err) {
      if (handleAdminApiError(err)) return;
      showFeedback(err?.message || 'Unable to load menu items.', true);
    }
  }

  if (searchInput) searchInput.addEventListener('input', renderTableRows);
  if (catFilter) catFilter.addEventListener('change', renderTableRows);
  if (statusFilter) statusFilter.addEventListener('change', renderTableRows);

  await loadData();
}

export async function initAdminMenuEditPage(session) {
  const form = document.getElementById('dish-form');
  if (!form || !session) return;

  const restaurantId = session.restaurantId;
  const params = new URLSearchParams(window.location.search);
  const dishId = params.get('id') || '';
  const isEdit = Boolean(dishId);

  const heading = document.getElementById('dish-form-title');
  const nameInput = document.getElementById('dish-name');
  const catSelect = document.getElementById('dish-category');
  const priceInput = document.getElementById('dish-price');
  const descInput = document.getElementById('dish-short-desc');
  const highlightSelect = document.getElementById('dish-highlight');
  const availCheckbox = document.getElementById('dish-available');
  const imgPreview = document.getElementById('dish-image-preview');
  const imgUrlInput = document.getElementById('dish-image-url');
  const errorBox = document.getElementById('dish-form-error');
  const submitBtn = document.querySelector('button[form="dish-form"][type="submit"]');

  if (heading) heading.textContent = isEdit ? 'Edit Dish' : 'Add New Dish';

  try {
    const categories = await apiRequest('/api/admin/categories', { auth: true });
    if (catSelect) {
      catSelect.replaceChildren();
      for (const cat of categories) {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = cat.name;
        catSelect.appendChild(opt);
      }
    }

    if (isEdit) {
      const dish = await apiRequest(`/api/admin/menu/${encodeURIComponent(dishId)}`, {
        auth: true,
      });
      if (nameInput) nameInput.value = dish.name;
      if (catSelect) catSelect.value = dish.category_id;
      if (priceInput) priceInput.value = String(Number(dish.price));
      if (descInput) descInput.value = dish.short_description;
      if (highlightSelect) highlightSelect.value = dish.badge || 'None';
      if (availCheckbox) availCheckbox.checked = Boolean(dish.is_available);
      if (imgPreview) {
        attachDishImageFallback(imgPreview);
        imgPreview.src = dish.image_url || FALLBACK_DISH_IMAGE;
        imgPreview.alt = dish.name;
      }
      if (imgUrlInput) imgUrlInput.value = dish.image_url || '';

      const dietRadio = form.querySelector(`input[name="diet"][value="${dish.dietary}"]`);
      if (dietRadio) dietRadio.checked = true;
    } else {
      if (nameInput) nameInput.value = '';
      if (priceInput) priceInput.value = '';
      if (descInput) descInput.value = '';
      if (highlightSelect) highlightSelect.value = 'None';
      if (availCheckbox) availCheckbox.checked = true;
      if (imgUrlInput) imgUrlInput.value = '';
    }
  } catch (err) {
    if (handleAdminApiError(err)) return;
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = err?.message || 'Unable to load dish details.';
    }
  }

  if (imgUrlInput && imgPreview) {
    imgUrlInput.addEventListener('input', () => {
      if (imgUrlInput.value.trim()) {
        imgPreview.src = imgUrlInput.value.trim();
      }
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (errorBox) errorBox.hidden = true;

    const nameVal = (nameInput?.value || '').trim();
    const priceNum = Number(priceInput?.value);
    const categoryId = catSelect?.value || '';
    const dietaryEl = form.querySelector('input[name="diet"]:checked');
    const dietary = dietaryEl?.value === 'non-veg' ? 'non-veg' : 'veg';

    if (nameVal.length < 2) {
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = 'Dish name must be at least 2 characters.';
      }
      return;
    }
    if (!categoryId) {
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = 'Please select a category.';
      }
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = 'Please enter a valid non-negative price.';
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-disabled', 'true');
    }

    const badgeVal = highlightSelect?.value || 'None';
    const payload = {
      category_id: categoryId,
      name: nameVal,
      price: priceNum.toFixed(2),
      short_description: (descInput?.value || '').trim(),
      detail_description: (descInput?.value || '').trim(),
      dietary,
      badge: badgeVal === 'None' ? '' : badgeVal,
      is_available: Boolean(availCheckbox?.checked),
      image_url: (imgUrlInput?.value || '').trim(),
    };

    try {
      if (isEdit) {
        await apiRequest(`/api/admin/menu/${encodeURIComponent(dishId)}`, {
          method: 'PATCH',
          auth: true,
          body: payload,
        });
      } else {
        await apiRequest('/api/admin/menu', {
          method: 'POST',
          auth: true,
          body: payload,
        });
      }
      window.location.href = buildRouteUrl(ROUTES.adminMenu, {
        restaurant: restaurantId,
      });
    } catch (err) {
      if (handleAdminApiError(err)) return;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-disabled');
      }
      if (errorBox) {
        errorBox.hidden = false;
        errorBox.textContent = err?.message || 'Unable to save dish.';
      }
    }
  });
}
