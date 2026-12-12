import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';

function createCategoryRow(cat, idx, total, callbacks) {
  const li = document.createElement('li');
  li.className = 'cat-item px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-lg';
  li.dataset.categoryId = cat.id;

  const left = document.createElement('div');
  left.className = 'flex items-center gap-gutter-md flex-1 min-w-0';

  const dragIcon = document.createElement('span');
  dragIcon.className = 'material-symbols-outlined text-title-md text-light-on-surface-variant';
  dragIcon.textContent = 'drag_indicator';

  const nameSpan = document.createElement('span');
  nameSpan.dataset.designTextToken = 'title-md';
  nameSpan.className = 'font-title text-title-md text-light-on-surface';
  nameSpan.textContent = cat.name;

  const countPill = document.createElement('span');
  countPill.dataset.designTextToken = 'mono-sm';
  countPill.className =
    'rounded-full bg-light-surface-container-high px-gutter-sm py-0.5 font-mono text-mono-sm text-light-on-surface tabular-nums';
  const count = cat.dish_count || 0;
  countPill.textContent = `${count} ${count === 1 ? 'dish' : 'dishes'}`;

  left.appendChild(dragIcon);
  left.appendChild(nameSpan);
  left.appendChild(countPill);

  if (!cat.is_active) {
    const inactivePill = document.createElement('span');
    inactivePill.className =
      'rounded-full bg-light-error-container px-gutter-sm py-0.5 font-label text-label-md text-light-on-error-container';
    inactivePill.textContent = 'Hidden';
    left.appendChild(inactivePill);
  }

  const actions = document.createElement('div');
  actions.className = 'flex items-center gap-gutter-sm shrink-0';

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.setAttribute('aria-label', 'Move up');
  upBtn.disabled = idx === 0;
  upBtn.className =
    'move-up rounded-sm border border-light-outline-variant p-gutter-xs text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40';
  const upIcon = document.createElement('span');
  upIcon.className = 'material-symbols-outlined text-title-md';
  upIcon.textContent = 'arrow_upward';
  upBtn.appendChild(upIcon);
  upBtn.addEventListener('click', () => callbacks.onMove(idx, idx - 1));

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.setAttribute('aria-label', 'Move down');
  downBtn.disabled = idx === total - 1;
  downBtn.className =
    'move-down rounded-sm border border-light-outline-variant p-gutter-xs text-light-on-surface-variant hover:bg-light-surface-container-low disabled:opacity-40';
  const downIcon = document.createElement('span');
  downIcon.className = 'material-symbols-outlined text-title-md';
  downIcon.textContent = 'arrow_downward';
  downBtn.appendChild(downIcon);
  downBtn.addEventListener('click', () => callbacks.onMove(idx, idx + 1));

  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.className =
    'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
  renameBtn.textContent = 'Rename';
  renameBtn.addEventListener('click', () => {
    const inlineInput = document.createElement('input');
    inlineInput.type = 'text';
    inlineInput.value = cat.name;
    inlineInput.className =
      'rounded-sm border border-light-primary bg-light-surface-container-lowest px-gutter-sm py-0.5 text-body-md font-body text-light-on-surface';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className =
      'rounded-sm bg-light-primary px-gutter-md py-gutter-xs font-label text-label-md text-light-on-primary';
    saveBtn.textContent = 'Save';
    saveBtn.addEventListener('click', () => {
      const nextName = inlineInput.value.trim();
      if (nextName && nextName !== cat.name) {
        callbacks.onRename(cat, nextName);
      } else {
        callbacks.rerender();
      }
    });

    nameSpan.replaceWith(inlineInput);
    renameBtn.replaceWith(saveBtn);
    inlineInput.focus();
  });

  const toggleActiveBtn = document.createElement('button');
  toggleActiveBtn.type = 'button';
  toggleActiveBtn.className =
    'rounded-sm border border-light-outline-variant px-gutter-md py-gutter-xs font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low';
  toggleActiveBtn.textContent = cat.is_active ? 'Hide' : 'Show';
  toggleActiveBtn.addEventListener('click', () => callbacks.onToggleActive(cat));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.setAttribute('aria-label', `Delete ${cat.name}`);
  delBtn.className =
    'rounded-sm border border-light-outline-variant p-gutter-xs text-light-error hover:bg-light-error-container';
  const delIcon = document.createElement('span');
  delIcon.className = 'material-symbols-outlined text-title-md';
  delIcon.textContent = 'delete';
  delBtn.appendChild(delIcon);
  delBtn.addEventListener('click', () => callbacks.onDelete(cat));

  actions.appendChild(upBtn);
  actions.appendChild(downBtn);
  actions.appendChild(renameBtn);
  actions.appendChild(toggleActiveBtn);
  actions.appendChild(delBtn);

  li.appendChild(left);
  li.appendChild(actions);
  return li;
}

