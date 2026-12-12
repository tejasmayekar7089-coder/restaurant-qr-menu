import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';

export async function initAdminSettingsPage(session) {
  const saveBtn = document.getElementById('settings-save-btn');
  if (!saveBtn || !session) return;

  const nameInput = document.getElementById('settings-name');
  const cuisineInput = document.getElementById('settings-cuisine');
  const descInput = document.getElementById('settings-description');
  const locationInput = document.getElementById('settings-location');
  const hoursInput = document.getElementById('settings-hours');
  const openCheckbox = document.getElementById('settings-is-open');
  const logoImg = document.getElementById('settings-logo-img');
  const heroImg = document.getElementById('settings-hero-img');
  const feedbackEl = document.getElementById('settings-feedback');

  function showFeedback(message, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.hidden = false;
    feedbackEl.className = isError
      ? 'rounded-sm border border-light-error bg-light-error-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-error-container'
      : 'rounded-sm border border-light-outline-variant bg-light-surface-container-low px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface';
    feedbackEl.textContent = message;
  }

  try {
    const [, settings] = await Promise.all([
      syncAdminSidebarBadges(),
      apiRequest('/api/admin/settings', { auth: true }),
    ]);

    if (nameInput) nameInput.value = settings.name || '';
    if (cuisineInput) cuisineInput.value = settings.cuisine_type || '';
    if (descInput) descInput.value = settings.description || '';
    if (locationInput) locationInput.value = settings.location || '';
    if (hoursInput) hoursInput.value = settings.opening_hours || '';
    if (openCheckbox) openCheckbox.checked = Boolean(settings.is_open);
    if (logoImg && settings.logo_url) logoImg.src = settings.logo_url;
    if (heroImg && settings.hero_image_url) heroImg.src = settings.hero_image_url;
  } catch (err) {
    if (handleAdminApiError(err)) return;
    showFeedback(err?.message || 'Unable to load restaurant settings.', true);
  }

  saveBtn.addEventListener('click', async () => {
    const nameVal = (nameInput?.value || '').trim();
    if (nameVal.length < 2) {
      showFeedback('Restaurant name must be at least 2 characters.', true);
      return;
    }

    saveBtn.disabled = true;
    try {
      const updated = await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        auth: true,
        body: {
          name: nameVal,
          cuisine_type: (cuisineInput?.value || '').trim(),
          description: (descInput?.value || '').trim(),
          location: (locationInput?.value || '').trim(),
          opening_hours: (hoursInput?.value || '').trim(),
          is_open: Boolean(openCheckbox?.checked),
        },
      });
      const brandEl = document.getElementById('admin-brand-name');
      if (brandEl && updated.name) brandEl.textContent = updated.name;
      showFeedback('Restaurant settings saved and public menu cache refreshed.');
    } catch (err) {
      if (handleAdminApiError(err)) return;
      showFeedback(err?.message || 'Unable to save restaurant settings.', true);
    } finally {
      saveBtn.disabled = false;
    }
  });
}
