import type { SwotCampaignDetailPayload } from '../types/teacher-swot.types';
import { SWOT_IDENTITY_POLICY_LABELS, SWOT_RATING_DIMENSIONS } from '../types/teacher-swot.types';
import { formatMeetingDateTimeWib, formatMeetingDateWib } from './meeting-minutes-draft.utils';
import {
  escapeHtml,
  getUnifiedSchoolBranding,
  openHtmlBlobPrintWindow,
  resolvePrintAssetUrl,
} from './html.utils';

function renderBulletList(items: string[], emptyText: string): string {
  if (!items || items.length === 0) {
    return `<p class="empty-note">${escapeHtml(emptyText)}</p>`;
  }
  return `<ol class="swot-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`;
}

/**
 * Builds official A4 portrait print/PDF HTML for School-to-Teacher SWOT Analysis Matrix & Summary.
 */
export function buildTeacherSwotPrintHtml(detail: SwotCampaignDetailPayload): string {
  const { campaign, stats, aiMatrix, responses } = detail;
  const branding = getUnifiedSchoolBranding();
  const kopUrl = branding.kopImagePath ? resolvePrintAssetUrl(branding.kopImagePath) : '';
  const smpLogoUrl = resolvePrintAssetUrl(branding.smpLogoPath);
  const smaLogoUrl = resolvePrintAssetUrl(branding.smaLogoPath);

  const sItems = aiMatrix?.strengths?.length
    ? aiMatrix.strengths
    : responses.map((r) => r.strengths).filter(Boolean).slice(0, 8);
  const wItems = aiMatrix?.weaknesses?.length
    ? aiMatrix.weaknesses
    : responses.map((r) => r.weaknesses).filter(Boolean).slice(0, 8);
  const oItems = aiMatrix?.opportunities?.length
    ? aiMatrix.opportunities
    : responses.map((r) => r.opportunities).filter(Boolean).slice(0, 8);
  const tItems = aiMatrix?.threats?.length
    ? aiMatrix.threats
    : responses.map((r) => r.threats).filter(Boolean).slice(0, 8);

  const ratingRows = SWOT_RATING_DIMENSIONS.map((dim) => {
    const val = stats.ratingAverages[dim.key] || 0;
    return `
      <tr>
        <td>${escapeHtml(dim.label)}</td>
        <td class="center-col"><strong>${val > 0 ? `${val.toFixed(2)} / 5.00` : '-'}</strong></td>
      </tr>`;
  }).join('');

  const strategyBlock = aiMatrix?.strategies
    ? `
      <div class="section-title">III. Rekomendasi Strategi Matriks SWOT (SO, WO, ST, WT)</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 22%">Kuadran Strategi</th>
            <th>Rencana Tindak Lanjut Sekolah</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Strategi SO</strong><br/><span class="sub-hint">Kekuatan + Peluang</span></td>
            <td>${renderBulletList(aiMatrix.strategies.so, '-')}</td>
          </tr>
          <tr>
            <td><strong>Strategi WO</strong><br/><span class="sub-hint">Perbaiki Kelemahan + Peluang</span></td>
            <td>${renderBulletList(aiMatrix.strategies.wo, '-')}</td>
          </tr>
          <tr>
            <td><strong>Strategi ST</strong><br/><span class="sub-hint">Kekuatan + Redam Ancaman</span></td>
            <td>${renderBulletList(aiMatrix.strategies.st, '-')}</td>
          </tr>
          <tr>
            <td><strong>Strategi WT</strong><br/><span class="sub-hint">Mitigasi Kelemahan + Ancaman</span></td>
            <td>${renderBulletList(aiMatrix.strategies.wt, '-')}</td>
          </tr>
        </tbody>
      </table>`
    : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Analisis SWOT Guru — ${escapeHtml(campaign.title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Times New Roman', Times, serif;
      font-size: 10.5pt;
      line-height: 1.45;
      color: #0f172a;
      background: #ffffff;
    }
    .page-wrap { max-width: 182mm; margin: 0 auto; }
    .kop-header { border-bottom: 3px double #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
    .kop-banner { width: 100%; max-height: 88px; object-fit: contain; display: block; margin: 0 auto 6px auto; }
    .kop-grid { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .kop-logo { width: 48px; height: 48px; object-fit: contain; }
    .kop-text { text-align: center; flex: 1; }
    .kop-title { font-size: 11.5pt; font-weight: bold; margin: 0; }
    .kop-sub { font-size: 9pt; color: #334155; margin-top: 2px; }
    .doc-heading { text-align: center; margin: 10px 0 14px 0; }
    .doc-heading h1 { font-size: 12.5pt; margin: 0; text-transform: uppercase; }
    .doc-heading .doc-sub { font-size: 10pt; color: #334155; margin-top: 3px; }
    .meta-table, .data-table { width: 100%; border-collapse: collapse; font-size: 9.8pt; margin-bottom: 12px; }
    .meta-table td, .data-table th, .data-table td {
      border: 1px solid #94a3b8;
      padding: 5px 7px;
      vertical-align: top;
      text-align: left;
      overflow-wrap: anywhere;
    }
    .meta-label, .data-table th { background: #f1f5f9; font-weight: bold; }
    .data-table thead { display: table-header-group; }
    .data-table tr, .quadrant-card, .signature-footer { break-inside: avoid; page-break-inside: avoid; }
    .center-col { text-align: center !important; width: 28%; }
    .section-title {
      font-size: 10.5pt;
      font-weight: bold;
      text-transform: uppercase;
      margin: 12px 0 6px 0;
      padding-bottom: 2px;
      border-bottom: 1px solid #94a3b8;
      break-after: avoid;
      page-break-after: avoid;
    }
    .insight-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 8px 10px;
      margin-bottom: 10px;
    }
    .quadrant-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
    }
    .quadrant-card {
      border: 1px solid #94a3b8;
      padding: 8px 10px;
    }
    .quadrant-card h3 {
      margin: 0 0 6px 0;
      font-size: 10pt;
      text-transform: uppercase;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 3px;
    }
    .swot-list { margin: 0; padding-left: 16px; }
    .swot-list li { margin-bottom: 4px; }
    .empty-note { margin: 0; font-style: italic; color: #64748b; }
    .sub-hint { font-size: 8.5pt; color: #475569; font-weight: normal; }
    .signature-footer { margin-top: 20px; }
    .sig-grid { display: table; width: 100%; table-layout: fixed; }
    .sig-col { display: table-cell; width: 50%; vertical-align: top; font-size: 10pt; }
    .sig-space { height: 52px; }
    .sig-name { font-weight: bold; text-decoration: underline; }
    .audit-stamp { margin-top: 8px; font-size: 8.5pt; color: #475569; text-align: right; }
  </style>
</head>
<body>
  <div class="page-wrap">
    <header class="kop-header">
      ${kopUrl ? `<img src="${escapeHtml(kopUrl)}" alt="Kop Surat Sekolah" class="kop-banner" />` : ''}
      <div class="kop-grid">
        <img src="${escapeHtml(smpLogoUrl)}" alt="Logo SMP Terpadu Al-Ittihadiyah" class="kop-logo" />
        <div class="kop-text">
          <div class="kop-title">${escapeHtml(branding.institutionName)}</div>
          <div class="kop-sub">${escapeHtml(branding.address)} | Laporan Analisis SWOT Sekolah</div>
        </div>
        <img src="${escapeHtml(smaLogoUrl)}" alt="Logo SMA Terpadu As Salaam" class="kop-logo" />
      </div>
    </header>

    <section class="doc-heading">
      <h1>Laporan Rekapitulasi Analisis SWOT Dewan Guru</h1>
      <div class="doc-sub">${escapeHtml(campaign.title)} (TA ${escapeHtml(campaign.academicYear)} — ${escapeHtml(campaign.semester)})</div>
    </section>

    <table class="meta-table">
      <tr>
        <td class="meta-label" style="width: 24%">Total Responden</td>
        <td><strong>${escapeHtml(stats.totalResponses)} Guru</strong> (Anonim: ${escapeHtml(stats.anonymousCount)} | Bernama: ${escapeHtml(stats.namedCount)})</td>
        <td class="meta-label" style="width: 22%">Sebaran Unit</td>
        <td>SMP: ${escapeHtml(stats.unitBreakdown.SMP)} | SMA: ${escapeHtml(stats.unitBreakdown.SMA)} | Umum: ${escapeHtml(stats.unitBreakdown.UMUM)}</td>
      </tr>
      <tr>
        <td class="meta-label">Tanggal Mulai</td>
        <td>${escapeHtml(formatMeetingDateWib(campaign.startDate))}</td>
        <td class="meta-label">Mode Identitas</td>
        <td>${escapeHtml(SWOT_IDENTITY_POLICY_LABELS[campaign.identityPolicy])}</td>
      </tr>
    </table>

    ${
      aiMatrix?.executiveInsight
        ? `<div class="insight-box"><strong>Ringkasan Strategis:</strong> ${escapeHtml(aiMatrix.executiveInsight)}</div>`
        : ''
    }

    <div class="section-title">I. Indeks Penilaian Lingkungan &amp; Tata Kelola Sekolah</div>
    <table class="data-table">
      <thead>
        <tr>
          <th>Dimensi Evaluasi Sekolah</th>
          <th class="center-col">Rata-rata Skor</th>
        </tr>
      </thead>
      <tbody>
        ${ratingRows}
        <tr>
          <td><strong>Indeks Gabungan Keseluruhan</strong></td>
          <td class="center-col"><strong>${stats.ratingAverages.overall > 0 ? `${stats.ratingAverages.overall.toFixed(2)} / 5.00` : '-'}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">II. Matriks 4 Kuadran Analisis SWOT</div>
    <div class="quadrant-grid">
      <div class="quadrant-card">
        <h3>S — Kekuatan (Strengths)</h3>
        ${renderBulletList(sItems, 'Belum ada masukan kekuatan.')}
      </div>
      <div class="quadrant-card">
        <h3>W — Kelemahan (Weaknesses)</h3>
        ${renderBulletList(wItems, 'Belum ada masukan kelemahan.')}
      </div>
      <div class="quadrant-card">
        <h3>O — Peluang (Opportunities)</h3>
        ${renderBulletList(oItems, 'Belum ada masukan peluang.')}
      </div>
      <div class="quadrant-card">
        <h3>T — Ancaman / Tantangan (Threats)</h3>
        ${renderBulletList(tItems, 'Belum ada masukan ancaman.')}
      </div>
    </div>

    ${strategyBlock}

    <footer class="signature-footer">
      <div class="sig-grid">
        <div class="sig-col">
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div class="sig-space"></div>
          <div class="sig-name">Pimpinan Sekolah</div>
        </div>
        <div class="sig-col" style="text-align: right;">
          <div>Ciampea, ${escapeHtml(formatMeetingDateWib(campaign.startDate))}</div>
          <div>Koordinator Evaluasi Sekolah,</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml(campaign.createdByName || 'Tim Manajemen Mutu')}</div>
        </div>
      </div>
      <div class="audit-stamp">
        Dicetak dari Smart Absensi Guru (${escapeHtml(formatMeetingDateTimeWib(new Date()))})
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export function openTeacherSwotPrintWindow(detail: SwotCampaignDetailPayload): boolean {
  const html = buildTeacherSwotPrintHtml(detail);
  const win = openHtmlBlobPrintWindow(html, { autoPrint: true });
  return Boolean(win);
}
