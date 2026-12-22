import QRCode from 'qrcode';
import type { MeetingAttendeeEntry, MeetingMinute } from '../types/meeting-minutes.types';
import { MEETING_TYPE_LABELS } from '../types/meeting-minutes.types';
import { isMinuteFinalStatus } from './meeting-minutes-rbac.utils';
import { formatMeetingDateTimeWib, formatMeetingDateWib } from './meeting-minutes-draft.utils';
import { escapeHtml, getUnifiedSchoolBranding, openHtmlBlobPrintWindow, resolvePrintAssetUrl } from './html.utils';
import { buildVerifyDocumentUrl, resolveReportBaseUrl } from '../services/document-verification.service';

export interface MeetingMinutePrintQrPayload {
  verifyUrl: string;
  qrDataUrl?: string;
  docNo: string;
  docHash?: string;
}

function getAttendeeStatusLabel(status: MeetingAttendeeEntry['status']): string {
  switch (status) {
    case 'HADIR':
      return 'Hadir';
    case 'IZIN':
      return 'Izin';
    case 'TIDAK_HADIR':
      return 'Tidak Hadir';
    default:
      return 'Hadir';
  }
}

function getActionStatusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Selesai';
  if (status === 'IN_PROGRESS') return 'Berjalan';
  return 'Menunggu';
}

/**
 * Renders official A4 print/PDF HTML with school Kop Surat, XSS-escaped dynamic fields,
 * table header repetition across pages, break-inside: avoid row/signature guards, and QR footer.
 */