export async function initAdminCategoriesPage(session) {
  const listEl = document.getElementById('cat-list');
  if (!listEl || !session) return;

  const newInput = document.getElementById('new-cat-input');
  const addBtn = document.getElementById('add-cat-btn');
  const feedbackEl = document.getElementById('cat-feedback');

  let categories = [];

  function showFeedback(message, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.hidden = false;
    feedbackEl.className = isError
      ? 'rounded-sm border border-light-error bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container'
      : 'rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface';
    feedbackEl.textContent = message;
  }

  function renderList() {
    listEl.replaceChildren();
    if (categories.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className =
        'px-gutter-xl py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant';
      emptyLi.textContent = 'No categories created yet.';
      listEl.appendChild(emptyLi);
      return;
    }

    const callbacks = {
      rerender: renderList,
      onMove: async (fromIdx, toIdx) => {
        if (toIdx < 0 || toIdx >= categories.length) return;
        const reordered = [...categories];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        try {
          categories = await apiRequest('/api/admin/categories/reorder', {
            method: 'POST',
            auth: true,
            body: { category_ids: reordered.map((c) => c.id) },
          });
          showFeedback('Category display order saved.');
          renderList();
        } catch (err) {
          if (handleAdminApiError(err)) return;
          showFeedback(err?.message || 'Unable to reorder categories.', true);
        }
      },
      onRename: async (cat, nextName) => {
        try {
          const updated = await apiRequest(`/api/admin/categories/${cat.id}`, {
            method: 'PATCH',
            auth: true,
            body: { name: nextName },
          });
          categories = categories.map((c) => (c.id === updated.id ? updated : c));
          showFeedback(`Renamed category to "${updated.name}".`);
          renderList();
        } catch (err) {
          if (handleAdminApiError(err)) return;
          showFeedback(err?.message || 'Unable to rename category.', true);
          renderList();
        }
      },
      onToggleActive: async (cat) => {
        try {
          const updated = await apiRequest(`/api/admin/categories/${cat.id}`, {
            method: 'PATCH',
            auth: true,
            body: { is_active: !cat.is_active },
          });
          categories = categories.map((c) => (c.id === updated.id ? updated : c));
          showFeedback(
            `Category "${updated.name}" is now ${updated.is_active ? 'visible' : 'hidden'}.`
          );
          renderList();
        } catch (err) {
          if (handleAdminApiError(err)) return;
          showFeedback(err?.message || 'Unable to update category.', true);
        }
      },
      onDelete: async (cat) => {
        try {
          await apiRequest(`/api/admin/categories/${cat.id}`, {
            method: 'DELETE',
            auth: true,
          });
          categories = categories.filter((c) => c.id !== cat.id);
          showFeedback(`Removed category "${cat.name}".`);
          renderList();
        } catch (err) {
          if (handleAdminApiError(err)) return;
          showFeedback(err?.message || 'Unable to delete category.', true);
        }
      },
    };

    categories.forEach((cat, idx) => {
      listEl.appendChild(createCategoryRow(cat, idx, categories.length, callbacks));
    });
  }

  async function loadData() {
    try {
      const [, catList] = await Promise.all([
        syncAdminSidebarBadges(),
        apiRequest('/api/admin/categories', { auth: true }),
      ]);
      categories = Array.isArray(catList) ? catList : [];
      renderList();
    } catch (err) {
      if (handleAdminApiError(err)) return;
      showFeedback(err?.message || 'Unable to load categories.', true);
    }
  }

  if (addBtn && newInput) {
    addBtn.addEventListener('click', async () => {
      const name = newInput.value.trim();
      if (!name) {
        showFeedback('Please enter a category name.', true);
        return;
      }
      addBtn.disabled = true;
      try {
        const created = await apiRequest('/api/admin/categories', {
          method: 'POST',
          auth: true,
          body: { name },
        });
        categories.push(created);
        newInput.value = '';
        showFeedback(`Created category "${created.name}".`);
        renderList();
      } catch (err) {
        if (handleAdminApiError(err)) return;
        showFeedback(err?.message || 'Unable to create category.', true);
      } finally {
        addBtn.disabled = false;
      }
    });
  }

  await loadData();
}
