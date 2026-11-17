import { Capacitor, registerPlugin } from '@capacitor/core';
import { jsPDF } from 'jspdf';

const FileDownload = registerPlugin('FileDownload');

const colors = {
  navy: [15, 23, 42],
  navyCard: [30, 41, 69],
  teal: [45, 212, 191],
  cyan: [34, 211, 238],
  green: [16, 185, 129],
  red: [244, 63, 94],
  blue: [59, 130, 246],
  text: [30, 41, 59],
  muted: [100, 116, 139],
  border: [226, 232, 240],
  page: [248, 250, 252],
  white: [255, 255, 255]
};

const toBase64 = value => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const formatCurrency = amount => {
  const value = Math.round(Number(amount) || 0);
  return `${value < 0 ? '-' : ''}Rp ${Math.abs(value).toLocaleString('id-ID')}`;
};
const formatDate = value => new Date(`${value}T12:00:00`)
  .toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const formatShortDate = value => new Date(`${value}T12:00:00`)
  .toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

function drawPageBackground(pdf) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  pdf.setFillColor(...colors.page);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');
}

function drawPageHeader(pdf, report, pageNumber, title) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  drawPageBackground(pdf);
  pdf.setFillColor(...colors.navy);
  pdf.roundedRect(14, 12, pageWidth - 28, 24, 4, 4, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(...colors.white);
  pdf.text(title, 20, 22);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(203, 213, 225);
  pdf.text(`${formatDate(report.startDate)} - ${formatDate(report.endDate)}`, 20, 30);
  pdf.text(`Halaman ${pageNumber}`, pageWidth - 20, 22, { align: 'right' });
}

function drawSummaryHeader(pdf, report) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  drawPageBackground(pdf);
  pdf.setFillColor(...colors.navy);
  pdf.roundedRect(14, 12, pageWidth - 28, 70, 5, 5, 'F');
  pdf.setFillColor(...colors.teal);
  pdf.roundedRect(20, 21, 14, 2, 1, 1, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.setTextColor(...colors.white);
  pdf.text('Laporan Keuangan KasKu', 20, 34);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(203, 213, 225);
  pdf.text('Ringkasan kondisi keuangan', 20, 40);

  pdf.setFillColor(...colors.white);
  pdf.roundedRect(pageWidth - 53, 18, 33, 17, 3, 3, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(...colors.navy);
  pdf.text('KasKu', pageWidth - 36.5, 28, { align: 'center' });

  const metrics = [
    { label: 'PEMASUKAN', amount: report.income, color: colors.cyan },
    { label: 'PENGELUARAN', amount: report.expense, color: colors.red },
    { label: 'SELISIH', amount: report.net, color: colors.teal }
  ];
  metrics.forEach((metric, index) => {
    const x = 20 + index * 56;
    pdf.setFillColor(...colors.navyCard);
    pdf.roundedRect(x, 45, 52, 21, 3, 3, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(203, 213, 225);
    pdf.text(metric.label, x + 4, 51);
    pdf.setFontSize(9);
    pdf.setTextColor(...metric.color);
    pdf.text(formatCurrency(metric.amount), x + 4, 60);
  });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text('PERIODE', 20, 73);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...colors.white);
  pdf.text(`${formatDate(report.startDate)} - ${formatDate(report.endDate)}`, 20, 78);
}

function drawBreakdownCard(pdf, x, y, width, title, items, color) {
  pdf.setFillColor(...colors.white);
  pdf.setDrawColor(...colors.border);
  pdf.roundedRect(x, y, width, 64, 4, 4, 'FD');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...colors.text);
  pdf.text(title.toUpperCase(), x + 5, y + 9);

  if (!items.length) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(...colors.muted);
    pdf.text('Belum ada data pada periode ini.', x + 5, y + 24);
    return;
  }

  const maxAmount = Math.max(...items.map(item => item.amount), 1);
  items.slice(0, 4).forEach((item, index) => {
    const rowY = y + 18 + index * 10;
    const name = pdf.splitTextToSize(String(item.name), width - 36)[0];
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(...colors.text);
    pdf.text(name, x + 5, rowY);
    pdf.setTextColor(...colors.muted);
    pdf.text(formatCurrency(item.amount), x + width - 5, rowY, { align: 'right' });
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(x + 5, rowY + 2, width - 10, 1.5, 0.7, 0.7, 'F');
    if (item.amount > 0) {
      pdf.setFillColor(...color);
      pdf.roundedRect(
        x + 5,
        rowY + 2,
        Math.max(1.5, (width - 10) * item.amount / maxAmount),
        1.5,
        0.7,
        0.7,
        'F'
      );
    }
  });
}

