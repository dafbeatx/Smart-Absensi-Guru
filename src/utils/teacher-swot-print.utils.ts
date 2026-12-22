import QRCode from 'qrcode';
import type { UserProfile } from '../types/database.types';
import type { SwotCampaignDetailPayload } from '../types/teacher-swot.types';
import { SWOT_IDENTITY_POLICY_LABELS, SWOT_RATING_DIMENSIONS } from '../types/teacher-swot.types';
import { DocumentVerificationService } from '../services/document-verification.service';
import { formatMeetingDateTimeWib, formatMeetingDateWib } from './meeting-minutes-draft.utils';
import { getTodayDateInJakarta } from './time.utils';
import {
  escapeHtml,
  formatNppHtmlLine,
  getUnifiedSchoolBranding,
  openHtmlBlobPrintWindow,
  resolvePrintAssetUrl,
  resolveSignatoryNpp,
} from './html.utils';

export interface SwotPrintQrPayload {
  docNo: string;
  verifyUrl: string;
  qrDataUrl?: string;
}

export interface BuildSwotPrintOptions {
  teachers?: UserProfile[];
  principalName?: string;
  principalNpp?: string | null;
  printDate?: string;
  qrPayload?: SwotPrintQrPayload | null;
}

function renderBulletList(items: string[], emptyText: string): string {
  if (!items || items.length === 0) {
    return `<p class="empty-note">${escapeHtml(emptyText)}</p>`;
  }
  return `<ol class="swot-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`;
}

const FACTOR_GROUP_LABELS: Record<string, string> = {
  STRENGTH: 'S — Kekuatan (Internal)',
  WEAKNESS: 'W — Kelemahan (Internal)',
  OPPORTUNITY: 'O — Peluang (Eksternal)',
  THREAT: 'T — Ancaman (Eksternal)',
};

export function resolvePrincipalSignatory(
  teachers?: UserProfile[],
  explicitName?: string,
  explicitNpp?: string | null
): { name: string; npp: string | null } {
  const kepsekUser = (teachers || []).find(
    (u) =>
      u.is_active !== false &&
      (String(u.role || '').toUpperCase() === 'KEPSEK' ||
        /KEPALA\s*SEKOLAH/i.test(String(u.position || '')))
  );
  const name = (explicitName || kepsekUser?.full_name || 'Kepala Sekolah').trim();
  const npp = resolveSignatoryNpp(teachers, name, explicitNpp ?? kepsekUser?.nip);
  return { name, npp };
}

/**
 * Builds official A4 portrait print/PDF HTML for School-to-Teacher SWOT Analysis Matrix,
 * IFAS/EFAS weighted tables, Cartesian Quadrant summary, real Principal NPP, and QR verification.
 */