export function buildMeetingMinutePrintHtml(
  minute: MeetingMinute,
  qrPayload?: MeetingMinutePrintQrPayload | null
): string {
  const branding = getUnifiedSchoolBranding();
  const kopUrl = branding.kopImagePath ? resolvePrintAssetUrl(branding.kopImagePath) : '';
  const smpLogoUrl = resolvePrintAssetUrl(branding.smpLogoPath);
  const smaLogoUrl = resolvePrintAssetUrl(branding.smaLogoPath);
  const typeLabel = MEETING_TYPE_LABELS[minute.meetingType]?.label || 'Rapat Sekolah';
  const isFinal = isMinuteFinalStatus(minute.status);
  const statusLabel = isFinal ? 'DISAHKAN (FINAL)' : 'DRAF SEMENTARA';
  const sensitivityLabel =
    minute.sensitivity === 'LEADERSHIP_ONLY' ? 'Dokumen Terbatas (Khusus Pimpinan)' : 'Umum (Dewan Guru & Staf)';
  const docNo =
    qrPayload?.docNo ||
    minute.docNo ||
    `421.3/NOTULEN-${String(minute.id || 'DOC').slice(-6).toUpperCase()}/${String(minute.date || '2026').slice(0, 4)}`;

  const f = minute.formattedContent || {
    executiveSummary: '',
    agendaPoints: [],
    keyDecisions: [],
    actionItems: [],
  };

  const agendaRowsHtml =
    (f.agendaPoints || []).length > 0
      ? (f.agendaPoints || [])
          .map(
            (point, idx) => `
          <tr>
            <td class="num-col">${idx + 1}.</td>
            <td>${escapeHtml(point)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="2" class="muted-cell">Tidak ada butir agenda tercatat.</td></tr>`;

  const decisionsHtml =
    (f.keyDecisions || []).length > 0
      ? (f.keyDecisions || [])
          .map(
            (dec, idx) => `
          <tr>
            <td class="num-col">${idx + 1}.</td>
            <td>${escapeHtml(dec)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="2" class="muted-cell">Belum ada butir keputusan tercatat.</td></tr>`;

  const actionItemsHtml =
    (f.actionItems || []).length > 0
      ? (f.actionItems || [])
          .map(
            (item, idx) => `
          <tr>
            <td class="num-col">${idx + 1}</td>
            <td>${escapeHtml(item.task)}</td>
            <td>${escapeHtml(item.pic || '-')}</td>
            <td>${escapeHtml(item.deadline || '-')}</td>
            <td class="status-col">${escapeHtml(getActionStatusLabel(item.status))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="5" class="muted-cell">Tidak ada tugas tindak lanjut khusus.</td></tr>`;

  const attendeesList = Array.isArray(minute.attendeesList) ? minute.attendeesList : [];
  const attendeesHtml =
    attendeesList.length > 0
      ? attendeesList
          .map(
            (att, idx) => `
          <tr>
            <td class="num-col">${idx + 1}</td>
            <td>${escapeHtml(att.fullNameSnapshot)}</td>
            <td>${escapeHtml(att.roleSnapshot || 'Guru / Staf')}</td>
            <td class="status-col">${escapeHtml(getAttendeeStatusLabel(att.status))}</td>
          </tr>`
          )
          .join('')
      : `<tr>
          <td class="num-col">1</td>
          <td colspan="2">${escapeHtml(minute.attendeesSummary || 'Seluruh Dewan Guru & Tenaga Kependidikan')}</td>
          <td class="status-col">Tercatat</td>
        </tr>`;

  const qrBlockHtml = qrPayload?.qrDataUrl
    ? `
      <div class="qr-box">
        <img src="${escapeHtml(qrPayload.qrDataUrl)}" alt="QR Verifikasi Dokumen" class="qr-img" />
        <div class="qr-meta">
          <div class="qr-title">VERIFIKASI DIGITAL</div>
          <div class="qr-line">No: ${escapeHtml(docNo)}</div>
          ${qrPayload.docHash ? `<div class="qr-line">${escapeHtml(qrPayload.docHash)}</div>` : ''}
          <div class="qr-line">Pindai QR untuk cek keaslian dokumen</div>
        </div>
      </div>`
    : `
      <div class="qr-offline-box">
        <div class="qr-title">IDENTITAS DOKUMEN</div>
        <div class="qr-line">No: ${escapeHtml(docNo)}</div>
        <div class="qr-line">${isFinal ? 'Dokumen disahkan; verifikasi QR tersedia saat daring.' : 'Draf belum diterbitkan QR verifikasi resmi.'}</div>
      </div>`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(minute.title)} — Risalah Rapat Sekolah</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 14mm 16mm 14mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Times New Roman', Times, serif;
      font-size: 11pt;
      line-height: 1.45;
      color: #0f172a;
      background: #ffffff;
    }
    .page-wrap {
      max-width: 182mm;
      margin: 0 auto;
    }
    .kop-header {
      border-bottom: 3px double #0f172a;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .kop-banner {
      width: 100%;
      max-height: 92px;
      object-fit: contain;
      display: block;
      margin: 0 auto 6px auto;
    }
    .kop-grid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .kop-logo {
      width: 52px;
      height: 52px;
      object-fit: contain;
    }
    .kop-text {
      text-align: center;
      flex: 1;
    }
    .kop-title {
      font-size: 12pt;
      font-weight: bold;
      letter-spacing: 0.4px;
      margin: 0;
    }
    .kop-sub {
      font-size: 9.5pt;
      color: #334155;
      margin: 2px 0 0 0;
    }
    .doc-heading {
      text-align: center;
      margin: 10px 0 14px 0;
    }
    .doc-heading h1 {
      font-size: 13pt;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.6px;
    }
    .doc-heading .doc-no {
      font-size: 10pt;
      color: #334155;
      margin-top: 2px;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 10pt;
    }
    .meta-table td {
      padding: 4px 6px;
      vertical-align: top;
      border: 1px solid #cbd5e1;
    }
    .meta-label {
      width: 24%;
      font-weight: bold;
      background: #f8fafc;
    }
    .section-title {
      font-size: 10.5pt;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      margin: 12px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #94a3b8;
      page-break-after: avoid;
      break-after: avoid;
    }
    .summary-box {
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 9px 11px;
      font-size: 10.5pt;
      text-align: justify;
      white-space: pre-wrap;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10pt;
      margin-top: 4px;
    }
    table.data-table thead {
      display: table-header-group;
    }
    table.data-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    table.data-table th,
    table.data-table td {
      border: 1px solid #94a3b8;
      padding: 5px 7px;
      vertical-align: top;
      text-align: left;
      overflow-wrap: anywhere;
    }
    table.data-table th {
      background: #f1f5f9;
      font-weight: bold;
    }
    .num-col {
      width: 34px;
      text-align: center !important;
    }
    .status-col {
      width: 92px;
      text-align: center !important;
      font-weight: bold;
    }
    .muted-cell {
      text-align: center !important;
      color: #64748b;
      font-style: italic;
    }
    .notes-box {
      margin-top: 6px;
      padding: 8px 10px;
      border: 1px dashed #94a3b8;
      font-size: 10pt;
      white-space: pre-wrap;
    }
    .signature-footer {
      margin-top: 22px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sig-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
    }
    .sig-col {
      display: table-cell;
      vertical-align: top;
      width: 38%;
      font-size: 10pt;
    }
    .sig-center {
      display: table-cell;
      vertical-align: middle;
      width: 24%;
      padding: 0 6px;
    }
    .sig-space {
      height: 54px;
    }
    .sig-name {
      font-weight: bold;
      text-decoration: underline;
    }
    .qr-box {
      border: 1px solid #cbd5e1;
      padding: 6px;
      text-align: center;
      font-size: 7.5pt;
      line-height: 1.3;
    }
    .qr-offline-box {
      border: 1px dashed #94a3b8;
      padding: 8px;
      text-align: center;
      font-size: 8pt;
      line-height: 1.35;
      color: #475569;
    }
    .qr-img {
      width: 72px;
      height: 72px;
      display: block;
      margin: 0 auto 4px auto;
    }
    .qr-title {
      font-weight: bold;
      color: #0D5C46;
      margin-bottom: 2px;
    }
    .qr-line {
      word-break: break-all;
    }
    .audit-stamp {
      margin-top: 10px;
      font-size: 8.5pt;
      color: #475569;
      text-align: right;
    }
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
          <div class="kop-sub">${escapeHtml(branding.address)} | Dokumen Risalah Resmi Sekolah</div>
        </div>
        <img src="${escapeHtml(smaLogoUrl)}" alt="Logo SMA Terpadu As Salaam" class="kop-logo" />
      </div>
    </header>

    <section class="doc-heading">
      <h1>Risalah &amp; Notulen Rapat Resmi</h1>
      <div class="doc-no">Nomor: ${escapeHtml(docNo)} | Status: ${escapeHtml(statusLabel)}</div>
    </section>

    <table class="meta-table">
      <tr>
        <td class="meta-label">Topik / Agenda</td>
        <td colspan="3"><strong>${escapeHtml(minute.title)}</strong></td>
      </tr>
      <tr>
        <td class="meta-label">Hari / Tanggal</td>
        <td>${escapeHtml(formatMeetingDateWib(minute.date))}</td>
        <td class="meta-label">Waktu (WIB)</td>
        <td>${escapeHtml(minute.startTime)} - ${escapeHtml(minute.endTime)} WIB</td>
      </tr>
      <tr>
        <td class="meta-label">Tempat Rapat</td>
        <td>${escapeHtml(minute.location)}</td>
        <td class="meta-label">Kategori</td>
        <td>${escapeHtml(typeLabel)}</td>
      </tr>
      <tr>
        <td class="meta-label">Pimpinan Rapat</td>
        <td>${escapeHtml(minute.leaderName)}</td>
        <td class="meta-label">Notulis</td>
        <td>${escapeHtml(minute.secretaryName)}</td>
      </tr>
      <tr>
        <td class="meta-label">Sifat Dokumen</td>
        <td colspan="3">${escapeHtml(sensitivityLabel)}</td>
      </tr>
    </table>

    <div class="section-title">I. Ringkasan Eksekutif</div>
    <div class="summary-box">${escapeHtml(f.executiveSummary || '-')}</div>

    <div class="section-title">II. Pokok Agenda Pembahasan</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="num-col">No</th>
          <th>Pokok Pembahasan</th>
        </tr>
      </thead>
      <tbody>${agendaRowsHtml}</tbody>
    </table>

    <div class="section-title">III. Keputusan Resmi Rapat</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="num-col">No</th>
          <th>Butir Keputusan</th>
        </tr>
      </thead>
      <tbody>${decisionsHtml}</tbody>
    </table>

    <div class="section-title">IV. Rencana Tindak Lanjut &amp; Penanggung Jawab (PIC)</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="num-col">No</th>
          <th>Uraian Tugas</th>
          <th>Penanggung Jawab</th>
          <th>Target Waktu</th>
          <th class="status-col">Status</th>
        </tr>
      </thead>
      <tbody>${actionItemsHtml}</tbody>
    </table>

    ${
      f.additionalNotes
        ? `<div class="section-title">V. Catatan Tambahan</div><div class="notes-box">${escapeHtml(f.additionalNotes)}</div>`
        : ''
    }

    <div class="section-title">${f.additionalNotes ? 'VI' : 'V'}. Daftar Hadir Peserta Rapat</div>
    <table class="data-table">
      <thead>
        <tr>
          <th class="num-col">No</th>
          <th>Nama Peserta</th>
          <th>Jabatan / Peran</th>
          <th class="status-col">Kehadiran</th>
        </tr>
      </thead>
      <tbody>${attendeesHtml}</tbody>
    </table>

    <footer class="signature-footer">
      <div class="sig-grid">
        <div class="sig-col">
          <div>Mengetahui / Mengesahkan,</div>
          <div>Pimpinan Rapat</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml(minute.leaderName)}</div>
        </div>

        <div class="sig-center">
          ${qrBlockHtml}
        </div>

        <div class="sig-col" style="text-align: right;">
          <div>Ciampea, ${escapeHtml(formatMeetingDateWib(minute.date))}</div>
          <div>Notulis Rapat,</div>
          <div class="sig-space"></div>
          <div class="sig-name">${escapeHtml(minute.secretaryName)}</div>
        </div>
      </div>
      <div class="audit-stamp">
        Dicetak dari Smart Absensi Guru (${escapeHtml(formatMeetingDateTimeWib(minute.updatedAt || new Date()))}) | Revisi v${escapeHtml(minute.version || 1)}
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export interface IssuedMeetingDocToken {
  docNo: string;
  type: string;
  month: string;
  year: string;
  school?: string;
  signatory?: string;
  iat: string;
  sig: string;
  docHash?: string;
}

/**
 * Generates an official QR verification token if FINAL/PUBLISHED and opens an A4 print window.
 * Degrades cleanly if offline or if popup blocker prevents window.open.
 */
export async function exportMeetingMinuteToPrintWindow(
  minute: MeetingMinute,
  issueTokenFn?: (minuteId: string) => Promise<IssuedMeetingDocToken | null>
): Promise<{ opened: boolean; usedQrVerification: boolean }> {
  let qrPayload: MeetingMinutePrintQrPayload | null = null;
  const isFinal = isMinuteFinalStatus(minute.status);

  if (isFinal) {
    let tokenData: IssuedMeetingDocToken | null =
      minute.docNo && minute.docVerifySig && minute.docVerifyIat
        ? {
            docNo: minute.docNo,
            type: 'NOTULEN_RAPAT',
            month: String(minute.date || '2026-01').split('-')[1] || '01',
            year: String(minute.date || '2026-01').split('-')[0] || '2026',
            school: 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
            signatory: minute.leaderName || 'Kepala Sekolah',
            iat: minute.docVerifyIat,
            sig: minute.docVerifySig,
          }
        : null;

    if (!tokenData && issueTokenFn) {
      try {
        tokenData = await issueTokenFn(minute.id);
      } catch {
        tokenData = null;
      }
    }

    if (tokenData) {
      const verifyUrl = buildVerifyDocumentUrl(resolveReportBaseUrl(), {
        docNo: tokenData.docNo,
        type: tokenData.type || 'NOTULEN_RAPAT',
        month: tokenData.month,
        year: tokenData.year,
        school: tokenData.school || 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
        signatory: tokenData.signatory || minute.leaderName || 'Kepala Sekolah',
        iat: tokenData.iat,
        sig: tokenData.sig,
      });

      try {
        const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
          errorCorrectionLevel: 'M',
          margin: 1,
          width: 192,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        qrPayload = {
          verifyUrl,
          qrDataUrl,
          docNo: tokenData.docNo,
          docHash: tokenData.docHash,
        };
      } catch {
        qrPayload = {
          verifyUrl,
          docNo: tokenData.docNo,
        };
      }
    }
  }

  const html = buildMeetingMinutePrintHtml(minute, qrPayload);
  const win = openHtmlBlobPrintWindow(html, { autoPrint: true });
  return {
    opened: Boolean(win),
    usedQrVerification: Boolean(qrPayload?.qrDataUrl),
  };
}
