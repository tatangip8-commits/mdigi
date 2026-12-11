/**
 * ============================================================================
 * mdigi Travel Umroh & Tour Organizer (Modul Vertikal #27)
 * Manajemen Paket & Kloter Keberangkatan, Manifest Jamaah, Checklist Dokumen
 * (KTP, KK, Paspor <7 Bln, Vaksin Meningitis, Visa & Koper), Tabungan/Cicilan
 * Umroh & Pelunasan QRIS 0%, Agen Syiar & Fee Komisi, Jadwal Manasik & Portal Jamaah
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s)),
    formatRp: (n) => (typeof global.formatRp === 'function' ? global.formatRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID')),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({
          phone: phone || '',
          recipientName: recipientName || 'Jamaah',
          title: 'Kirim Pesan WhatsApp',
          message: message || '',
        });
      }
    },
  };

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => {
        t.data = d;
      });
    }
  }

  function openReceiptPreview(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const items = Array.isArray(o.items) ? o.items : [];
    const total = Number(o.total || 0);
    const title = o.docTitle || 'Kwitansi Pembayaran Umroh';
    const refNo = o.refNo || '-';
    const custLabel = o.customerLabel || 'Jamaah';
    const custName = o.customerName || '-';
    const payMethod = o.paymentMethod || 'Transfer Bank';
    const addr = (tenant.settings && tenant.settings.address) || tenant.address || '';
    const ppiu = (tenant.data && tenant.data.umroh_config && tenant.data.umroh_config.ppiu_license) || '';
    const footerNote = (tenant.data && tenant.data.umroh_config && tenant.data.umroh_config.wa_footer) || 'Semoga menjadi Umroh yang mabrur & penuh keberkahan.';

    const rows58 = items
      .map(
        (it) => `
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;margin:3px 0;">
            <span>${Utils.escapeHtml(it.label)}</span>
            <span style="font-family:monospace;white-space:nowrap;">${Utils.formatRp(it.amount)}</span>
          </div>`
      )
      .join('');

    const html58 = `
      <div style="font-family:monospace;font-size:11px;line-height:1.45;color:#0f172a;">
        <div style="text-align:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;font-size:13px;">${Utils.escapeHtml(tenant.name || 'Travel Umroh')}</div>
          ${ppiu ? `<div style="font-size:9px;color:#047857;">${Utils.escapeHtml(ppiu)}</div>` : ''}
          ${addr ? `<div style="font-size:10px;color:#475569;">${Utils.escapeHtml(addr)}</div>` : ''}
        </div>
        <div style="margin-bottom:6px;">
          <div><strong>${Utils.escapeHtml(title)}</strong></div>
          <div>No: ${Utils.escapeHtml(refNo)}</div>
          <div>Tgl: ${Utils.formatDate(Utils.todayISO())}</div>
          <div>${Utils.escapeHtml(custLabel)}: ${Utils.escapeHtml(custName)}</div>
          <div>Metode: ${Utils.escapeHtml(payMethod)}</div>
        </div>
        <div style="border-top:1px dashed #94a3b8;border-bottom:1px dashed #94a3b8;padding:6px 0;margin:6px 0;">
          ${rows58}
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:12px;margin-bottom:8px;">
          <span>TOTAL</span>
          <span>${Utils.formatRp(total)}</span>
        </div>
        <div style="text-align:center;font-size:10px;color:#475569;border-top:1px dashed #94a3b8;padding-top:6px;">
          ${Utils.escapeHtml(footerNote)}
        </div>
      </div>`;

    const rowsA5 = items
      .map(
        (it, idx) => `
          <tr>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${Utils.escapeHtml(it.label)}</td>
            <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${Utils.formatRp(it.amount)}</td>
          </tr>`
      )
      .join('');

    const htmlA5 = `
      <div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;">${Utils.escapeHtml(tenant.name || 'Travel Umroh & Tour')}</div>
            ${ppiu ? `<div style="font-size:11px;font-weight:600;color:#047857;margin-top:2px;">${Utils.escapeHtml(ppiu)}</div>` : ''}
            ${addr ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${Utils.escapeHtml(addr)}</div>` : ''}
          </div>
          <div style="text-align:right;">
            <div style="font-size:13px;font-weight:700;color:#059669;">${Utils.escapeHtml(title)}</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;">${Utils.escapeHtml(refNo)}</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:12px;font-size:11px;color:#334155;">
          <div><strong>${Utils.escapeHtml(custLabel)}:</strong> ${Utils.escapeHtml(custName)}</div>
          <div><strong>Tanggal:</strong> ${Utils.formatDate(Utils.todayISO())} • <strong>Metode:</strong> ${Utils.escapeHtml(payMethod)}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:12px;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;font-size:11px;color:#475569;">
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;width:36px;">No</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Keterangan Pembayaran</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Nominal</th>
            </tr>
          </thead>
          <tbody>${rowsA5}</tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="padding:10px 8px;text-align:right;font-weight:700;">TOTAL DITERIMA</td>
              <td style="padding:10px 8px;text-align:right;font-family:monospace;font-weight:800;font-size:14px;color:#059669;">${Utils.formatRp(total)}</td>
            </tr>
          </tfoot>
        </table>
        <div style="font-size:11px;color:#64748b;border-top:1px dashed #cbd5e1;padding-top:8px;">
          ${Utils.escapeHtml(footerNote)}
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: `${title} — ${refNo}`,
        paper: o.paper || 'A5',
        htmlByPaper: { A5: htmlA5, '58mm': html58 },
        waSummary: o.waText || `${title} ${tenant.name || ''}\nNo: ${refNo}\n${custLabel}: ${custName}\nTotal: ${Utils.formatRp(total)} (${payMethod})`,
        waPhone: o.customerWa || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
        waName: custName,
      });
    }
  }

  function openManifestPrint(tenant, pkg, pilgrims) {
    const ppiu = (tenant.data && tenant.data.umroh_config && tenant.data.umroh_config.ppiu_license) || '';
    const rows = pilgrims
      .map(
        (p, idx) => `
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${idx + 1}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${Utils.escapeHtml(p.reg_no)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:600;">${Utils.escapeHtml(p.full_name)}<div style="font-size:10px;color:#64748b;">${Utils.escapeHtml(p.gender)} • ${Utils.escapeHtml(p.phone_wa || '-')}</div></td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${Utils.escapeHtml(p.passport_no || '-')}<div style="font-size:10px;color:#64748b;">Exp: ${Utils.escapeHtml(p.passport_expiry || '-')}</div></td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${Utils.escapeHtml(p.room_type)}<div style="font-size:10px;color:#047857;">${Utils.escapeHtml(p.room_group || '-')}</div></td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${Utils.escapeHtml(p.doc_visa || 'Belum')}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${p.paid_amount >= p.package_price ? 'Lunas' : 'Sisa ' + Utils.formatRp(Math.max(0, p.package_price - p.paid_amount))}</td>
          </tr>`
      )
      .join('');

    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;font-size:11px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:14px;">
          <div>
            <div style="font-size:17px;font-weight:800;">${Utils.escapeHtml(tenant.name || 'Travel Umroh & Tour')}</div>
            ${ppiu ? `<div style="font-size:11px;color:#047857;font-weight:600;">${Utils.escapeHtml(ppiu)}</div>` : ''}
            <div style="font-size:11px;color:#475569;margin-top:2px;">MANIFEST KEBERANGKATAN &amp; ROOMING LIST JAMAAH</div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:700;font-size:13px;color:#059669;">${Utils.escapeHtml(pkg ? pkg.code : 'SEMUA KLOTER')}</div>
            <div style="font-size:11px;color:#334155;">${Utils.escapeHtml(pkg ? pkg.name : 'Rekap Manifest Jamaah')}</div>
            ${pkg ? `<div style="font-size:10px;color:#64748b;">Berangkat: ${Utils.formatDate(pkg.departure_date)} • ${Utils.escapeHtml(pkg.airline || '-')}</div>` : ''}
          </div>
        </div>
        ${
          pkg
            ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin-bottom:12px;font-size:10.5px;">
                <div><strong>Hotel Makkah:</strong> ${Utils.escapeHtml(pkg.hotel_makkah || '-')}</div>
                <div><strong>Hotel Madinah:</strong> ${Utils.escapeHtml(pkg.hotel_madinah || '-')}</div>
                <div><strong>Muthawwif / TL:</strong> ${Utils.escapeHtml(pkg.muthawwif_name || '-')}</div>
              </div>`
            : ''
        }
        <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:6px 8px;border:1px solid #cbd5e1;width:30px;text-align:center;">No</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;">No. Reg</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;">Nama Lengkap Jamaah</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;">Paspor &amp; Masa Berlaku</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Kamar</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Visa</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Pembayaran</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="7" style="padding:16px;text-align:center;color:#64748b;">Belum ada jamaah di kloter ini.</td></tr>'}</tbody>
        </table>
        <div style="margin-top:16px;display:flex;justify-content:space-between;font-size:10.5px;color:#475569;">
          <div>Total Manifest: <strong>${pilgrims.length} Jamaah</strong></div>
          <div>Dicetak: ${Utils.formatDate(Utils.todayISO())}</div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: `Manifest Jamaah — ${pkg ? pkg.code : 'Semua Kloter'}`,
        paper: 'A4',
        htmlContent: htmlA4,
      });
    }
  }

  function openQrisPay(opts) {
    const o = opts || {};
    const tenant = o.tenant || {};
    const staticQris =
      (tenant.settings && tenant.settings.qris_static) ||
      tenant.qris_static ||
      (global.BUKAS_CONFIG && global.BUKAS_CONFIG.ownerQrisStatic) ||
      '';
    if (global.UI && typeof global.UI.openQrisModal === 'function') {
      global.UI.openQrisModal({
        title: o.title || 'Pembayaran QRIS Dinamis 0%',
        subtitle: o.subtitle || tenant.name || '',
        merchantName: tenant.name || 'Travel Umroh',
        staticQris,
        amount: Number(o.amount || 0),
        waPhone: o.waPhone || (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
        waName: o.waName || tenant.name || 'Jamaah',
        onConfirmPaid: typeof o.onConfirm === 'function' ? o.onConfirm : undefined,
      });
    }
  }

  const PACKAGE_CATEGORIES = ['Umroh Reguler', 'Umroh VIP', 'Umroh Plus Turki', 'Halal Tour', 'Haji Khusus'];
  const ROOM_TYPES = ['Quad', 'Triple', 'Double'];
  const VISA_STATUSES = ['Belum', 'Proses', 'Terbit'];

  const uiState = {
    pkgFilter: 'Semua',
    pilgrimPkgFilter: 'Semua',
    pilgrimVisaFilter: 'Semua',
    pilgrimSearch: '',
    jamaahSubTab: 'daftar',
    qrTagMode: 'koper',
    payFilter: 'Semua',
    paySearch: '',
    portalQuery: 'REG-001',
  };

  function generateQrDataUrl(text, size) {
    const px = size || 128;
    try {
      if (typeof global.QRCode === 'function') {
        const tmp = document.createElement('div');
        tmp.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:' + px + 'px;height:' + px + 'px;opacity:0;pointer-events:none;';
        document.body.appendChild(tmp);
        new global.QRCode(tmp, {
          text: String(text || 'MDIGI-UMROH'),
          width: px,
          height: px,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: global.QRCode.CorrectLevel ? global.QRCode.CorrectLevel.M : 0,
        });
        const canvas = tmp.querySelector('canvas');
        const img = tmp.querySelector('img');
        let dataUrl = '';
        if (canvas && typeof canvas.toDataURL === 'function') {
          dataUrl = canvas.toDataURL('image/png');
        } else if (img && img.src) {
          dataUrl = img.src;
        }
        tmp.remove();
        if (dataUrl) return dataUrl;
      }
    } catch (e) {}
    return '';
  }

  function buildPilgrimQrPayload(tenant, pkg, p) {
    const adminWa = (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '';
    return [
      `TRAVEL:${tenant.name || 'Umroh'}`,
      `REG:${p.reg_no || '-'}`,
      `NAMA:${p.full_name || '-'}`,
      `KLOTER:${p.package_code || (pkg && pkg.code) || '-'}`,
      `KAMAR:${p.room_group || '-'} (${p.room_type || 'Quad'})`,
      `MAKKAH:${p.room_makkah || '-'} | MADINAH:${p.room_madinah || '-'}`,
      `BUS:${p.bus_no || 'Bus 1'}`,
      adminWa ? `DARURAT:${adminWa}` : '',
    ].filter(Boolean).join('\n');
  }

  function openRoomingListPrint(tenant, pkg, pilgrims) {
    const ppiu = (tenant.data && tenant.data.umroh_config && tenant.data.umroh_config.ppiu_license) || '';
    const groupsMap = {};
    pilgrims.forEach((p) => {
      const key = `${p.room_group || 'BELUM-ATUR'} (${p.room_type || 'Quad'})`;
      if (!groupsMap[key]) groupsMap[key] = [];
      groupsMap[key].push(p);
    });
    const roomKeys = Object.keys(groupsMap).sort();
    const rowsHtml = roomKeys
      .map((rk) => {
        const members = groupsMap[rk];
        return members
          .map(
            (p, mIdx) => `
          <tr>
            ${mIdx === 0 ? `<td rowspan="${members.length}" style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:700;background:#f8fafc;vertical-align:top;">${Utils.escapeHtml(rk)}<div style="font-size:10px;color:#047857;font-weight:600;margin-top:2px;">${members.length} Jamaah</div></td>` : ''}
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${Utils.escapeHtml(p.reg_no)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:600;">${Utils.escapeHtml(p.full_name)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${Utils.escapeHtml(p.gender || '-')}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;text-align:center;">${Utils.escapeHtml(p.room_makkah || '-')}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;text-align:center;">${Utils.escapeHtml(p.room_madinah || '-')}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${Utils.escapeHtml(p.bus_no || 'Bus 1')}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${Utils.escapeHtml(p.phone_wa || '-')}</td>
          </tr>`
          )
          .join('');
      })
      .join('');

    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;font-size:11px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #059669;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div style="font-size:16px;font-weight:800;">ROOMING LIST HOTEL JAMAAH</div>
            <div style="font-size:12px;font-weight:700;color:#334155;">${Utils.escapeHtml(tenant.name || 'Travel Umroh')}</div>
            ${ppiu ? `<div style="font-size:10px;color:#047857;">${Utils.escapeHtml(ppiu)}</div>` : ''}
          </div>
          <div style="text-align:right;font-size:11px;">
            <div style="font-weight:700;color:#059669;">${Utils.escapeHtml(pkg ? pkg.code + ' — ' + pkg.name : 'Semua Kloter')}</div>
            ${pkg ? `<div>Makkah: <strong>${Utils.escapeHtml(pkg.hotel_makkah || '-')}</strong></div><div>Madinah: <strong>${Utils.escapeHtml(pkg.hotel_madinah || '-')}</strong></div>` : ''}
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Grup Kamar</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">No. Reg</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Nama Jamaah</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">L/P</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Kmr Makkah</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Kmr Madinah</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">Bus</th>
              <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">No. WA</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || '<tr><td colspan="8" style="padding:14px;text-align:center;color:#64748b;">Belum ada jamaah pada kloter ini.</td></tr>'}</tbody>
        </table>
        <div style="margin-top:14px;display:flex;justify-content:space-between;font-size:10.5px;color:#475569;">
          <div>Total: <strong>${pilgrims.length} Jamaah</strong> · <strong>${roomKeys.length} Grup Kamar</strong></div>
          <div>Dicetak: ${Utils.formatDate(Utils.todayISO())}</div>
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: `Rooming List Hotel — ${pkg ? pkg.code : 'Semua Kloter'}`,
        paper: 'A4',
        htmlContent: htmlA4,
      });
    }
  }

  function openQrLuggageSheetPrint(tenant, packages, pilgrims, mode) {
    const ppiu = (tenant.data && tenant.data.umroh_config && tenant.data.umroh_config.ppiu_license) || '';
    const adminWa = (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '-';
    const isIdCard = mode === 'idcard';
    const cardsHtml = pilgrims
      .map((p) => {
        const pkg = packages.find((k) => k.id === p.package_id) || null;
        const qrImg = generateQrDataUrl(buildPilgrimQrPayload(tenant, pkg, p), 120);
        return `
          <div style="border:2px dashed #0f172a;border-radius:10px;padding:10px;background:#ffffff;break-inside:avoid;page-break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #059669;padding-bottom:6px;margin-bottom:8px;">
              <div>
                <div style="font-size:11px;font-weight:800;color:#059669;text-transform:uppercase;">${isIdCard ? 'ID CARD JAMAAH UMROH' : 'LABEL KOPER / BAGASI JAMAAH'}</div>
                <div style="font-size:12px;font-weight:800;color:#0f172a;">${Utils.escapeHtml(tenant.name || 'Travel Umroh')}</div>
                ${ppiu ? `<div style="font-size:9px;color:#475569;">${Utils.escapeHtml(ppiu)}</div>` : ''}
              </div>
              <div style="font-family:monospace;font-size:11px;font-weight:800;background:#0f172a;color:#fff;padding:3px 7px;border-radius:5px;">${Utils.escapeHtml(p.package_code || (pkg && pkg.code) || 'KLOTER')}</div>
            </div>
            <div style="display:flex;gap:10px;align-items:center;">
              <div style="width:94px;height:94px;flex-shrink:0;border:1px solid #cbd5e1;border-radius:6px;display:flex;align-items:center;justify-content:center;padding:4px;background:#fff;">
                ${qrImg ? `<img src="${qrImg}" alt="QR ${Utils.escapeHtml(p.reg_no)}" style="width:86px;height:86px;display:block;" />` : `<div style="font-family:monospace;font-size:10px;text-align:center;">${Utils.escapeHtml(p.reg_no)}</div>`}
              </div>
              <div style="flex:1;min-width:0;font-size:10.5px;line-height:1.4;">
                <div style="font-size:13px;font-weight:800;color:#0f172a;margin-bottom:2px;">${Utils.escapeHtml(p.full_name)}</div>
                <div><strong>No. Reg:</strong> <span style="font-family:monospace;">${Utils.escapeHtml(p.reg_no)}</span></div>
                <div><strong>Kamar / Bus:</strong> ${Utils.escapeHtml(p.room_group || '-')} (${Utils.escapeHtml(p.room_type || 'Quad')}) · ${Utils.escapeHtml(p.bus_no || 'Bus 1')}</div>
                ${p.room_makkah || p.room_madinah ? `<div><strong>Makkah/Madinah:</strong> ${Utils.escapeHtml(p.room_makkah || '-')} / ${Utils.escapeHtml(p.room_madinah || '-')}</div>` : ''}
                ${pkg ? `<div style="font-size:9.5px;color:#334155;"><strong>Hotel:</strong> ${Utils.escapeHtml(pkg.hotel_makkah || '-')}</div>` : ''}
              </div>
            </div>
            <div style="margin-top:8px;padding-top:5px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:9.5px;color:#334155;">
              <span><strong>Kontak Darurat TL/Kantor:</strong> ${Utils.escapeHtml(adminWa)}</span>
              <span><strong>WA Jamaah:</strong> ${Utils.escapeHtml(p.phone_wa || '-')}</span>
            </div>
          </div>`;
      })
      .join('');

    const htmlA4 = `
      <div style="font-family:system-ui,sans-serif;color:#0f172a;">
        <div style="margin-bottom:10px;font-size:11px;color:#475569;display:flex;justify-content:space-between;">
          <span><strong>${isIdCard ? 'Lembar Cetak ID Card Jamaah QR' : 'Lembar Cetak Label Koper / Bagasi QR'}</strong> — ${Utils.escapeHtml(tenant.name)} (${pilgrims.length} jamaah)</span>
          <span>Gunting mengikuti garis putus-putus &amp; laminating</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px;">
          ${cardsHtml || '<div style="grid-column:span 2;padding:24px;text-align:center;color:#64748b;">Belum ada data jamaah untuk dicetak.</div>'}
        </div>
      </div>`;

    if (global.UI && typeof global.UI.openPrintModal === 'function') {
      global.UI.openPrintModal({
        title: `${isIdCard ? 'ID Card QR Jamaah' : 'Label Koper QR Jamaah'} (${pilgrims.length})`,
        paper: 'A4',
        htmlContent: htmlA4,
      });
    }
  }

  function ensureData(tenant) {
    if (!tenant.data) tenant.data = {};
    const d = tenant.data;
    if (!d.umroh_config) {
      d.umroh_config = {
        ppiu_license: 'SK Kemenag PPIU No. U.218 / 2024',
        office_hours: '08:30 - 17:00 WIB (Senin - Sabtu)',
        default_agent_fee: 1500000,
        passport_min_months: 7,
        pelunasan_days_before: 30,
        wa_footer: `${tenant.name || 'Travel Umroh'} — Amanah, Nyaman & Sesuai Sunnah.`,
      };
    }
    if (!Array.isArray(d.umroh_packages)) d.umroh_packages = [];
    if (!Array.isArray(d.umroh_pilgrims)) d.umroh_pilgrims = [];
    if (!Array.isArray(d.umroh_payments)) d.umroh_payments = [];
    if (!Array.isArray(d.umroh_agents)) d.umroh_agents = [];
    if (!Array.isArray(d.umroh_agent_payouts)) d.umroh_agent_payouts = [];
    if (!Array.isArray(d.umroh_manasik)) d.umroh_manasik = [];
    return d;
  }

  function daysBetween(fromIso, toIso) {
    if (!fromIso || !toIso) return null;
    const a = new Date(String(fromIso).slice(0, 10) + 'T00:00:00');
    const b = new Date(String(toIso).slice(0, 10) + 'T00:00:00');
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    return Math.round((b - a) / 86400000);
  }

  function passportStatus(pilgrim, minMonths) {
    if (!pilgrim.passport_no || !pilgrim.passport_expiry) {
      return { level: 'missing', label: 'Belum Ada Paspor', cls: 'bg-slate-100 text-slate-600' };
    }
    const refDate = pilgrim.departure_date || Utils.todayISO();
    const diffDays = daysBetween(refDate, pilgrim.passport_expiry);
    const minDays = Number(minMonths || 7) * 30;
    if (diffDays === null) return { level: 'ok', label: 'Paspor Aktif', cls: 'bg-emerald-50 text-emerald-700' };
    if (diffDays < minDays) {
      const mLeft = Math.max(0, Math.floor(diffDays / 30));
      return { level: 'danger', label: `Exp < ${minMonths || 7} Bln (${mLeft} bln)`, cls: 'bg-rose-100 text-rose-700' };
    }
    return { level: 'ok', label: 'Paspor Aman', cls: 'bg-emerald-50 text-emerald-700' };
  }

  function recalcPackageCounts(d) {
    d.umroh_packages.forEach((pkg) => {
      pkg.booked_count = d.umroh_pilgrims.filter((p) => p.package_id === pkg.id).length;
    });
  }

  function recalcAgentStats(d) {
    d.umroh_agents.forEach((ag) => {
      const paxList = d.umroh_pilgrims.filter((p) => p.agent_id === ag.id);
      ag.total_pax = paxList.length;
      ag.total_commission = paxList.reduce((s, p) => s + Number(p.agent_fee || ag.fee_per_pax || 0), 0);
      ag.paid_commission = d.umroh_agent_payouts
        .filter((po) => po.agent_id === ag.id)
        .reduce((s, po) => s + Number(po.amount || 0), 0);
    });
  }

  function getNavItems(role) {
    if (role === 'jamaah') {
      return [{ id: 'portal', label: 'Portal Jamaah', icon: 'compass' }];
    }
    if (role === 'staff') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
        { id: 'paket', label: 'Paket & Kloter', icon: 'plane' },
        { id: 'jamaah', label: 'Jamaah & Dokumen', icon: 'users' },
        { id: 'pembayaran', label: 'Tabungan & Lunas', icon: 'wallet' },
        { id: 'agen', label: 'Agen & Komisi', icon: 'award' },
        { id: 'portal', label: 'Portal Jamaah', icon: 'compass' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
      { id: 'paket', label: 'Paket & Kloter', icon: 'plane' },
      { id: 'jamaah', label: 'Jamaah & Dokumen', icon: 'users' },
      { id: 'pembayaran', label: 'Tabungan & Lunas', icon: 'wallet' },
      { id: 'agen', label: 'Agen & Komisi', icon: 'award' },
      { id: 'portal', label: 'Portal Jamaah', icon: 'compass' },
      { id: 'aruskas', label: 'Buku Kas Umum', icon: 'book-open' },
      { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
    ];
  }

  function render(container, tenant, options) {
    const opts = options || {};
    const role = opts.role || 'owner';
    const rerender =
      typeof opts.onMutate === 'function'
        ? opts.onMutate
        : typeof opts.onRefresh === 'function'
        ? opts.onRefresh
        : typeof opts.rerender === 'function'
        ? opts.rerender
        : () => {};
    let activeTab = opts.activeTab || (role === 'jamaah' ? 'portal' : 'dashboard');
    if (role === 'jamaah') activeTab = 'portal';

    const d = ensureData(tenant);
    recalcPackageCounts(d);
    recalcAgentStats(d);

    if (activeTab === 'aruskas') {
      UI.renderCashflowView(container, tenant, { readOnly: role === 'staff', onMutate: rerender });
      return;
    }
    if (activeTab === 'pengaturan') {
      renderPengaturan(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'paket') {
      renderPaket(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'jamaah') {
      renderJamaah(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'pembayaran') {
      renderPembayaran(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'agen') {
      renderAgen(container, tenant, d, rerender);
      return;
    }
    if (activeTab === 'portal') {
      renderPortal(container, tenant, d, rerender);
      return;
    }
    renderDashboard(container, tenant, d, rerender, opts);
  }

  // ==========================================================================
  // 1. DASHBOARD TRAVEL UMROH & TOUR
  // ==========================================================================
  function renderDashboard(container, tenant, d, rerender, opts) {
    const today = Utils.todayISO();
    const cfg = d.umroh_config;
    const totalCollected = d.umroh_payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalReceivable = d.umroh_pilgrims.reduce((s, p) => s + Math.max(0, Number(p.package_price || 0) - Number(p.paid_amount || 0)), 0);
    const totalQuota = d.umroh_packages.filter((k) => k.status === 'Buka' || k.status === 'Penuh').reduce((s, k) => s + Number(k.quota || 0), 0);
    const totalBooked = d.umroh_pilgrims.length;

    const passportIssues = d.umroh_pilgrims.filter((p) => passportStatus(p, cfg.passport_min_months).level !== 'ok');
    const visaPending = d.umroh_pilgrims.filter((p) => p.doc_visa !== 'Terbit');
    const upcomingPkgs = [...d.umroh_packages]
      .filter((k) => k.status !== 'Selesai')
      .sort((a, b) => String(a.departure_date || '').localeCompare(String(b.departure_date || '')));
    const upcomingManasik = [...d.umroh_manasik]
      .filter((m) => String(m.event_date || '') >= today)
      .sort((a, b) => String(a.event_date || '').localeCompare(String(b.event_date || '')));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Dashboard Travel Umroh &amp; Tour</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${Utils.escapeHtml(tenant.name)} • ${Utils.escapeHtml(cfg.ppiu_license || 'PPIU Resmi')}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="btn-dash-reg-pilgrim" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors">
              <i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Jamaah Baru
            </button>
            <button type="button" data-quick-nav="pembayaran" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-colors">
              <i data-lucide="wallet" class="w-4 h-4"></i> Terima Cicilan / QRIS
            </button>
            <button type="button" id="btn-dash-add-pkg" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors">
              <i data-lucide="plane" class="w-4 h-4 text-emerald-600"></i> Buka Kloter Baru
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Total Dana Masuk Jamaah</div>
            <div class="text-lg sm:text-xl font-display font-extrabold text-emerald-700 mt-2 tabular-nums">${Utils.formatRp(totalCollected)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.umroh_payments.length} transaksi kwitansi tercatat</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Sisa Piutang Pelunasan</div>
            <div class="text-lg sm:text-xl font-display font-extrabold text-amber-600 mt-2 tabular-nums">${Utils.formatRp(totalReceivable)}</div>
            <div class="text-[11px] text-slate-500 mt-1">${d.umroh_pilgrims.filter((p) => p.paid_amount < p.package_price).length} jamaah belum lunas</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Jamaah Terdaftar</div>
            <div class="text-lg sm:text-xl font-display font-extrabold text-slate-900 mt-2 tabular-nums">${totalBooked} <span class="text-xs font-semibold text-slate-400">/ ${totalQuota} seat</span></div>
            <div class="text-[11px] text-cyan-700 font-semibold mt-1">${upcomingPkgs.length} kloter keberangkatan aktif</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div class="text-xs font-semibold text-slate-500">Dokumen &amp; Visa Pending</div>
            <div class="text-lg sm:text-xl font-display font-extrabold ${passportIssues.length > 0 ? 'text-rose-600' : 'text-slate-900'} mt-2 tabular-nums">${visaPending.length} Visa • ${passportIssues.length} Paspor</div>
            <div class="text-[11px] text-slate-500 mt-1">Minimal masa berlaku ${cfg.passport_min_months || 7} bulan</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5">
            <div class="flex items-center justify-between mb-4">
              <div>
                <h2 class="font-display font-bold text-slate-900 text-base">Kloter Keberangkatan Terdekat</h2>
                <p class="text-xs text-slate-500">Pantau sisa seat, maskapai &amp; cetak manifest kloter A4</p>
              </div>
              <button type="button" data-quick-nav="paket" class="text-xs font-bold text-emerald-700 hover:underline">Kelola Paket →</button>
            </div>
            <div class="space-y-3">
              ${upcomingPkgs
                .map((pkg) => {
                  const pct = pkg.quota > 0 ? Math.min(100, Math.round((pkg.booked_count / pkg.quota) * 100)) : 0;
                  const daysLeft = daysBetween(today, pkg.departure_date);
                  return `
                    <div class="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 transition-colors">
                      <div class="flex flex-wrap items-start justify-between gap-2">
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">${Utils.escapeHtml(pkg.code)}</span>
                            <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(pkg.name)}</span>
                          </div>
                          <div class="text-xs text-slate-500 mt-1">
                            Berangkat: <strong class="text-slate-800">${Utils.formatDate(pkg.departure_date)}</strong> ${daysLeft !== null && daysLeft >= 0 ? `(H-${daysLeft})` : ''} • ${Utils.escapeHtml(pkg.airline)} • ${pkg.duration_days} Hari
                          </div>
                          <div class="text-[11px] text-slate-500 mt-0.5">Makkah: ${Utils.escapeHtml(pkg.hotel_makkah)} • Madinah: ${Utils.escapeHtml(pkg.hotel_madinah)}</div>
                        </div>
                        <div class="text-right shrink-0">
                          <div class="font-mono text-xs font-bold text-emerald-700">Mulai ${Utils.formatRp(pkg.price_quad)}</div>
                          <button type="button" data-dash-manifest="${Utils.escapeHtml(pkg.id)}" class="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold">
                            <i data-lucide="printer" class="w-3 h-3"></i> Manifest A4
                          </button>
                        </div>
                      </div>
                      <div class="mt-2.5 flex items-center gap-3">
                        <div class="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div>
                        </div>
                        <span class="font-mono text-[11px] font-bold text-slate-700 shrink-0">${pkg.booked_count}/${pkg.quota} Seat (${pct}%)</span>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="space-y-4">
            <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
              <div class="flex items-center justify-between mb-3">
                <h3 class="font-display font-bold text-slate-900 text-sm">Peringatan Paspor &amp; Pelunasan</h3>
                <button type="button" data-quick-nav="jamaah" class="text-[11px] font-bold text-emerald-700 hover:underline">Cek Dokumen</button>
              </div>
              <div class="space-y-2.5">
                ${
                  d.umroh_pilgrims
                    .filter((p) => {
                      const ps = passportStatus(p, cfg.passport_min_months).level !== 'ok';
                      const dLeft = daysBetween(today, p.departure_date);
                      const unpaidNear = p.paid_amount < p.package_price && dLeft !== null && dLeft <= Number(cfg.pelunasan_days_before || 30);
                      return ps || unpaidNear;
                    })
                    .slice(0, 4)
                    .map((p) => {
                      const ps = passportStatus(p, cfg.passport_min_months);
                      const rem = Math.max(0, Number(p.package_price) - Number(p.paid_amount));
                      return `
                        <div class="p-2.5 rounded-xl bg-rose-50/60 border border-rose-200/80 flex items-center justify-between gap-2">
                          <div class="min-w-0">
                            <div class="font-bold text-xs text-slate-900 truncate">${Utils.escapeHtml(p.full_name)} (${Utils.escapeHtml(p.package_code)})</div>
                            <div class="text-[11px] text-rose-700 font-semibold">${ps.level !== 'ok' ? ps.label : `Sisa Pelunasan ${Utils.formatRp(rem)}`}</div>
                          </div>
                          <button type="button" data-dash-wa-plg="${Utils.escapeHtml(p.id)}" class="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shrink-0" title="Hubungi via WA">
                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                          </button>
                        </div>
                      `;
                    })
                    .join('') || '<p class="text-xs text-slate-400">Semua paspor dan pelunasan kloter dekat sudah aman.</p>'
                }
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
              <div class="flex items-center justify-between mb-3">
                <h3 class="font-display font-bold text-slate-900 text-sm">Jadwal Manasik &amp; Briefing</h3>
                <button type="button" id="btn-dash-add-manasik" class="text-[11px] font-bold text-emerald-700 hover:underline">+ Jadwal</button>
              </div>
              <div class="space-y-2.5">
                ${
                  upcomingManasik.length === 0
                    ? '<p class="text-xs text-slate-400">Belum ada jadwal manasik mendatang.</p>'
                    : upcomingManasik
                        .slice(0, 3)
                        .map(
                          (m) => `
                          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                            <div class="flex items-center justify-between gap-2">
                              <span class="font-mono text-[10px] font-bold text-emerald-700">${Utils.escapeHtml(m.package_code)}</span>
                              <span class="text-[11px] font-semibold text-slate-500">${Utils.formatDate(m.event_date)}</span>
                            </div>
                            <div class="font-bold text-xs text-slate-900 mt-1">${Utils.escapeHtml(m.title)}</div>
                            <div class="text-[11px] text-slate-500 mt-0.5">${Utils.escapeHtml(m.event_time)} • ${Utils.escapeHtml(m.location)}</div>
                          </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-quick-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof opts.onNavigate === 'function') opts.onNavigate(btn.dataset.quickNav);
        else render(container, tenant, { ...opts, activeTab: btn.dataset.quickNav });
      });
    });

    const regBtn = container.querySelector('#btn-dash-reg-pilgrim');
    if (regBtn) regBtn.addEventListener('click', () => openAddPilgrimModal(tenant, d, rerender));

    const pkgBtn = container.querySelector('#btn-dash-add-pkg');
    if (pkgBtn) pkgBtn.addEventListener('click', () => openAddPackageModal(tenant, d, rerender));

    const mnkBtn = container.querySelector('#btn-dash-add-manasik');
    if (mnkBtn) mnkBtn.addEventListener('click', () => openAddManasikModal(tenant, d, rerender));

    container.querySelectorAll('[data-dash-manifest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkg = d.umroh_packages.find((x) => x.id === btn.dataset.dashManifest);
        const list = d.umroh_pilgrims.filter((p) => p.package_id === (pkg && pkg.id));
        openManifestPrint(tenant, pkg, list);
      });
    });

    container.querySelectorAll('[data-dash-wa-plg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.dashWaPlg);
        if (p) sendPilgrimReminderWA(tenant, d, p);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 2. PAKET & KLOTER KEBERANGKATAN
  // ==========================================================================
  function renderPaket(container, tenant, d, rerender) {
    const filtered = d.umroh_packages.filter((p) => uiState.pkgFilter === 'Semua' || p.category === uiState.pkgFilter);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Paket &amp; Kloter Keberangkatan</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola kuota seat, harga kamar Quad/Triple/Double, hotel, maskapai &amp; jadwal manasik</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="btn-add-manasik" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold">
              <i data-lucide="calendar-plus" class="w-4 h-4 text-emerald-600"></i> + Jadwal Manasik
            </button>
            <button type="button" id="btn-add-pkg" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
              <i data-lucide="plus" class="w-4 h-4"></i> Buka Kloter Baru
            </button>
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          ${['Semua', ...PACKAGE_CATEGORIES]
            .map(
              (c) => `
              <button type="button" data-pkg-cat="${Utils.escapeHtml(c)}" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                uiState.pkgFilter === c ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }">${Utils.escapeHtml(c)}</button>`
            )
            .join('')}
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${
            filtered.length === 0
              ? '<div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">Belum ada paket pada kategori ini.</div>'
              : filtered
                  .map((pkg) => {
                    const pct = pkg.quota > 0 ? Math.min(100, Math.round((pkg.booked_count / pkg.quota) * 100)) : 0;
                    const seatLeft = Math.max(0, Number(pkg.quota || 0) - Number(pkg.booked_count || 0));
                    return `
                      <div class="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-4">
                        <div>
                          <div class="flex items-start justify-between gap-2">
                            <div>
                              <div class="flex flex-wrap items-center gap-2">
                                <span class="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">${Utils.escapeHtml(pkg.code)}</span>
                                <span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${Utils.escapeHtml(pkg.category)}</span>
                                <span class="text-[11px] font-bold px-2 py-0.5 rounded ${pkg.status === 'Buka' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${Utils.escapeHtml(pkg.status)}</span>
                              </div>
                              <h3 class="font-display font-bold text-base text-slate-900 mt-2">${Utils.escapeHtml(pkg.name)}</h3>
                            </div>
                          </div>

                          <div class="grid grid-cols-2 gap-2 mt-3 text-xs text-slate-600 bg-slate-50 rounded-xl p-3">
                            <div><span class="text-slate-400 block text-[10px]">Keberangkatan</span><strong>${Utils.formatDate(pkg.departure_date)} (${pkg.duration_days} Hr)</strong></div>
                            <div><span class="text-slate-400 block text-[10px]">Maskapai &amp; Bandara</span><strong>${Utils.escapeHtml(pkg.airline)}</strong> (${Utils.escapeHtml(pkg.departure_airport || 'CGK')})</div>
                            <div><span class="text-slate-400 block text-[10px]">Hotel Makkah</span><strong>${Utils.escapeHtml(pkg.hotel_makkah)}</strong></div>
                            <div><span class="text-slate-400 block text-[10px]">Hotel Madinah</span><strong>${Utils.escapeHtml(pkg.hotel_madinah)}</strong></div>
                          </div>

                          <div class="grid grid-cols-3 gap-2 mt-3 text-center">
                            <div class="p-2 rounded-xl border border-slate-200">
                              <div class="text-[10px] font-semibold text-slate-500">Quad (Ber-4)</div>
                              <div class="font-mono text-xs font-extrabold text-emerald-700 mt-0.5">${Utils.formatRp(pkg.price_quad)}</div>
                            </div>
                            <div class="p-2 rounded-xl border border-slate-200">
                              <div class="text-[10px] font-semibold text-slate-500">Triple (Ber-3)</div>
                              <div class="font-mono text-xs font-extrabold text-slate-900 mt-0.5">${Utils.formatRp(pkg.price_triple)}</div>
                            </div>
                            <div class="p-2 rounded-xl border border-slate-200">
                              <div class="text-[10px] font-semibold text-slate-500">Double (Ber-2)</div>
                              <div class="font-mono text-xs font-extrabold text-slate-900 mt-0.5">${Utils.formatRp(pkg.price_double)}</div>
                            </div>
                          </div>

                          <div class="mt-3">
                            <div class="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                              <span>Terisi ${pkg.booked_count} / ${pkg.quota} Jamaah</span>
                              <span class="text-emerald-700">Sisa ${seatLeft} Seat</span>
                            </div>
                            <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div>
                            </div>
                          </div>
                        </div>

                        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                          <span class="text-[11px] text-slate-500">Pembimbing: <strong class="text-slate-800">${Utils.escapeHtml(pkg.muthawwif_name || '-')}</strong></span>
                          <div class="flex items-center gap-1.5">
                            <button type="button" data-wa-brochure="${Utils.escapeHtml(pkg.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold">Share WA</button>
                            <button type="button" data-print-manifest="${Utils.escapeHtml(pkg.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold">Manifest A4</button>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pkg-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.pkgFilter = btn.dataset.pkgCat;
        renderPaket(container, tenant, d, rerender);
      });
    });

    const addPkgBtn = container.querySelector('#btn-add-pkg');
    if (addPkgBtn) addPkgBtn.addEventListener('click', () => openAddPackageModal(tenant, d, rerender));

    const addMnkBtn = container.querySelector('#btn-add-manasik');
    if (addMnkBtn) addMnkBtn.addEventListener('click', () => openAddManasikModal(tenant, d, rerender));

    container.querySelectorAll('[data-print-manifest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkg = d.umroh_packages.find((x) => x.id === btn.dataset.printManifest);
        const list = d.umroh_pilgrims.filter((p) => p.package_id === (pkg && pkg.id));
        openManifestPrint(tenant, pkg, list);
      });
    });

    container.querySelectorAll('[data-wa-brochure]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkg = d.umroh_packages.find((x) => x.id === btn.dataset.waBrochure);
        if (!pkg) return;
        const msg = [
          `Assalamu'alaikum, *${pkg.name}* (${pkg.code})`,
          `• Keberangkatan: ${Utils.formatDate(pkg.departure_date)} (${pkg.duration_days} Hari)`,
          `• Maskapai: ${pkg.airline} (${pkg.departure_airport || 'CGK'})`,
          `• Hotel Makkah: ${pkg.hotel_makkah}`,
          `• Hotel Madinah: ${pkg.hotel_madinah}`,
          `• Harga Quad: *${Utils.formatRp(pkg.price_quad)}* | Triple: ${Utils.formatRp(pkg.price_triple)} | Double: ${Utils.formatRp(pkg.price_double)}`,
          `• Sisa kuota: ${Math.max(0, pkg.quota - pkg.booked_count)} seat`,
          '',
          d.umroh_config.wa_footer || tenant.name,
        ].join('\n');
        Utils.openWhatsApp('', msg, 'Broadcast Brosur Paket');
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 3. DATA JAMAAH, MANIFEST & CHECKLIST DOKUMEN
  // ==========================================================================
  function renderJamaah(container, tenant, d, rerender) {
    const cfg = d.umroh_config;
    const q = uiState.pilgrimSearch.trim().toLowerCase();
    const filtered = d.umroh_pilgrims.filter((p) => {
      const matchPkg = uiState.pilgrimPkgFilter === 'Semua' || p.package_id === uiState.pilgrimPkgFilter;
      const matchVisa = uiState.pilgrimVisaFilter === 'Semua' || p.doc_visa === uiState.pilgrimVisaFilter;
      const matchQ =
        !q ||
        String(p.full_name || '').toLowerCase().includes(q) ||
        String(p.reg_no || '').toLowerCase().includes(q) ||
        String(p.passport_no || '').toLowerCase().includes(q) ||
        String(p.phone_wa || '').toLowerCase().includes(q);
      return matchPkg && matchVisa && matchQ;
    });

    const subTab = uiState.jamaahSubTab || 'daftar';
    const selectedPkg = uiState.pilgrimPkgFilter !== 'Semua' ? d.umroh_packages.find((k) => k.id === uiState.pilgrimPkgFilter) : null;

    const roomGroupsMap = {};
    filtered.forEach((p) => {
      const k = p.room_group ? `${p.room_group} (${p.room_type || 'Quad'})` : 'Belum Masuk Kamar';
      if (!roomGroupsMap[k]) roomGroupsMap[k] = [];
      roomGroupsMap[k].push(p);
    });
    const assignedCount = filtered.filter((p) => Boolean(p.room_group && String(p.room_group).trim())).length;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Jamaah, Rooming List &amp; Label Koper QR</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola berkas jamaah, bagi kamar hotel Makkah/Madinah (Quad/Triple/Double), dan cetak Label Koper &amp; ID Card QR.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            ${
              subTab === 'rooming'
                ? `
              <button type="button" id="btn-auto-rooming" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
                <i data-lucide="wand-sparkles" class="w-4 h-4 text-emerald-400"></i> Auto-Bagi Kamar
              </button>
              <button type="button" id="btn-print-rooming" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
                <i data-lucide="printer" class="w-4 h-4"></i> Cetak Rooming List A4
              </button>`
                : subTab === 'koper_qr'
                ? `
              <button type="button" id="btn-print-qr-sheet" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
                <i data-lucide="qr-code" class="w-4 h-4"></i> Cetak ${uiState.qrTagMode === 'idcard' ? 'ID Card QR' : 'Label Koper QR'} (A4)
              </button>`
                : `
              <button type="button" id="btn-print-all-manifest" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold">
                <i data-lucide="printer" class="w-4 h-4"></i> Cetak Manifest A4
              </button>
              <button type="button" id="btn-add-pilgrim" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
                <i data-lucide="user-plus" class="w-4 h-4"></i> Daftar Jamaah Baru
              </button>`
            }
          </div>
        </div>

        <!-- Sub-Tab Switcher -->
        <div class="w-full overflow-x-auto no-scrollbar">
          <div class="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs min-w-max">
            ${[
              { id: 'daftar', label: 'Manifest & Berkas', icon: 'users' },
              { id: 'rooming', label: 'Rooming List Hotel', icon: 'bed-double' },
              { id: 'koper_qr', label: 'Label Koper & ID QR', icon: 'qr-code' },
            ]
              .map(
                (tb) => `
              <button type="button" data-jamaah-sub="${tb.id}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  subTab === tb.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }">
                <i data-lucide="${tb.icon}" class="w-3.5 h-3.5"></i>
                <span>${tb.label}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row gap-2.5">
          <input id="umroh-plg-search" type="text" value="${Utils.escapeHtml(uiState.pilgrimSearch)}" placeholder="Cari nama jamaah, No. Reg, No. Paspor, atau WA..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500" />
          <select id="umroh-plg-pkg" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
            <option value="Semua">Semua Kloter</option>
            ${d.umroh_packages
              .map((k) => `<option value="${Utils.escapeHtml(k.id)}"${uiState.pilgrimPkgFilter === k.id ? ' selected' : ''}>${Utils.escapeHtml(k.code)} — ${Utils.escapeHtml(k.name)}</option>`)
              .join('')}
          </select>
          ${
            subTab === 'koper_qr'
              ? `
            <select id="umroh-qr-mode" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
              <option value="koper"${uiState.qrTagMode === 'koper' ? ' selected' : ''}>Format: Label Koper / Bagasi</option>
              <option value="idcard"${uiState.qrTagMode === 'idcard' ? ' selected' : ''}>Format: ID Card Kalung Jamaah</option>
            </select>`
              : `
            <select id="umroh-plg-visa" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
              <option value="Semua">Semua Status Visa</option>
              ${VISA_STATUSES.map((v) => `<option value="${v}"${uiState.pilgrimVisaFilter === v ? ' selected' : ''}>Visa: ${v}</option>`).join('')}
            </select>`
          }
        </div>

        ${
          subTab === 'rooming'
            ? `
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="bg-white rounded-xl border border-slate-200 p-3.5">
              <div class="text-[11px] text-slate-500">Total Jamaah</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">${filtered.length}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-3.5">
              <div class="text-[11px] text-slate-500">Sudah Dapat Kamar</div>
              <div class="font-mono text-lg font-extrabold text-emerald-700 mt-0.5 tabular-nums">${assignedCount} / ${filtered.length}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-3.5">
              <div class="text-[11px] text-slate-500">Grup Kamar Terbentuk</div>
              <div class="font-mono text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">${Object.keys(roomGroupsMap).filter((k) => k !== 'Belum Masuk Kamar').length}</div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-3.5">
              <div class="text-[11px] text-slate-500">Hotel Kloter</div>
              <div class="text-xs font-bold text-slate-800 mt-1 truncate">${Utils.escapeHtml(selectedPkg ? selectedPkg.hotel_makkah || '-' : 'Pilih kloter di atas')}</div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th class="px-4 py-3">Jamaah &amp; Gender</th>
                    <th class="px-3 py-3">Tipe Kamar</th>
                    <th class="px-3 py-3">Kode Grup Kamar</th>
                    <th class="px-3 py-3">No. Kmr Makkah</th>
                    <th class="px-3 py-3">No. Kmr Madinah</th>
                    <th class="px-3 py-3">Rombongan / Bus</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">Belum ada jamaah yang cocok.</td></tr>'
                      : filtered
                          .map(
                            (p) => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="px-4 py-2.5">
                            <div class="font-bold text-slate-900">${Utils.escapeHtml(p.full_name)}</div>
                            <div class="text-[11px] text-slate-500 font-mono">${Utils.escapeHtml(p.reg_no)} · ${Utils.escapeHtml(p.gender || '-')} · ${Utils.escapeHtml(p.package_code || '-')}</div>
                          </td>
                          <td class="px-3 py-2.5">
                            <select data-rm-field="room_type" data-rm-id="${Utils.escapeHtml(p.id)}" class="px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold">
                              ${ROOM_TYPES.map((rt) => `<option value="${rt}"${(p.room_type || 'Quad') === rt ? ' selected' : ''}>${rt}</option>`).join('')}
                            </select>
                          </td>
                          <td class="px-3 py-2.5">
                            <input type="text" data-rm-field="room_group" data-rm-id="${Utils.escapeHtml(p.id)}" value="${Utils.escapeHtml(p.room_group || '')}" placeholder="Q-01" class="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono font-bold" />
                          </td>
                          <td class="px-3 py-2.5">
                            <input type="text" data-rm-field="room_makkah" data-rm-id="${Utils.escapeHtml(p.id)}" value="${Utils.escapeHtml(p.room_makkah || '')}" placeholder="402" class="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
                          </td>
                          <td class="px-3 py-2.5">
                            <input type="text" data-rm-field="room_madinah" data-rm-id="${Utils.escapeHtml(p.id)}" value="${Utils.escapeHtml(p.room_madinah || '')}" placeholder="315" class="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
                          </td>
                          <td class="px-3 py-2.5">
                            <input type="text" data-rm-field="bus_no" data-rm-id="${Utils.escapeHtml(p.id)}" value="${Utils.escapeHtml(p.bus_no || 'Bus 1')}" placeholder="Bus 1" class="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs" />
                          </td>
                        </tr>`
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>

          ${
            Object.keys(roomGroupsMap).length > 0
              ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              ${Object.keys(roomGroupsMap)
                .sort()
                .map((rk) => {
                  const mems = roomGroupsMap[rk];
                  const first = mems[0] || {};
                  const cap = first.room_type === 'Double' ? 2 : first.room_type === 'Triple' ? 3 : 4;
                  return `
                    <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div class="font-bold text-xs text-slate-900">${Utils.escapeHtml(rk)}</div>
                        <span class="font-mono text-[11px] font-bold px-2 py-0.5 rounded ${mems.length > cap ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}">${mems.length}/${cap} bed</span>
                      </div>
                      <ul class="space-y-1 text-xs text-slate-700">
                        ${mems
                          .map((m) => `<li class="flex items-center justify-between gap-2"><span class="truncate font-medium">${Utils.escapeHtml(m.full_name)}</span><span class="font-mono text-[10px] text-slate-400 shrink-0">${Utils.escapeHtml(m.gender || '-')}</span></li>`)
                          .join('')}
                      </ul>
                    </div>`;
                })
                .join('')}
            </div>`
              : ''
          }
        `
            : subTab === 'koper_qr'
            ? `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${
              filtered.length === 0
                ? '<div class="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Tidak ada data jamaah pada filter ini.</div>'
                : filtered
                    .map((p) => {
                      const pkg = d.umroh_packages.find((k) => k.id === p.package_id) || null;
                      const qrImg = generateQrDataUrl(buildPilgrimQrPayload(tenant, pkg, p), 112);
                      return `
                        <div class="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-4 flex flex-col justify-between gap-3">
                          <div class="flex items-start justify-between gap-2 border-b-2 border-emerald-600 pb-2">
                            <div class="min-w-0">
                              <div class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">${uiState.qrTagMode === 'idcard' ? 'ID Card Jamaah Umroh' : 'Label Koper / Bagasi Jamaah'}</div>
                              <div class="font-display font-bold text-sm text-slate-900 truncate">${Utils.escapeHtml(tenant.name)}</div>
                            </div>
                            <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold shrink-0">${Utils.escapeHtml(p.package_code || (pkg && pkg.code) || 'KLOTER')}</span>
                          </div>
                          <div class="flex items-center gap-3.5">
                            <div class="w-24 h-24 shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center">
                              ${qrImg ? `<img src="${qrImg}" alt="QR ${Utils.escapeHtml(p.reg_no)}" class="w-full h-full object-contain" />` : `<span class="font-mono text-[10px] text-slate-400">${Utils.escapeHtml(p.reg_no)}</span>`}
                            </div>
                            <div class="min-w-0 space-y-1 text-xs">
                              <div class="font-display font-extrabold text-sm text-slate-900 truncate">${Utils.escapeHtml(p.full_name)}</div>
                              <div class="font-mono text-[11px] text-emerald-700 font-bold">No. Reg: ${Utils.escapeHtml(p.reg_no)}</div>
                              <div class="text-[11px] text-slate-600">Kamar: <strong>${Utils.escapeHtml(p.room_group || '-')}</strong> (${Utils.escapeHtml(p.room_type || 'Quad')}) · ${Utils.escapeHtml(p.bus_no || 'Bus 1')}</div>
                              ${p.room_makkah || p.room_madinah ? `<div class="text-[11px] text-slate-500 font-mono">Makkah: ${Utils.escapeHtml(p.room_makkah || '-')} · Madinah: ${Utils.escapeHtml(p.room_madinah || '-')}</div>` : ''}
                            </div>
                          </div>
                          <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                            <span>Darurat TL: <strong class="text-slate-800 font-mono">${Utils.escapeHtml((tenant.settings && tenant.settings.admin_wa) || '-')}</strong></span>
                            <button type="button" data-print-single-qr="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold">Cetak 1 Kartu</button>
                          </div>
                        </div>`;
                    })
                    .join('')
            }
          </div>
        `
            : `
          <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <tr>
                    <th class="px-4 py-3">Jamaah &amp; Kloter</th>
                    <th class="px-4 py-3">Paspor &amp; Masa Berlaku</th>
                    <th class="px-4 py-3">Checklist Berkas (Klik Toggle)</th>
                    <th class="px-4 py-3">Visa &amp; Koper</th>
                    <th class="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    filtered.length === 0
                      ? '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">Tidak ada data jamaah yang cocok.</td></tr>'
                      : filtered
                          .map((p) => {
                            const ps = passportStatus(p, cfg.passport_min_months);
                            const visaCls =
                              p.doc_visa === 'Terbit'
                                ? 'bg-emerald-100 text-emerald-800'
                                : p.doc_visa === 'Proses'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600';
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-4 py-3">
                                  <div class="flex items-center gap-1.5">
                                    <span class="font-mono text-[10px] font-bold text-emerald-700">${Utils.escapeHtml(p.reg_no)}</span>
                                    <span class="font-bold text-slate-900">${Utils.escapeHtml(p.full_name)}</span>
                                  </div>
                                  <div class="text-[11px] text-slate-500 mt-0.5">${Utils.escapeHtml(p.package_code)} • ${Utils.escapeHtml(p.room_type)} (${Utils.escapeHtml(p.room_group || '-')}) • Agen: ${Utils.escapeHtml(p.agent_name || 'Kantor Pusat')}</div>
                                </td>
                                <td class="px-4 py-3">
                                  <div class="font-mono font-bold text-slate-800">${Utils.escapeHtml(p.passport_no || 'Belum diinput')}</div>
                                  <div class="text-[11px] text-slate-500">Exp: ${p.passport_expiry ? Utils.formatDate(p.passport_expiry) : '-'}</div>
                                  <span class="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full font-bold ${ps.cls}">${Utils.escapeHtml(ps.label)}</span>
                                </td>
                                <td class="px-4 py-3">
                                  <div class="flex flex-wrap gap-1">
                                    ${[
                                      { field: 'doc_ktp', label: 'KTP', val: p.doc_ktp },
                                      { field: 'doc_kk', label: 'KK', val: p.doc_kk },
                                      { field: 'doc_passport', label: 'Paspor', val: p.doc_passport },
                                      { field: 'doc_vaccine', label: 'Vaksin', val: p.doc_vaccine },
                                    ]
                                      .map(
                                        (b) => `
                                        <button type="button" data-toggle-doc="${Utils.escapeHtml(p.id)}" data-doc-field="${b.field}" class="px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                          b.val
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                            : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                                        }">${b.val ? '✓ ' : ''}${b.label}</button>`
                                      )
                                      .join('')}
                                  </div>
                                </td>
                                <td class="px-4 py-3">
                                  <div class="flex flex-wrap items-center gap-1.5">
                                    <button type="button" data-cycle-visa="${Utils.escapeHtml(p.id)}" class="px-2 py-1 rounded-lg text-[10px] font-bold ${visaCls}" title="Klik ubah status visa">Visa: ${Utils.escapeHtml(p.doc_visa || 'Belum')}</button>
                                    <button type="button" data-toggle-kit="${Utils.escapeHtml(p.id)}" class="px-2 py-1 rounded-lg text-[10px] font-bold ${
                                      p.kit_status === 'Sudah Ambil' ? 'bg-cyan-50 text-cyan-700' : 'bg-slate-100 text-slate-500'
                                    }" title="Klik ubah status koper/perlengkapan">${p.kit_status === 'Sudah Ambil' ? '✓ Koper' : 'Koper Belum'}</button>
                                  </div>
                                </td>
                                <td class="px-4 py-3 text-right whitespace-nowrap">
                                  <button type="button" data-wa-plg="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold">WA</button>
                                  <button type="button" data-pay-from-plg="${Utils.escapeHtml(p.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold ml-1">Bayar</button>
                                </td>
                              </tr>
                            `;
                          })
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        `
        }
      </div>
    `;

    container.querySelectorAll('[data-jamaah-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.jamaahSubTab = btn.getAttribute('data-jamaah-sub') || 'daftar';
        renderJamaah(container, tenant, d, rerender);
      });
    });

    const searchEl = container.querySelector('#umroh-plg-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        uiState.pilgrimSearch = searchEl.value;
        renderJamaah(container, tenant, d, rerender);
      });
    }
    const pkgEl = container.querySelector('#umroh-plg-pkg');
    if (pkgEl) {
      pkgEl.addEventListener('change', () => {
        uiState.pilgrimPkgFilter = pkgEl.value;
        renderJamaah(container, tenant, d, rerender);
      });
    }
    const visaEl = container.querySelector('#umroh-plg-visa');
    if (visaEl) {
      visaEl.addEventListener('change', () => {
        uiState.pilgrimVisaFilter = visaEl.value;
        renderJamaah(container, tenant, d, rerender);
      });
    }
    const qrModeEl = container.querySelector('#umroh-qr-mode');
    if (qrModeEl) {
      qrModeEl.addEventListener('change', () => {
        uiState.qrTagMode = qrModeEl.value;
        renderJamaah(container, tenant, d, rerender);
      });
    }

    const addBtn = container.querySelector('#btn-add-pilgrim');
    if (addBtn) addBtn.addEventListener('click', () => openAddPilgrimModal(tenant, d, rerender));

    const printBtn = container.querySelector('#btn-print-all-manifest');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        openManifestPrint(tenant, selectedPkg, filtered);
      });
    }

    const autoRoomBtn = container.querySelector('#btn-auto-rooming');
    if (autoRoomBtn) {
      autoRoomBtn.addEventListener('click', () => {
        if (!filtered.length) {
          UI.toast('Tidak ada jamaah pada filter ini untuk dibagi kamar.', 'warning');
          return;
        }
        const buckets = {};
        filtered.forEach((p) => {
          const rt = p.room_type || 'Quad';
          const gd = (p.gender || 'L').toUpperCase().startsWith('P') ? 'P' : 'L';
          const key = `${rt}_${gd}`;
          if (!buckets[key]) buckets[key] = [];
          buckets[key].push(p);
        });
        const counters = { Quad: 0, Triple: 0, Double: 0 };
        Object.keys(buckets).forEach((k) => {
          const [rt, gd] = k.split('_');
          const cap = rt === 'Double' ? 2 : rt === 'Triple' ? 3 : 4;
          const pref = rt === 'Double' ? 'D' : rt === 'Triple' ? 'T' : 'Q';
          const list = buckets[k];
          for (let i = 0; i < list.length; i += cap) {
            counters[rt] = (counters[rt] || 0) + 1;
            const code = `${pref}-${String(counters[rt]).padStart(2, '0')}-${gd}`;
            list.slice(i, i + cap).forEach((p) => {
              p.room_group = code;
              if (!p.bus_no) p.bus_no = 'Bus 1';
            });
          }
        });
        saveData(tenant.id, d);
        UI.toast(`Rooming otomatis selesai untuk ${filtered.length} jamaah (dipisah sesuai tipe kamar & gender).`, 'success');
        renderJamaah(container, tenant, d, rerender);
      });
    }

    const printRoomBtn = container.querySelector('#btn-print-rooming');
    if (printRoomBtn) {
      printRoomBtn.addEventListener('click', () => {
        openRoomingListPrint(tenant, selectedPkg, filtered);
      });
    }

    container.querySelectorAll('[data-rm-field]').forEach((el) => {
      el.addEventListener('change', () => {
        const pid = el.getAttribute('data-rm-id');
        const field = el.getAttribute('data-rm-field');
        const p = d.umroh_pilgrims.find((x) => x.id === pid);
        if (!p || !field) return;
        p[field] = el.value.trim();
        saveData(tenant.id, d);
        if (field === 'room_type' || field === 'room_group') {
          renderJamaah(container, tenant, d, rerender);
        }
      });
    });

    const printQrSheetBtn = container.querySelector('#btn-print-qr-sheet');
    if (printQrSheetBtn) {
      printQrSheetBtn.addEventListener('click', () => {
        openQrLuggageSheetPrint(tenant, d.umroh_packages, filtered, uiState.qrTagMode);
      });
    }

    container.querySelectorAll('[data-print-single-qr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.getAttribute('data-print-single-qr'));
        if (p) openQrLuggageSheetPrint(tenant, d.umroh_packages, [p], uiState.qrTagMode);
      });
    });

    container.querySelectorAll('[data-toggle-doc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.toggleDoc);
        if (!p) return;
        const field = btn.dataset.docField;
        p[field] = !p[field];
        saveData(tenant.id, d);
        rerender();
      });
    });

    container.querySelectorAll('[data-cycle-visa]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.cycleVisa);
        if (!p) return;
        const idx = VISA_STATUSES.indexOf(p.doc_visa || 'Belum');
        p.doc_visa = VISA_STATUSES[(idx + 1) % VISA_STATUSES.length];
        saveData(tenant.id, d);
        UI.toast(`Status visa ${p.full_name} diubah ke: ${p.doc_visa}`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-toggle-kit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.toggleKit);
        if (!p) return;
        p.kit_status = p.kit_status === 'Sudah Ambil' ? 'Belum Ambil' : 'Sudah Ambil';
        saveData(tenant.id, d);
        UI.toast(`Perlengkapan/koper ${p.full_name}: ${p.kit_status}`, 'success');
        rerender();
      });
    });

    container.querySelectorAll('[data-wa-plg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.waPlg);
        if (p) sendPilgrimReminderWA(tenant, d, p);
      });
    });

    container.querySelectorAll('[data-pay-from-plg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.payFromPlg);
        if (p) openReceivePaymentModal(tenant, d, p, rerender);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 4. TABUNGAN UMROH, DP & PELUNASAN
  // ==========================================================================
  function renderPembayaran(container, tenant, d, rerender) {
    const q = uiState.paySearch.trim().toLowerCase();
    const list = d.umroh_pilgrims.filter((p) => {
      const lunas = Number(p.paid_amount || 0) >= Number(p.package_price || 0);
      const matchSt = uiState.payFilter === 'Semua' || (uiState.payFilter === 'Lunas' ? lunas : !lunas);
      const matchQ =
        !q ||
        String(p.full_name || '').toLowerCase().includes(q) ||
        String(p.reg_no || '').toLowerCase().includes(q) ||
        String(p.package_code || '').toLowerCase().includes(q);
      return matchSt && matchQ;
    });

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Tabungan Umroh, DP &amp; Pelunasan</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Terima DP/cicilan via QRIS 0% atau Transfer, cetak kwitansi resmi &amp; catat otomatis ke Buku Kas Umum</p>
          </div>
          <div class="flex flex-wrap gap-2">
            ${['Semua', 'Belum Lunas', 'Lunas']
              .map(
                (st) => `
                <button type="button" data-pay-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-bold ${
                  uiState.payFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                }">${st}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-3.5">
          <input id="umroh-pay-search" type="text" value="${Utils.escapeHtml(uiState.paySearch)}" placeholder="Cari nama jamaah, No. Reg, atau kode kloter..." class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500" />
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${list
            .map((p) => {
              const total = Number(p.package_price || 0);
              const paid = Number(p.paid_amount || 0);
              const rem = Math.max(0, total - paid);
              const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
              const lunas = rem === 0;
              return `
                <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="font-mono text-xs font-bold text-emerald-700">${Utils.escapeHtml(p.reg_no)}</span>
                        <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(p.full_name)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5">${Utils.escapeHtml(p.package_name)} • Kamar ${Utils.escapeHtml(p.room_type)}</div>
                    </div>
                    <span class="text-[11px] px-2.5 py-0.5 rounded-full font-bold ${lunas ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${lunas ? 'LUNAS' : 'CICILAN'}</span>
                  </div>
                  <div class="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-center">
                    <div>
                      <div class="text-[10px] text-slate-500">Harga Paket</div>
                      <div class="font-mono text-xs font-bold text-slate-900">${Utils.formatRp(total)}</div>
                    </div>
                    <div>
                      <div class="text-[10px] text-slate-500">Sudah Masuk</div>
                      <div class="font-mono text-xs font-bold text-emerald-700">${Utils.formatRp(paid)}</div>
                    </div>
                    <div>
                      <div class="text-[10px] text-slate-500">Sisa Tagihan</div>
                      <div class="font-mono text-xs font-bold ${rem > 0 ? 'text-rose-600' : 'text-slate-400'}">${Utils.formatRp(rem)}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <div class="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div class="h-full ${lunas ? 'bg-emerald-500' : 'bg-amber-500'} rounded-full" style="width:${pct}%"></div>
                    </div>
                    <span class="font-mono text-[11px] font-bold text-slate-700">${pct}%</span>
                  </div>
                  <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                    ${
                      !lunas
                        ? `<button type="button" data-wa-bill="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold">Tagih WA</button>
                           <button type="button" data-add-payment="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">+ Terima Bayar / QRIS</button>`
                        : `<button type="button" data-wa-lunas="${Utils.escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">Kirim Info Lunas WA</button>`
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-100">
            <h2 class="font-display font-bold text-sm text-slate-900">Riwayat Kwitansi Pembayaran Terbaru</h2>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th class="px-4 py-2.5">No. Kwitansi</th>
                  <th class="px-4 py-2.5">Jamaah</th>
                  <th class="px-4 py-2.5">Jenis</th>
                  <th class="px-4 py-2.5 text-right">Nominal</th>
                  <th class="px-4 py-2.5 text-right">Cetak</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${[...d.umroh_payments]
                  .reverse()
                  .slice(0, 12)
                  .map(
                    (pay) => `
                    <tr>
                      <td class="px-4 py-2.5 font-mono">
                        <div class="font-bold text-slate-900">${Utils.escapeHtml(pay.receipt_no)}</div>
                        <div class="text-[11px] text-slate-400">${Utils.formatDate(pay.pay_date)}</div>
                      </td>
                      <td class="px-4 py-2.5">
                        <div class="font-semibold text-slate-900">${Utils.escapeHtml(pay.pilgrim_name)}</div>
                        <div class="text-[11px] text-slate-500">${Utils.escapeHtml(pay.reg_no)} • ${Utils.escapeHtml(pay.package_name)}</div>
                      </td>
                      <td class="px-4 py-2.5">
                        <span class="font-semibold text-slate-700">${Utils.escapeHtml(pay.payment_type)}</span>
                        <div class="text-[10px] text-emerald-700">${Utils.escapeHtml(pay.method)}</div>
                      </td>
                      <td class="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">${Utils.formatRp(pay.amount)}</td>
                      <td class="px-4 py-2.5 text-right">
                        <button type="button" data-print-pay="${Utils.escapeHtml(pay.id)}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">Kwitansi</button>
                      </td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pay-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.payFilter = btn.dataset.payFilter;
        renderPembayaran(container, tenant, d, rerender);
      });
    });

    const searchEl = container.querySelector('#umroh-pay-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        uiState.paySearch = searchEl.value;
        renderPembayaran(container, tenant, d, rerender);
      });
    }

    container.querySelectorAll('[data-add-payment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.addPayment);
        if (p) openReceivePaymentModal(tenant, d, p, rerender);
      });
    });

    container.querySelectorAll('[data-wa-bill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.waBill);
        if (!p) return;
        const rem = Math.max(0, Number(p.package_price) - Number(p.paid_amount));
        const msg = [
          `Assalamu'alaikum Bapak/Ibu *${p.full_name}* (${p.reg_no}),`,
          `Berikut informasi status tabungan/pembayaran *${p.package_name}* (Keberangkatan ${Utils.formatDate(p.departure_date)}):`,
          `• Total Paket: ${Utils.formatRp(p.package_price)}`,
          `• Sudah Masuk: ${Utils.formatRp(p.paid_amount)}`,
          `• Sisa Pelunasan: *${Utils.formatRp(rem)}*`,
          `Pembayaran bisa melalui Transfer Bank maupun QRIS Dinamis 0% potongan. Terima kasih.`,
          d.umroh_config.wa_footer || tenant.name,
        ].join('\n');
        Utils.openWhatsApp(p.phone_wa || '', msg, p.full_name);
      });
    });

    container.querySelectorAll('[data-wa-lunas]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = d.umroh_pilgrims.find((x) => x.id === btn.dataset.waLunas);
        if (!p) return;
        const msg = `Assalamu'alaikum Bapak/Ibu *${p.full_name}* (${p.reg_no}), alhamdulillah pembayaran paket *${p.package_name}* sudah *LUNAS*. Mohon bersiap untuk jadwal manasik & keberangkatan ${Utils.formatDate(p.departure_date)}.\n${d.umroh_config.wa_footer || ''}`;
        Utils.openWhatsApp(p.phone_wa || '', msg, p.full_name);
      });
    });

    container.querySelectorAll('[data-print-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pay = d.umroh_payments.find((x) => x.id === btn.dataset.printPay);
        if (!pay) return;
        const p = d.umroh_pilgrims.find((x) => x.id === pay.pilgrim_id);
        openReceiptPreview({
          tenant,
          paper: 'A5',
          docTitle: 'Kwitansi Pembayaran Umroh & Tour',
          refNo: pay.receipt_no,
          customerLabel: 'Jamaah',
          customerName: `${pay.pilgrim_name} (${pay.reg_no})`,
          customerWa: p ? p.phone_wa : '',
          items: [{ label: `${pay.payment_type} — ${pay.package_name}${pay.notes ? ' (' + pay.notes + ')' : ''}`, amount: Number(pay.amount || 0) }],
          total: Number(pay.amount || 0),
          paymentMethod: pay.method || 'Transfer Bank',
        });
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 5. AGEN SYIAR & FEE KOMISI
  // ==========================================================================
  function renderAgen(container, tenant, d, rerender) {
    const totalPendingFee = d.umroh_agents.reduce((s, a) => s + Math.max(0, Number(a.total_commission || 0) - Number(a.paid_commission || 0)), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900">Agen Syiar &amp; Komisi Jamaah</h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Total saldo komisi siap cair: <strong class="font-mono text-emerald-700">${Utils.formatRp(totalPendingFee)}</strong></p>
          </div>
          <button type="button" id="btn-add-agent" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
            <i data-lucide="user-plus" class="w-4 h-4"></i> Tambah Mitra Agen
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${d.umroh_agents
            .map((ag) => {
              const pending = Math.max(0, Number(ag.total_commission || 0) - Number(ag.paid_commission || 0));
              return `
                <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="flex items-center gap-2">
                        <span class="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">${Utils.escapeHtml(ag.agent_code)}</span>
                        <span class="font-bold text-sm text-slate-900">${Utils.escapeHtml(ag.name)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5">${Utils.escapeHtml(ag.city || '-')} • Fee standar: ${Utils.formatRp(ag.fee_per_pax)}/pax</div>
                      <div class="text-[11px] text-slate-400 mt-0.5">Rek: ${Utils.escapeHtml(ag.bank_info || '-')}</div>
                    </div>
                    <span class="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">${ag.total_pax} Jamaah</span>
                  </div>
                  <div class="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-center">
                    <div>
                      <div class="text-[10px] text-slate-500">Total Fee</div>
                      <div class="font-mono text-xs font-bold text-slate-900">${Utils.formatRp(ag.total_commission)}</div>
                    </div>
                    <div>
                      <div class="text-[10px] text-slate-500">Sudah Cair</div>
                      <div class="font-mono text-xs font-bold text-slate-600">${Utils.formatRp(ag.paid_commission)}</div>
                    </div>
                    <div>
                      <div class="text-[10px] text-slate-500">Siap Cair</div>
                      <div class="font-mono text-xs font-bold text-emerald-700">${Utils.formatRp(pending)}</div>
                    </div>
                  </div>
                  <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" data-wa-agent="${Utils.escapeHtml(ag.id)}" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">WA Rekap</button>
                    ${
                      pending > 0
                        ? `<button type="button" data-payout-agent="${Utils.escapeHtml(ag.id)}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Cairkan Fee</button>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-100">
            <h2 class="font-display font-bold text-sm text-slate-900">Riwayat Pencairan Fee Agen</h2>
          </div>
          <div class="divide-y divide-slate-100">
            ${
              d.umroh_agent_payouts.length === 0
                ? '<div class="p-6 text-center text-xs text-slate-400">Belum ada pencairan fee agen.</div>'
                : [...d.umroh_agent_payouts]
                    .reverse()
                    .map(
                      (po) => `
                      <div class="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div class="font-bold text-slate-900">${Utils.escapeHtml(po.agent_name)} <span class="font-mono text-[11px] text-slate-400">(${Utils.escapeHtml(po.payout_no)})</span></div>
                          <div class="text-slate-500">${Utils.formatDate(po.payout_date)} • ${Utils.escapeHtml(po.method)} • ${Utils.escapeHtml(po.notes || '-')}</div>
                        </div>
                        <div class="font-mono font-bold text-emerald-700">${Utils.formatRp(po.amount)}</div>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    const addBtn = container.querySelector('#btn-add-agent');
    if (addBtn) addBtn.addEventListener('click', () => openAddAgentModal(tenant, d, rerender));

    container.querySelectorAll('[data-wa-agent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ag = d.umroh_agents.find((x) => x.id === btn.dataset.waAgent);
        if (!ag) return;
        const pending = Math.max(0, Number(ag.total_commission) - Number(ag.paid_commission));
        const msg = `Assalamu'alaikum *${ag.name}* (${ag.agent_code}), berikut rekap syiar jamaah Anda di ${tenant.name}:\n• Total Jamaah: ${ag.total_pax} pax\n• Total Komisi: ${Utils.formatRp(ag.total_commission)}\n• Sudah Dicairkan: ${Utils.formatRp(ag.paid_commission)}\n• Saldo Siap Cair: *${Utils.formatRp(pending)}*\nJazakumullahu khairan.`;
        Utils.openWhatsApp(ag.phone_wa || '', msg, ag.name);
      });
    });

    container.querySelectorAll('[data-payout-agent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ag = d.umroh_agents.find((x) => x.id === btn.dataset.payoutAgent);
        if (ag) openPayoutAgentModal(tenant, d, ag, rerender);
      });
    });

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 6. PORTAL JAMAAH MANDIRI
  // ==========================================================================
  function renderPortal(container, tenant, d, rerender) {
    const q = uiState.portalQuery.trim().toLowerCase();
    const matched =
      d.umroh_pilgrims.find(
        (p) =>
          String(p.reg_no || '').toLowerCase() === q ||
          String(p.full_name || '').toLowerCase().includes(q) ||
          String(p.phone_wa || '').toLowerCase().includes(q)
      ) || d.umroh_pilgrims[0];

    const pkg = matched ? d.umroh_packages.find((k) => k.id === matched.package_id) : null;
    const pays = matched ? d.umroh_payments.filter((x) => x.pilgrim_id === matched.id) : [];
    const manasikList = pkg ? d.umroh_manasik.filter((m) => m.package_id === pkg.id) : [];
    const rem = matched ? Math.max(0, Number(matched.package_price || 0) - Number(matched.paid_amount || 0)) : 0;
    const pct = matched && matched.package_price > 0 ? Math.min(100, Math.round((matched.paid_amount / matched.package_price) * 100)) : 0;

    container.innerHTML = `
      <div class="space-y-5 max-w-4xl mx-auto">
        <div class="bg-gradient-to-br from-emerald-700 to-teal-800 rounded-2xl p-5 sm:p-6 text-white">
          <div class="text-xs font-semibold text-emerald-200 uppercase tracking-wider">Portal Jamaah Mandiri</div>
          <h1 class="font-display text-xl sm:text-2xl font-extrabold mt-1">${Utils.escapeHtml(tenant.name)}</h1>
          <p class="text-xs sm:text-sm text-emerald-100 mt-1">Cek status tabungan umroh, kelengkapan paspor &amp; visa, jadwal manasik, dan bayar cicilan via QRIS 0%</p>
          <form id="umroh-portal-search-form" class="mt-4 flex gap-2">
            <input id="umroh-portal-input" type="text" value="${Utils.escapeHtml(uiState.portalQuery)}" placeholder="Masukkan No. Registrasi (misal REG-001) atau Nama Jamaah..." class="flex-1 px-3.5 py-2.5 rounded-xl bg-white text-slate-900 text-sm focus:outline-none" />
            <button type="submit" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0">Cek Status</button>
          </form>
        </div>

        ${
          !matched
            ? '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">Data jamaah tidak ditemukan.</div>'
            : `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <span class="font-mono text-xs font-bold text-emerald-700">${Utils.escapeHtml(matched.reg_no)}</span>
                  <h2 class="font-display font-bold text-lg text-slate-900">${Utils.escapeHtml(matched.full_name)}</h2>
                  <p class="text-xs text-slate-500">${Utils.escapeHtml(matched.package_name)}</p>
                </div>
                <span class="text-xs font-bold px-2.5 py-1 rounded-full ${rem === 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${rem === 0 ? 'LUNAS' : 'CICILAN'}</span>
              </div>
              <div class="bg-slate-50 rounded-xl p-3 text-xs space-y-1.5">
                <div class="flex justify-between"><span class="text-slate-500">Keberangkatan</span><strong class="text-slate-900">${Utils.formatDate(matched.departure_date)}</strong></div>
                <div class="flex justify-between"><span class="text-slate-500">Maskapai</span><strong class="text-slate-900">${Utils.escapeHtml((pkg && pkg.airline) || '-')}</strong></div>
                <div class="flex justify-between"><span class="text-slate-500">Hotel Makkah</span><strong class="text-slate-900">${Utils.escapeHtml((pkg && pkg.hotel_makkah) || '-')}</strong></div>
                <div class="flex justify-between"><span class="text-slate-500">Hotel Madinah</span><strong class="text-slate-900">${Utils.escapeHtml((pkg && pkg.hotel_madinah) || '-')}</strong></div>
                <div class="flex justify-between"><span class="text-slate-500">Kamar</span><strong class="text-emerald-700">${Utils.escapeHtml(matched.room_type)} (${Utils.escapeHtml(matched.room_group || '-')})</strong></div>
              </div>
              <div>
                <div class="flex justify-between text-xs font-semibold mb-1">
                  <span class="text-slate-600">Progress Pelunasan (${pct}%)</span>
                  <span class="font-mono text-emerald-700">${Utils.formatRp(matched.paid_amount)} / ${Utils.formatRp(matched.package_price)}</span>
                </div>
                <div class="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full bg-emerald-500 rounded-full" style="width:${pct}%"></div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2 pt-2">
                ${
                  rem > 0
                    ? `<button type="button" id="btn-portal-pay-qris" class="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Bayar via QRIS 0%</button>`
                    : ''
                }
                <button type="button" id="btn-portal-wa-cs" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">Hubungi CS Travel via WA</button>
              </div>
            </div>

            <div class="space-y-4">
              <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
                <h3 class="font-display font-bold text-sm text-slate-900 mb-3">Status Dokumen, Visa &amp; Koper</h3>
                <div class="grid grid-cols-2 gap-2 text-xs">
                  <div class="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between">
                    <span>KTP &amp; KK</span>
                    <strong class="${matched.doc_ktp && matched.doc_kk ? 'text-emerald-700' : 'text-amber-600'}">${matched.doc_ktp && matched.doc_kk ? 'Lengkap ✓' : 'Lengkapi'}</strong>
                  </div>
                  <div class="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between">
                    <span>Paspor</span>
                    <strong class="${passportStatus(matched, d.umroh_config.passport_min_months).level === 'ok' ? 'text-emerald-700' : 'text-rose-600'}">${Utils.escapeHtml(passportStatus(matched, d.umroh_config.passport_min_months).label)}</strong>
                  </div>
                  <div class="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between">
                    <span>Vaksin Meningitis</span>
                    <strong class="${matched.doc_vaccine ? 'text-emerald-700' : 'text-amber-600'}">${matched.doc_vaccine ? 'Sudah ✓' : 'Belum'}</strong>
                  </div>
                  <div class="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between">
                    <span>Visa Umroh</span>
                    <strong class="${matched.doc_visa === 'Terbit' ? 'text-emerald-700' : 'text-amber-600'}">${Utils.escapeHtml(matched.doc_visa || 'Belum')}</strong>
                  </div>
                  <div class="col-span-2 p-2.5 rounded-xl bg-slate-50 flex items-center justify-between">
                    <span>Perlengkapan &amp; Koper Umroh</span>
                    <strong class="${matched.kit_status === 'Sudah Ambil' ? 'text-emerald-700' : 'text-slate-600'}">${Utils.escapeHtml(matched.kit_status || 'Belum Ambil')}</strong>
                  </div>
                </div>
              </div>

              <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
                <h3 class="font-display font-bold text-sm text-slate-900 mb-3">Jadwal Manasik &amp; Riwayat Setoran</h3>
                ${
                  manasikList.length > 0
                    ? manasikList
                        .map(
                          (m) => `
                          <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 mb-2.5 text-xs">
                            <div class="font-bold text-emerald-900">${Utils.escapeHtml(m.title)}</div>
                            <div class="text-emerald-700 mt-0.5">${Utils.formatDate(m.event_date)} • ${Utils.escapeHtml(m.event_time)} • ${Utils.escapeHtml(m.location)}</div>
                          </div>`
                        )
                        .join('')
                    : ''
                }
                <div class="divide-y divide-slate-100 text-xs">
                  ${
                    pays.length === 0
                      ? '<div class="py-3 text-slate-400">Belum ada riwayat setoran.</div>'
                      : pays
                          .map(
                            (x) => `
                            <div class="py-2 flex items-center justify-between">
                              <div>
                                <div class="font-semibold text-slate-800">${Utils.escapeHtml(x.payment_type)} <span class="font-mono text-[10px] text-slate-400">(${Utils.escapeHtml(x.receipt_no)})</span></div>
                                <div class="text-[11px] text-slate-500">${Utils.formatDate(x.pay_date)} • ${Utils.escapeHtml(x.method)}</div>
                              </div>
                              <span class="font-mono font-bold text-emerald-700">${Utils.formatRp(x.amount)}</span>
                            </div>`
                          )
                          .join('')
                  }
                </div>
              </div>
            </div>
          </div>
        `
        }
      </div>
    `;

    const form = container.querySelector('#umroh-portal-search-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = container.querySelector('#umroh-portal-input');
        uiState.portalQuery = inp ? inp.value : '';
        renderPortal(container, tenant, d, rerender);
      });
    }

    const qrisBtn = container.querySelector('#btn-portal-pay-qris');
    if (qrisBtn && matched && rem > 0) {
      qrisBtn.addEventListener('click', () => {
        openQrisPay({
          tenant,
          amount: rem,
          title: `Pelunasan ${matched.full_name}`,
          subtitle: `${matched.reg_no} • ${matched.package_name}`,
          onConfirm: () => {
            const msg = `Assalamu'alaikum ${tenant.name}, saya *${matched.full_name}* (${matched.reg_no}) sudah membayar cicilan/pelunasan paket *${matched.package_name}* sebesar ${Utils.formatRp(rem)} via QRIS. Mohon diverifikasi.`;
            Utils.openWhatsApp((tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '', msg, tenant.name);
          },
        });
      });
    }

    const waBtn = container.querySelector('#btn-portal-wa-cs');
    if (waBtn && matched) {
      waBtn.addEventListener('click', () => {
        const msg = `Assalamu'alaikum ${tenant.name}, saya *${matched.full_name}* (${matched.reg_no}, kloter ${matched.package_code}) ingin menanyakan jadwal manasik & kelengkapan keberangkatan.`;
        Utils.openWhatsApp((tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '', msg, tenant.name);
      });
    }

    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // 7. PENGATURAN TRAVEL UMROH & PPIU
  // ==========================================================================
  function renderPengaturan(container, tenant, d, rerender) {
    const cfg = d.umroh_config;
    container.innerHTML = `
      <div class="space-y-6">
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h2 class="font-display font-bold text-base text-slate-900">Pengaturan PPIU, Dokumen &amp; Komisi Agen</h2>
          <p class="text-xs text-slate-500 mt-0.5">Nomor izin PPIU otomatis tampil di kop Kwitansi A5 dan Manifest Keberangkatan A4.</p>
          <form id="umroh-config-form" class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="sm:col-span-2">
              <label class="block text-xs font-bold text-slate-700 mb-1">Nomor Izin PPIU / PIHK Kemenag</label>
              <input name="ppiu_license" type="text" value="${Utils.escapeHtml(cfg.ppiu_license || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Fee Standar Agen per Jamaah (Rp)</label>
              <input name="default_agent_fee" type="number" min="0" value="${Number(cfg.default_agent_fee || 1500000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Minimal Masa Berlaku Paspor (Bulan)</label>
              <input name="passport_min_months" type="number" min="3" max="18" value="${Number(cfg.passport_min_months || 7)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Batas Pelunasan (Hari Sebelum Berangkat)</label>
              <input name="pelunasan_days_before" type="number" min="7" max="90" value="${Number(cfg.pelunasan_days_before || 30)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Jam Operasional Kantor</label>
              <input name="office_hours" type="text" value="${Utils.escapeHtml(cfg.office_hours || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-bold text-slate-700 mb-1">Footer Kwitansi &amp; Pesan WhatsApp</label>
              <input name="wa_footer" type="text" value="${Utils.escapeHtml(cfg.wa_footer || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Simpan Pengaturan Travel</button>
            </div>
          </form>
        </div>
        <div id="umroh-shared-settings"></div>
      </div>
    `;

    const form = container.querySelector('#umroh-config-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.umroh_config = {
          ppiu_license: String(fd.get('ppiu_license') || '').trim(),
          office_hours: String(fd.get('office_hours') || '').trim(),
          default_agent_fee: Math.max(0, Number(fd.get('default_agent_fee') || 1500000)),
          passport_min_months: Math.max(3, Number(fd.get('passport_min_months') || 7)),
          pelunasan_days_before: Math.max(7, Number(fd.get('pelunasan_days_before') || 30)),
          wa_footer: String(fd.get('wa_footer') || '').trim(),
        };
        saveData(tenant.id, d);
        UI.toast('Pengaturan Travel Umroh berhasil disimpan.', 'success');
        rerender();
      });
    }

    const sharedHost = container.querySelector('#umroh-shared-settings');
    if (sharedHost && UI.renderSettingsView) {
      UI.renderSettingsView(sharedHost, tenant, { readOnly: false, onMutate: rerender });
    }
    if (global.refreshIcons) global.refreshIcons();
  }

  // ==========================================================================
  // HELPERS & MODALS
  // ==========================================================================
  function sendPilgrimReminderWA(tenant, d, p) {
    const missing = [];
    if (!p.doc_ktp) missing.push('KTP');
    if (!p.doc_kk) missing.push('KK');
    if (!p.doc_passport) missing.push('Paspor Asli');
    if (!p.doc_vaccine) missing.push('Buku Vaksin Meningitis');
    const ps = passportStatus(p, d.umroh_config.passport_min_months);
    const rem = Math.max(0, Number(p.package_price) - Number(p.paid_amount));
    const lines = [
      `Assalamu'alaikum Bapak/Ibu *${p.full_name}* (${p.reg_no}),`,
      `Update persiapan keberangkatan *${p.package_name}* (${Utils.formatDate(p.departure_date)}):`,
    ];
    if (ps.level !== 'ok') lines.push(`• Perhatian Paspor: *${ps.label}* — mohon segera perpanjang paspor.`);
    if (missing.length > 0) lines.push(`• Dokumen belum lengkap: ${missing.join(', ')}`);
    if (rem > 0) lines.push(`• Sisa pelunasan paket: *${Utils.formatRp(rem)}*`);
    lines.push(`• Status Visa: ${p.doc_visa || 'Belum'} | Koper: ${p.kit_status || 'Belum Ambil'}`);
    lines.push('', d.umroh_config.wa_footer || tenant.name);
    Utils.openWhatsApp(p.phone_wa || '', lines.join('\n'), p.full_name);
  }

  function openAddPackageModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Buka Paket / Kloter Keberangkatan Baru</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-add-pkg-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kode Kloter</label>
              <input name="code" required value="UMR-${String(2501 + d.umroh_packages.length)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kategori</label>
              <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${PACKAGE_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
              </select>
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Nama Paket Keberangkatan</label>
              <input name="name" required placeholder="Contoh: Umroh Ramadhan Akhir 12 Hari" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal Berangkat</label>
              <input name="departure_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Durasi (Hari) &amp; Kuota Seat</label>
              <div class="grid grid-cols-2 gap-2">
                <input name="duration_days" type="number" min="3" value="9" class="w-full px-2.5 py-2 rounded-xl border border-slate-200" placeholder="Hari" />
                <input name="quota" type="number" min="5" value="45" class="w-full px-2.5 py-2 rounded-xl border border-slate-200" placeholder="Seat" />
              </div>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Maskapai</label>
              <input name="airline" required value="Saudi Arabian Airlines" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Muthawwif / Tour Leader</label>
              <input name="muthawwif_name" value="Ust. H. M. Ridwan, Lc." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hotel Makkah</label>
              <input name="hotel_makkah" value="Anjum Hotel Makkah *5" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Hotel Madinah</label>
              <input name="hotel_madinah" value="Concorde Dar Al Khair *4" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2 grid grid-cols-3 gap-2">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Harga Quad</label>
                <input name="price_quad" type="number" required value="29500000" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 font-mono" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Harga Triple</label>
                <input name="price_triple" type="number" required value="31500000" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 font-mono" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Harga Double</label>
                <input name="price_double" type="number" required value="34000000" class="w-full px-2.5 py-2 rounded-xl border border-slate-200 font-mono" />
              </div>
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Paket</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-add-pkg-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.umroh_packages.push({
          id: 'pkg-' + Date.now(),
          code: String(fd.get('code') || '').trim(),
          name: String(fd.get('name') || '').trim(),
          category: String(fd.get('category') || 'Umroh Reguler'),
          departure_date: String(fd.get('departure_date') || Utils.todayISO()),
          duration_days: Number(fd.get('duration_days') || 9),
          airline: String(fd.get('airline') || '').trim(),
          departure_airport: 'CGK',
          hotel_makkah: String(fd.get('hotel_makkah') || '').trim(),
          hotel_madinah: String(fd.get('hotel_madinah') || '').trim(),
          price_quad: Number(fd.get('price_quad') || 0),
          price_triple: Number(fd.get('price_triple') || 0),
          price_double: Number(fd.get('price_double') || 0),
          quota: Number(fd.get('quota') || 45),
          booked_count: 0,
          muthawwif_name: String(fd.get('muthawwif_name') || '').trim(),
          status: 'Buka',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Paket keberangkatan baru berhasil dibuka!', 'success');
        rerender();
      });
    }
  }

  function openAddPilgrimModal(tenant, d, rerender) {
    const openPkgs = d.umroh_packages.filter((k) => k.status === 'Buka');
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Pendaftaran Jamaah Baru</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-add-plg-form" class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Pilih Paket / Kloter</label>
              <select name="package_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${(openPkgs.length ? openPkgs : d.umroh_packages)
                  .map((k) => `<option value="${Utils.escapeHtml(k.id)}">${Utils.escapeHtml(k.code)} — ${Utils.escapeHtml(k.name)} (${Utils.formatDate(k.departure_date)})</option>`)
                  .join('')}
              </select>
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">Nama Lengkap Sesuai Paspor</label>
              <input name="full_name" required placeholder="Contoh: H. Budi Santoso" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nomor WhatsApp</label>
              <input name="phone_wa" required placeholder="62812..." class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jenis Kelamin</label>
              <select name="gender" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tipe Kamar</label>
              <select name="room_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                ${ROOM_TYPES.map((r) => `<option value="${r}">${r}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Agen Syiar / Referensi</label>
              <select name="agent_id" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="">Kantor Pusat (Tanpa Agen)</option>
                ${d.umroh_agents.map((a) => `<option value="${Utils.escapeHtml(a.id)}">${Utils.escapeHtml(a.name)} (${Utils.formatRp(a.fee_per_pax)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nomor Paspor (Opsional)</label>
              <input name="passport_no" placeholder="C1234567" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Masa Berlaku Paspor</label>
              <input name="passport_expiry" type="date" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div class="col-span-2">
              <label class="block font-bold text-slate-700 mb-1">DP Pendaftaran Awal (Rp — Opsional)</label>
              <input name="dp_amount" type="number" min="0" value="5000000" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Pendaftaran</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-add-plg-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const pkg = d.umroh_packages.find((k) => k.id === fd.get('package_id'));
        if (!pkg) return;
        const roomType = String(fd.get('room_type') || 'Quad');
        const price = roomType === 'Double' ? pkg.price_double : roomType === 'Triple' ? pkg.price_triple : pkg.price_quad;
        const ag = d.umroh_agents.find((a) => a.id === fd.get('agent_id'));
        const regNo = 'REG-' + String(d.umroh_pilgrims.length + 1).padStart(3, '0');
        const plgId = 'plg-' + Date.now();
        const dp = Math.max(0, Number(fd.get('dp_amount') || 0));

        const plg = {
          id: plgId,
          reg_no: regNo,
          package_id: pkg.id,
          package_code: pkg.code,
          package_name: pkg.name,
          departure_date: pkg.departure_date,
          full_name: String(fd.get('full_name') || '').trim(),
          gender: String(fd.get('gender') || 'Laki-laki'),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          room_type: roomType,
          room_group: 'Kamar ' + (roomType === 'Double' ? 'D' : roomType === 'Triple' ? 'T' : 'Q') + '-01',
          package_price: Number(price || 0),
          paid_amount: dp,
          passport_no: String(fd.get('passport_no') || '').trim(),
          passport_expiry: String(fd.get('passport_expiry') || '').trim(),
          doc_ktp: true,
          doc_kk: true,
          doc_passport: Boolean(fd.get('passport_no')),
          doc_vaccine: false,
          doc_visa: 'Belum',
          kit_status: 'Belum Ambil',
          agent_id: ag ? ag.id : '',
          agent_name: ag ? ag.name : 'Kantor Pusat',
          agent_fee: ag ? Number(ag.fee_per_pax || d.umroh_config.default_agent_fee || 1500000) : 0,
          notes: '',
        };
        d.umroh_pilgrims.push(plg);

        if (dp > 0) {
          const recNo = 'KW-UMR-' + String(d.umroh_payments.length + 1).padStart(3, '0');
          d.umroh_payments.push({
            id: 'pay-' + Date.now(),
            receipt_no: recNo,
            pay_date: Utils.todayISO(),
            pilgrim_id: plgId,
            reg_no: regNo,
            pilgrim_name: plg.full_name,
            package_name: pkg.name,
            payment_type: 'DP Pendaftaran',
            amount: dp,
            method: 'Transfer Bank',
            notes: `DP pendaftaran ${pkg.code}`,
          });
          API.addCashflow(tenant.id, {
            date: Utils.todayISO(),
            type: 'in',
            category: 'Pembayaran Umroh & Tour',
            description: `DP Pendaftaran ${plg.full_name} (${pkg.code})`,
            amount: dp,
            ref: recNo,
          });
        }

        recalcPackageCounts(d);
        recalcAgentStats(d);
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast(`Jamaah ${plg.full_name} (${regNo}) berhasil didaftarkan!`, 'success');
        rerender();
      });
    }
  }

  function openReceivePaymentModal(tenant, d, pilgrim, rerender) {
    const rem = Math.max(0, Number(pilgrim.package_price) - Number(pilgrim.paid_amount));
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Terima Pembayaran Jamaah</h3>
            <p class="text-xs text-slate-500">${Utils.escapeHtml(pilgrim.full_name)} (${Utils.escapeHtml(pilgrim.reg_no)}) • Sisa ${Utils.formatRp(rem)}</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-receive-pay-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Jenis Setoran</label>
            <select name="payment_type" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="Pelunasan">Pelunasan Paket</option>
              <option value="Cicilan Tabungan">Cicilan Tabungan Umroh</option>
              <option value="DP Pendaftaran">DP Pendaftaran</option>
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nominal Pembayaran (Rp)</label>
            <input name="amount" type="number" min="10000" max="${rem > 0 ? rem : 100000000}" required value="${rem}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Metode Pembayaran</label>
            <select name="method" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              <option value="QRIS">QRIS Dinamis 0% Potongan</option>
              <option value="Transfer Bank">Transfer Bank / VA</option>
              <option value="Tunai">Tunai di Kantor</option>
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Catatan (Opsional)</label>
            <input name="notes" placeholder="Contoh: Transfer BSI a.n. keluarga" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Proses &amp; Cetak Kwitansi</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-receive-pay-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amount = Math.max(0, Number(fd.get('amount') || 0));
        const method = String(fd.get('method') || 'Transfer Bank');
        const payType = String(fd.get('payment_type') || 'Cicilan Tabungan');
        const notes = String(fd.get('notes') || '').trim();
        if (amount <= 0) return;

        const commit = (usedMethod) => {
          const recNo = 'KW-UMR-' + String(d.umroh_payments.length + 1).padStart(3, '0');
          pilgrim.paid_amount = Number(pilgrim.paid_amount || 0) + amount;
          d.umroh_payments.push({
            id: 'pay-' + Date.now(),
            receipt_no: recNo,
            pay_date: Utils.todayISO(),
            pilgrim_id: pilgrim.id,
            reg_no: pilgrim.reg_no,
            pilgrim_name: pilgrim.full_name,
            package_name: pilgrim.package_name,
            payment_type: payType,
            amount,
            method: usedMethod,
            notes,
          });
          saveData(tenant.id, d);
          API.addCashflow(tenant.id, {
            date: Utils.todayISO(),
            type: 'in',
            category: 'Pembayaran Umroh & Tour',
            description: `${payType} ${pilgrim.full_name} (${pilgrim.package_code})`,
            amount,
            ref: recNo,
          });
          UI.toast(`Pembayaran ${Utils.formatRp(amount)} tercatat ke BKU.`, 'success');
          rerender();
          openReceiptPreview({
            tenant,
            paper: 'A5',
            docTitle: 'Kwitansi Pembayaran Umroh & Tour',
            refNo: recNo,
            customerLabel: 'Jamaah',
            customerName: `${pilgrim.full_name} (${pilgrim.reg_no})`,
            customerWa: pilgrim.phone_wa,
            items: [{ label: `${payType} — ${pilgrim.package_name}`, amount }],
            total: amount,
            paymentMethod: usedMethod,
          });
        };

        UI.closeModal();
        if (method === 'QRIS') {
          openQrisPay({
            tenant,
            amount,
            title: `${payType} ${pilgrim.full_name}`,
            subtitle: `${pilgrim.reg_no} • ${pilgrim.package_name}`,
            onConfirm: () => commit('QRIS'),
          });
        } else {
          commit(method);
        }
      });
    }
  }

  function openAddAgentModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Mitra Agen Syiar</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-add-agent-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nama Agen / Ustadz / Koordinator</label>
            <input name="name" required placeholder="Contoh: Ust. Abdullah Faqih" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Kota / Wilayah</label>
              <input name="city" value="Surabaya" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Nomor WhatsApp</label>
              <input name="phone_wa" required placeholder="62812..." class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Fee Komisi per Jamaah (Rp)</label>
            <input name="fee_per_pax" type="number" min="0" value="${Number(d.umroh_config.default_agent_fee || 1500000)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Rekening Pencairan Fee</label>
            <input name="bank_info" placeholder="BSI 7123456789 a.n. ..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Agen</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-add-agent-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        d.umroh_agents.push({
          id: 'agn-' + Date.now(),
          agent_code: 'AGN-' + String(d.umroh_agents.length + 1).padStart(2, '0'),
          name: String(fd.get('name') || '').trim(),
          city: String(fd.get('city') || '').trim(),
          phone_wa: String(fd.get('phone_wa') || '').trim(),
          bank_info: String(fd.get('bank_info') || '').trim(),
          fee_per_pax: Number(fd.get('fee_per_pax') || 1500000),
          total_pax: 0,
          total_commission: 0,
          paid_commission: 0,
          status: 'Aktif',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Mitra agen syiar berhasil ditambahkan.', 'success');
        rerender();
      });
    }
  }

  function openPayoutAgentModal(tenant, d, agent, rerender) {
    const pending = Math.max(0, Number(agent.total_commission) - Number(agent.paid_commission));
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Cairkan Fee Komisi Agen</h3>
            <p class="text-xs text-slate-500">${Utils.escapeHtml(agent.name)} • Saldo siap cair ${Utils.formatRp(pending)}</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-payout-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Nominal Pencairan (Rp)</label>
            <input name="amount" type="number" min="10000" max="${pending}" required value="${pending}" class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-sm" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Metode Transfer</label>
            <input name="method" value="Transfer Bank" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Catatan</label>
            <input name="notes" value="Transfer ke ${Utils.escapeHtml(agent.bank_info || 'rekening agen')}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Cairkan &amp; Catat BKU</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-payout-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const amount = Math.max(0, Number(fd.get('amount') || 0));
        if (amount <= 0) return;
        const poNo = 'PO-AGN-' + String(d.umroh_agent_payouts.length + 1).padStart(3, '0');
        d.umroh_agent_payouts.push({
          id: 'po-' + Date.now(),
          payout_no: poNo,
          payout_date: Utils.todayISO(),
          agent_id: agent.id,
          agent_name: agent.name,
          amount,
          method: String(fd.get('method') || 'Transfer Bank'),
          notes: String(fd.get('notes') || '').trim(),
        });
        recalcAgentStats(d);
        saveData(tenant.id, d);
        API.addCashflow(tenant.id, {
          date: Utils.todayISO(),
          type: 'out',
          category: 'Komisi Agen Syiar',
          description: `Pencairan Fee Agen ${agent.name} (${agent.agent_code})`,
          amount,
          ref: poNo,
        });
        UI.closeModal();
        UI.toast(`Fee agen ${Utils.formatRp(amount)} dicairkan & tercatat ke BKU.`, 'success');
        rerender();
      });
    }
  }

  function openAddManasikModal(tenant, d, rerender) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 class="font-display font-bold text-base text-slate-900">Tambah Jadwal Manasik / Briefing</h3>
          <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form id="umroh-add-manasik-form" class="p-5 space-y-3 text-xs">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Kloter Keberangkatan</label>
            <select name="package_id" required class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
              ${d.umroh_packages.map((k) => `<option value="${Utils.escapeHtml(k.id)}">${Utils.escapeHtml(k.code)} — ${Utils.escapeHtml(k.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Judul Agenda</label>
            <input name="title" required placeholder="Contoh: Manasik Praktik Ihram & Pembagian Koper" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-slate-700 mb-1">Tanggal</label>
              <input name="event_date" type="date" required value="${Utils.todayISO()}" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label class="block font-bold text-slate-700 mb-1">Jam</label>
              <input name="event_time" value="08:30 - 12:00 WIB" class="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Lokasi</label>
            <input name="location" required placeholder="Aula Masjid / Hotel..." class="w-full px-3 py-2 rounded-xl border border-slate-200" />
          </div>
          <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">Batal</button>
            <button type="submit" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">Simpan Jadwal</button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('umroh-add-manasik-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const pkg = d.umroh_packages.find((k) => k.id === fd.get('package_id'));
        d.umroh_manasik.push({
          id: 'mnk-' + Date.now(),
          package_id: pkg ? pkg.id : '',
          package_code: pkg ? pkg.code : 'ALL',
          event_date: String(fd.get('event_date') || Utils.todayISO()),
          event_time: String(fd.get('event_time') || '').trim(),
          title: String(fd.get('title') || '').trim(),
          location: String(fd.get('location') || '').trim(),
          speaker: (pkg && pkg.muthawwif_name) || 'Pembimbing Ibadah',
          notes: '',
        });
        saveData(tenant.id, d);
        UI.closeModal();
        UI.toast('Jadwal manasik ditambahkan & tampil di Portal Jamaah.', 'success');
        rerender();
      });
    }
  }

  global.AppUmroh = {
    getNavItems,
    render,
  };
})(window);
