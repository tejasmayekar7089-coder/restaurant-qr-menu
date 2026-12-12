import QRCode from 'qrcode';
import { ROUTES, buildRouteUrl } from '../router.js';
import { apiRequest } from '../services/api.js';
import { handleAdminApiError, syncAdminSidebarBadges } from './adminAuth.js';

export async function initAdminQrPage(session) {
  const urlInput = document.getElementById('qr-url-input');
  if (!urlInput || !session) return;

  const copyBtn = document.getElementById('qr-copy-btn');
  const qrTitle = document.getElementById('qr-preview-name');
  const qrSubtitle = document.getElementById('qr-preview-subtitle');
  const tableSelect = document.getElementById('qr-table-select');
  const feedbackEl = document.getElementById('qr-feedback');
  const downloadSvgBtn = document.getElementById('qr-download-svg');
  const qrSvg = document.getElementById('qr-svg');

  const slug = session.restaurantId;

  async function renderQrSvg(targetUrl, tableNumber) {
    if (!qrSvg || !targetUrl) return;
    try {
      const svgMarkup = await QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#1c1917',
          light: '#ffffff',
        },
      });
      const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
      const parsedSvg = doc.documentElement;
      if (!parsedSvg || parsedSvg.tagName.toLowerCase() !== 'svg') return;

      const viewBox = parsedSvg.getAttribute('viewBox');
      if (viewBox) qrSvg.setAttribute('viewBox', viewBox);
      qrSvg.setAttribute('aria-label', `QR code for ${slug} Table ${tableNumber} menu`);
      qrSvg.dataset.qrUrl = targetUrl;
      qrSvg.replaceChildren(
        ...Array.from(parsedSvg.childNodes).map((node) => document.importNode(node, true))
      );
    } catch {
      // Keep existing preview if QR generation fails
    }
  }

  async function updateQrUrl(tableNumber = '01') {
    const path = buildRouteUrl(ROUTES.menuMobile, {
      restaurant: slug,
      table: tableNumber,
    });
    const fullUrl = `${window.location.origin}${path}`;
    urlInput.value = fullUrl;
    await renderQrSvg(fullUrl, tableNumber);
  }

  try {
    const [, settings, tables] = await Promise.all([
      syncAdminSidebarBadges(),
      apiRequest('/api/admin/settings', { auth: true }),
      apiRequest('/api/admin/tables', { auth: true }),
    ]);

    if (qrTitle && settings.name) qrTitle.textContent = settings.name;
    if (qrSubtitle && settings.location) {
      qrSubtitle.textContent = `${settings.location}${
        settings.cuisine_type ? ` · ${settings.cuisine_type}` : ''
      }`;
    }

    if (tableSelect && Array.isArray(tables) && tables.length > 0) {
      tableSelect.replaceChildren();
      for (const tbl of tables) {
        const opt = document.createElement('option');
        opt.value = tbl.table_number;
        opt.textContent = `${tbl.label || `Table ${tbl.table_number}`} (${tbl.table_number})`;
        tableSelect.appendChild(opt);
      }
      await updateQrUrl(tables[0].table_number);
      tableSelect.addEventListener('change', () => {
        void updateQrUrl(tableSelect.value);
      });
    } else {
      await updateQrUrl('01');
    }
  } catch (err) {
    if (handleAdminApiError(err)) return;
    await updateQrUrl('01');
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(urlInput.value);
        if (feedbackEl) {
          feedbackEl.hidden = false;
          feedbackEl.textContent = 'Menu QR URL copied to clipboard.';
        }
      } catch {
        urlInput.select();
        if (feedbackEl) {
          feedbackEl.hidden = false;
          feedbackEl.textContent = 'Select and copy the destination URL above.';
        }
      }
    });
  }

  if (downloadSvgBtn && qrSvg) {
    downloadSvgBtn.addEventListener('click', () => {
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(qrSvg);
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const tableNum = tableSelect?.value || '01';
      a.download = `${slug}-table-${tableNum}-qr.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }
}
