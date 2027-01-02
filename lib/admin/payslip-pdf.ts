'use client';

import { formatMonthLabel } from '@/lib/admin/consolidated-report';
import {
    PAYMENT_METHOD_LABELS,
    recordMonthKey,
    type SharedPayrollRecord,
} from '@/lib/admin/payroll';

function typeLabel(type: SharedPayrollRecord['type']): string {
    if (type === 'advance') return 'ADVANCE';
    if (type === 'bonus') return 'BONUS';
    return 'SALARY';
}

/**
 * Generates and downloads a plum-styled PDF payslip matching both admin and employee views.
 * Dynamically imports jspdf / jspdf-autotable on click to keep initial bundles light.
 */
export async function downloadPayslipPdf(rec: SharedPayrollRecord, history: readonly SharedPayrollRecord[]) {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
    ]);

    const generate = (imgElement: HTMLImageElement | null) => {
        const doc = new jsPDF();
        const periodKey = recordMonthKey(rec);
        const periodLabel = periodKey ? formatMonthLabel(periodKey) : 'Pay period';
        const accent: [number, number, number] = [112, 72, 88]; // #704858 plum
        const ink: [number, number, number] = [37, 41, 35]; // #252923
        const muted: [number, number, number] = [104, 112, 100]; // #687064

        if (imgElement) {
            doc.addImage(imgElement, 'PNG', 96, 14, 18, 18);
        }

        doc.setFontSize(18);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...ink);
        doc.text('THE MAKEUP STORE', 105, imgElement ? 40 : 24, { align: 'center' });

        doc.setFontSize(9.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...muted);
        doc.text(`Official Payslip & Settlement Record · ${periodLabel}`, 105, imgElement ? 46 : 30, { align: 'center' });

        const samePeriodPaid = history
            .filter((h) => h.employee_id === rec.employee_id && recordMonthKey(h) === periodKey && h.type !== 'bonus')
            .reduce((sum, h) => sum + Number(h.net_pay ?? 0), 0);

        const grossPay = Math.round(rec.gross_pay ?? 0);
        const overtimePay = Math.round(rec.overtime_pay ?? 0);
        const bonusPay = Math.round(rec.bonus_pay ?? 0);
        const deductions = Math.round(rec.deductions ?? 0);
        const netPay = Math.round(rec.net_pay ?? 0);
        const outstanding = rec.type === 'salary' ? Math.max(0, grossPay - samePeriodPaid) : 0;

        const body: Array<[string, string]> = [
            ['Employee Name', rec.profiles?.full_name || 'N/A'],
            ['Pay Period', periodLabel],
            ['Entry Type', typeLabel(rec.type)],
        ];

        if (rec.payment_method) {
            body.push(['Payment Mode', PAYMENT_METHOD_LABELS[rec.payment_method] ?? rec.payment_method]);
        }
        if (rec.reference_id) {
            body.push(['Reference ID', rec.reference_id]);
        }

        body.push(
            ['Hours Recorded', rec.base_hours ? `${Number(rec.base_hours).toFixed(2)} hrs` : '—'],
            ['Gross Base Earnings', `INR ${grossPay.toLocaleString('en-IN')}`],
            ['Overtime Pay', `INR ${overtimePay.toLocaleString('en-IN')}`],
            ['Bonus', `INR ${bonusPay.toLocaleString('en-IN')}`],
            ['Deductions', deductions > 0 ? `- INR ${deductions.toLocaleString('en-IN')}` : 'INR 0'],
            ['NET PAID', `INR ${netPay.toLocaleString('en-IN')}`],
        );

        if (rec.type === 'salary') {
            body.push([
                'OUTSTANDING BALANCE',
                outstanding > 0 ? `INR ${outstanding.toLocaleString('en-IN')}` : 'FULLY SETTLED',
            ]);
        }

        if (rec.notes) {
            body.push(['Notes', rec.notes]);
        }

        const highlightStart = body.findIndex((row) => row[0] === 'NET PAID');

        autoTable(doc, {
            startY: imgElement ? 56 : 40,
            margin: { left: 24, right: 24 },
            head: [['Description', 'Details / Amount']],
            body,
            theme: 'grid',
            headStyles: { fillColor: accent, textColor: [255, 255, 255] },
            styles: { fontSize: 10, cellPadding: 5.5, textColor: ink },
            columnStyles: {
                0: { fontStyle: 'bold', cellWidth: 66 },
                1: { halign: 'right' },
            },
            didParseCell: (data) => {
                if (data.section === 'body' && highlightStart >= 0 && (data.row.index === highlightStart || (rec.type === 'salary' && data.row.index === highlightStart + 1))) {
                    data.cell.styles.fillColor = [248, 248, 247];
                    data.cell.styles.fontStyle = 'bold';
                }
            },
        });

        doc.setFontSize(8);
        doc.setTextColor(...muted);
        doc.text('This is a computer-generated payslip. No signature is required.', 105, 280, { align: 'center' });

        const safeName = (rec.profiles?.full_name || 'staff').replace(/[^a-zA-Z0-9_-]+/g, '_');
        doc.save(`Payslip_${safeName}_${periodKey || 'record'}.pdf`);
    };

    const img = new window.Image();
    img.src = '/icon-512x512.png';
    img.onload = () => generate(img);
    img.onerror = () => generate(null);
}