function drawCategoryTableHeader(pdf, y) {
  pdf.setFillColor(...colors.navy);
  pdf.rect(14, y, 182, 8, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.setTextColor(...colors.white);
  pdf.text('KATEGORI', 18, y + 5.3);
  pdf.text('TRANSAKSI', 115, y + 5.3, { align: 'center' });
  pdf.text('PERSEN', 147, y + 5.3, { align: 'center' });
  pdf.text('TOTAL', 192, y + 5.3, { align: 'right' });
  return y + 8;
}

function drawTransactionTableHeader(pdf, y) {
  pdf.setFillColor(...colors.navy);
  pdf.rect(14, y, 182, 8, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(...colors.white);
  pdf.text('TANGGAL', 17, y + 5.3);
  pdf.text('KETERANGAN', 42, y + 5.3);
  pdf.text('AKUN', 112, y + 5.3);
  pdf.text('JENIS', 147, y + 5.3);
  pdf.text('NOMINAL', 193, y + 5.3, { align: 'right' });
  return y + 8;
}

window.KasKuReportExport = {
  async export(report) {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const categoryItems = report.categoryBreakdown || report.breakdown || [];
    const accountItems = report.accountBreakdown || [];
    drawSummaryHeader(pdf, report);
    drawBreakdownCard(pdf, 14, 88, 88, 'Pengeluaran per kategori', categoryItems, colors.blue);
    drawBreakdownCard(pdf, 108, 88, 88, 'Pengeluaran per akun', accountItems, colors.teal);

    let y = 163;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(...colors.text);
    pdf.text('Rincian pengeluaran per kategori', 14, y);
    y += 5;
    const drawCategoryHeader = () => {
      y = drawCategoryTableHeader(pdf, y);
    };
    drawCategoryHeader();
    const categoryRows = report.categoryBreakdown || [];
    if (!categoryRows.length) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(...colors.muted);
      pdf.text('Belum ada pengeluaran pada periode ini.', 18, y + 6);
      y += 14;
    }
    categoryRows.forEach((item, index) => {
      if (y + 8 > pageHeight - 14) {
        pdf.addPage();
        drawPageHeader(pdf, report, pdf.internal.getNumberOfPages(), 'Ringkasan laporan');
        y = 44;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(...colors.text);
        pdf.text('Rincian pengeluaran per kategori', 14, y);
        y += 5;
        drawCategoryHeader();
      }
      pdf.setFillColor(...(index % 2 ? colors.page : colors.white));
      pdf.rect(14, y, 182, 8, 'F');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...colors.text);
      pdf.text(pdf.splitTextToSize(String(item.name), 85)[0], 18, y + 5.3);
      pdf.text(`${item.count || 0}x`, 115, y + 5.3, { align: 'center' });
      pdf.text(`${item.percent || 0}%`, 147, y + 5.3, { align: 'center' });
      pdf.setFont('helvetica', 'bold');
      pdf.text(formatCurrency(item.amount), 192, y + 5.3, { align: 'right' });
      y += 8;
    });

    const transactions = report.transactions || [];
    if (transactions.length) {
      pdf.addPage();
      const drawTransactionsHeader = () => {
        drawPageHeader(pdf, report, pdf.internal.getNumberOfPages(), 'Riwayat transaksi');
        let tableY = 43;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(...colors.text);
        pdf.text('Transaksi pada periode laporan', 14, tableY);
        tableY += 5;
        tableY = drawTransactionTableHeader(pdf, tableY);
        return tableY;
      };
      y = drawTransactionsHeader();
      transactions.forEach((transaction, index) => {
        const description = [
          transaction.merchant,
          transaction.category,
          transaction.note
        ].filter(Boolean).join(' - ');
        const descriptionLines = pdf.splitTextToSize(String(description), 66);
        const accountLines = pdf.splitTextToSize(String(transaction.account || ''), 31);
        const rowHeight = Math.max(8, Math.max(descriptionLines.length, accountLines.length) * 4 + 3);
        if (y + rowHeight > pageHeight - 12) {
          pdf.addPage();
          y = drawTransactionsHeader();
        }
        pdf.setFillColor(...(index % 2 ? colors.page : colors.white));
        pdf.rect(14, y, 182, rowHeight, 'F');
        pdf.setDrawColor(...colors.border);
        pdf.line(14, y + rowHeight, 196, y + rowHeight);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.5);
        pdf.setTextColor(...colors.text);
        pdf.text(formatShortDate(transaction.date), 17, y + 5);
        pdf.setFontSize(7);
        pdf.text(descriptionLines, 42, y + 4.5);
        pdf.setFontSize(6.5);
        pdf.text(accountLines, 112, y + 5);
        const isIncome = transaction.type === 'income';
        pdf.setTextColor(...(isIncome ? colors.green : colors.red));
        pdf.text(isIncome ? 'Pemasukan' : 'Pengeluaran', 147, y + 5);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7);
        pdf.text(
          `${isIncome ? '+' : '-'}${formatCurrency(transaction.amount)}`,
          193,
          y + 5,
          { align: 'right' }
        );
        y += rowHeight;
      });
    }

    const filename = `KasKu-Laporan-${report.startDate}-${report.endDate}.pdf`;
    if (Capacitor.isNativePlatform()) {
      const data = pdf.output('datauristring').split(',')[1];
      const saved = await FileDownload.save({ filename, data, mimeType: 'application/pdf' });
      const savedName = saved.filename || filename;
      return {
        location: 'download',
        filename: savedName,
        displayPath: saved.displayPath || `Download/${savedName}`
      };
    }

    pdf.save(filename);
    return { location: 'browser', filename };
  },

  async exportCsv(transactions, filename) {
    const header = ['Tanggal', 'Jenis', 'Nominal', 'Kategori', 'Sub Kategori', 'Merchant', 'Akun', 'Catatan'];
    const rows = (transactions || []).map(tx => [
      tx.date, tx.type, tx.amount, tx.category, tx.sub || '', tx.merchant, tx.account, tx.note || ''
    ]);
    const csv = [header, ...rows].map(row =>
      row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
    ).join('\r\n');
    const name = filename || `kasku-transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
    if (Capacitor.isNativePlatform()) {
      const data = toBase64(`\uFEFF${csv}`);
      const saved = await FileDownload.save({ filename: name, data, mimeType: 'text/csv' });
      const savedName = saved.filename || name;
      return {
        location: 'download',
        filename: savedName,
        displayPath: saved.displayPath || `Download/${savedName}`
      };
    }
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
    return { location: 'browser', filename: name };
  }
};