export function buildTeacherSwotPrintHtml(
  detail: SwotCampaignDetailPayload,
  options?: BuildSwotPrintOptions
): string {
  const { campaign, stats, aiMatrix, responses, responsesRestricted } = detail;
  const branding = getUnifiedSchoolBranding();
  const kopUrl = branding.kopImagePath ? resolvePrintAssetUrl(branding.kopImagePath) : '';
  const smpLogoUrl = resolvePrintAssetUrl(branding.smpLogoPath);
  const smaLogoUrl = resolvePrintAssetUrl(branding.smaLogoPath);

  const printDate = options?.printDate || getTodayDateInJakarta();
  const principal = resolvePrincipalSignatory(
    options?.teachers,
    options?.principalName,
    options?.principalNpp
  );
  const principalNppLine = formatNppHtmlLine(principal.npp, { className: 'sig-npp' });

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

  const ifasRows =
    stats.ifasEfas.ifasFactors.length > 0
      ? stats.ifasEfas.ifasFactors
          .map(
            (f) => `
          <tr>
            <td>${escapeHtml(FACTOR_GROUP_LABELS[f.group] || f.group)}</td>
            <td>${escapeHtml(f.label)}</td>
            <td class="center-col">${f.weight.toFixed(2)}</td>
            <td class="center-col">${f.rating.toFixed(2)}</td>
            <td class="center-col"><strong>${f.weightedScore.toFixed(2)}</strong></td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="5" class="empty-note">Belum ada data faktor internal (IFAS).</td></tr>';

  const efasRows =
    stats.ifasEfas.efasFactors.length > 0
      ? stats.ifasEfas.efasFactors
          .map(
            (f) => `
          <tr>
            <td>${escapeHtml(FACTOR_GROUP_LABELS[f.group] || f.group)}</td>
            <td>${escapeHtml(f.label)}</td>
            <td class="center-col">${f.weight.toFixed(2)}</td>
            <td class="center-col">${f.rating.toFixed(2)}</td>
            <td class="center-col"><strong>${f.weightedScore.toFixed(2)}</strong></td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="5" class="empty-note">Belum ada data faktor eksternal (EFAS).</td></tr>';

  const strategyBlock = aiMatrix?.strategies
    ? `
      <div class="section-title">IV. Rekomendasi Strategi Matriks SWOT (SO, WO, ST, WT)</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 24%">Kuadran Strategi</th>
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

  const suggestionsList =
    !responsesRestricted && responses.length > 0
      ? responses
          .map((r) => ({
            author: r.isAnonymous ? 'Guru (Anonim)' : r.respondentName,
            unit: r.respondentUnit === 'UMUM' ? 'Lintas Unit' : r.respondentUnit,
            text: String(r.suggestion || '').trim(),
          }))
          .filter((item) => item.text.length > 0)
      : [];

  const suggestionsBlock =
    suggestionsList.length > 0
      ? `
      <div class="section-title">V. Catatan &amp; Saran Perbaikan dari Dewan Guru</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 26%">Pengisi &amp; Unit</th>
            <th>Saran Nyata untuk Sekolah</th>
          </tr>
        </thead>
        <tbody>
          ${suggestionsList
            .map(
              (s) => `
            <tr>
              <td><strong>${escapeHtml(s.author)}</strong><br/><span class="sub-hint">${escapeHtml(s.unit)}</span></td>
              <td>${escapeHtml(s.text)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  const qrBlock = options?.qrPayload
    ? `
      <div class="qr-box">
        ${
          options.qrPayload.qrDataUrl
            ? `<img src="${escapeHtml(options.qrPayload.qrDataUrl)}" alt="QR Verifikasi Dokumen SWOT" class="qr-img" />`
            : ''
        }
        <div class="qr-meta">
          <strong>Verifikasi Keaslian Dokumen</strong>
          <div>No. Dokumen: ${escapeHtml(options.qrPayload.docNo)}</div>
          <div>Pindai QR atau kunjungi tautan verifikasi resmi Smart Absensi Guru.</div>
        </div>
      </div>`
    : `
      <div class="qr-box qr-offline">
        <div class="qr-meta">
          <strong>Dokumen Rekapitulasi Internal Sekolah</strong>
          <div>Dicetak dari Smart Absensi Guru (tanpa tautan QR verifikasi daring).</div>
        </div>
      </div>`;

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
    .data-table tr, .quadrant-card, .signature-footer, .insight-box, .qr-box { break-inside: avoid; page-break-inside: avoid; }
    .center-col { text-align: center !important; }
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
    .swot-list { margin: 0; padding-left: 16px; }
    .swot-list li { margin-bottom: 4px; }
    .empty-note { margin: 0; font-style: italic; color: #64748b; }
    .sub-hint { font-size: 8.5pt; color: #475569; font-weight: normal; }
    .signature-footer { margin-top: 18px; }
    .sig-grid { display: table; width: 100%; table-layout: fixed; }
    .sig-col { display: table-cell; width: 50%; vertical-align: top; font-size: 10pt; }
    .sig-space { height: 52px; }
    .sig-name { font-weight: bold; text-decoration: underline; }
    .sig-npp { font-size: 9pt; color: #334155; }
    .qr-box {
      margin-top: 12px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 8px 10px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .qr-img { width: 64px; height: 64px; object-fit: contain; background: #fff; border: 1px solid #e2e8f0; padding: 2px; }
    .qr-meta { font-size: 8.5pt; color: #334155; line-height: 1.4; }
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
        <td class="meta-label">Tanggal Siklus / Cetak</td>
        <td>Mulai: ${escapeHtml(formatMeetingDateWib(campaign.startDate))} | Cetak: ${escapeHtml(formatMeetingDateWib(printDate))}</td>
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
          <th class="center-col" style="width: 28%">Rata-rata Skor</th>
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

    <div class="section-title">II. Perhitungan IFAS, EFAS, &amp; Posisi Kuadran Kartesius</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 24%">Kelompok IFAS</th>
          <th>Faktor Strategis Internal</th>
          <th class="center-col" style="width: 11%">Bobot</th>
          <th class="center-col" style="width: 11%">Rating</th>
          <th class="center-col" style="width: 12%">Skor</th>
        </tr>
      </thead>
      <tbody>
        ${ifasRows}
        <tr>
          <td colspan="2"><strong>Total IFAS (Kekuatan S: ${stats.ifasEfas.strengthScore.toFixed(2)} | Kelemahan W: ${stats.ifasEfas.weaknessScore.toFixed(2)})</strong></td>
          <td class="center-col"><strong>${stats.ifasEfas.internalWeightTotal.toFixed(2)}</strong></td>
          <td class="center-col">-</td>
          <td class="center-col"><strong>${stats.ifasEfas.totalIfasScore.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 24%">Kelompok EFAS</th>
          <th>Faktor Strategis Eksternal</th>
          <th class="center-col" style="width: 11%">Bobot</th>
          <th class="center-col" style="width: 11%">Rating</th>
          <th class="center-col" style="width: 12%">Skor</th>
        </tr>
      </thead>
      <tbody>
        ${efasRows}
        <tr>
          <td colspan="2"><strong>Total EFAS (Peluang O: ${stats.ifasEfas.opportunityScore.toFixed(2)} | Ancaman T: ${stats.ifasEfas.threatScore.toFixed(2)})</strong></td>
          <td class="center-col"><strong>${stats.ifasEfas.externalWeightTotal.toFixed(2)}</strong></td>
          <td class="center-col">-</td>
          <td class="center-col"><strong>${stats.ifasEfas.totalEfasScore.toFixed(2)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="insight-box">
      <strong>Posisi Kuadran Kartesius:</strong> ${escapeHtml(stats.ifasEfas.quadrantLabel)}
      (Koordinat Sumbu: <strong>X = ${stats.ifasEfas.xAxis.toFixed(2)}</strong>,
      <strong>Y = ${stats.ifasEfas.yAxis.toFixed(2)}</strong>).<br/>
      ${escapeHtml(stats.ifasEfas.quadrantStrategyFocus)}
    </div>

    <div class="section-title">III. Matriks 4 Kuadran Analisis SWOT</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 26%">Kuadran SWOT</th>
          <th>Poin Hasil Pemetaan Dewan Guru</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>S — Kekuatan</strong><br/><span class="sub-hint">Strengths (Internal)</span></td>
          <td>${renderBulletList(sItems, 'Belum ada masukan kekuatan.')}</td>
        </tr>
        <tr>
          <td><strong>W — Kelemahan</strong><br/><span class="sub-hint">Weaknesses (Internal)</span></td>
          <td>${renderBulletList(wItems, 'Belum ada masukan kelemahan.')}</td>
        </tr>
        <tr>
          <td><strong>O — Peluang</strong><br/><span class="sub-hint">Opportunities (Eksternal)</span></td>
          <td>${renderBulletList(oItems, 'Belum ada masukan peluang.')}</td>
        </tr>
        <tr>
          <td><strong>T — Ancaman</strong><br/><span class="sub-hint">Threats (Eksternal)</span></td>
          <td>${renderBulletList(tItems, 'Belum ada masukan ancaman.')}</td>
        </tr>
      </tbody>
    </table>

    ${strategyBlock}
    ${suggestionsBlock}

    <footer class="signature-footer">
      <div class="sig-grid">
        <div class="sig-col">
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml(principal.name)}</div>
          ${principalNppLine}
        </div>
        <div class="sig-col" style="text-align: right;">
          <div>Ciampea, ${escapeHtml(formatMeetingDateWib(printDate))}</div>
          <div>Koordinator Evaluasi Sekolah,</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml(campaign.createdByName || 'Tim Manajemen Mutu')}</div>
        </div>
      </div>

      ${qrBlock}

      <div class="audit-stamp">
        Dicetak dari Smart Absensi Guru (${escapeHtml(formatMeetingDateTimeWib(new Date()))})
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export async function openTeacherSwotPrintWindow(
  detail: SwotCampaignDetailPayload,
  options?: Omit<BuildSwotPrintOptions, 'qrPayload'>
): Promise<boolean> {
  const printDate = options?.printDate || getTodayDateInJakarta();
  const [year = '2026', month = '01'] = printDate.split('-');
  const principal = resolvePrincipalSignatory(
    options?.teachers,
    options?.principalName,
    options?.principalNpp
  );

  let qrPayload: SwotPrintQrPayload | null = null;
  try {
    const cleanCmpSuffix = String(detail.campaign.id || '')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(-6)
      .toUpperCase();
    const docNo = `SWOT-${year}${month}-${cleanCmpSuffix || 'REKAP'}`;
    const issued = await DocumentVerificationService.issueDocumentSignature({
      docNo,
      docId: detail.campaign.id,
      type: 'LAPORAN_SWOT_GURU',
      month,
      year,
      school: 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
      signatory: principal.name,
    });

    if (issued?.verifyUrl) {
      let qrDataUrl: string | undefined;
      try {
        qrDataUrl = await QRCode.toDataURL(issued.verifyUrl, {
          errorCorrectionLevel: 'M',
          margin: 1,
          width: 192,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      } catch {
        qrDataUrl = undefined;
      }
      qrPayload = {
        docNo: issued.docNo,
        verifyUrl: issued.verifyUrl,
        qrDataUrl,
      };
    }
  } catch {
    qrPayload = null;
  }

  const html = buildTeacherSwotPrintHtml(detail, {
    ...options,
    printDate,
    qrPayload,
  });
  const win = openHtmlBlobPrintWindow(html, { autoPrint: true });
  return Boolean(win);
}
