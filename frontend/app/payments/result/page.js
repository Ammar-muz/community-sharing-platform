'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { jsPDF } from 'jspdf';

const money = minor => `LKR ${(minor / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function PaymentResultContent() {
  const searchParams = useSearchParams();
  const order = searchParams.get('order');
  const cancelled = searchParams.get('cancelled') === '1';
  const [payment, setPayment] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!order) return;
    let active = true;
    let timer;
    let attempts = 0;
    const refresh = async () => {
      try {
        const token = localStorage.getItem('token');
        const paymentRes = await fetch(`/api/payments/${encodeURIComponent(order)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const paymentData = await paymentRes.json();
        if (!paymentRes.ok) throw new Error(paymentData.msg || 'Unable to verify payment status.');
        const summaryRes = await fetch(`/api/payments/bookings/${encodeURIComponent(paymentData.bookingId)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const summaryData = summaryRes.ok ? await summaryRes.json() : null;
        if (!active) return;
        setPayment(paymentData);
        setSummary(summaryData);
        if (paymentData.status === 'successful') setError('');
        if ((paymentData.status === 'pending' || (paymentData.status === 'successful' && !summaryData)) &&
            attempts++ < 30) {
          timer = setTimeout(refresh, 3000);
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    };
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [order, searchParams]);

  const bookingSummary = summary?.booking;
  const successful = payment?.status === 'successful';
  const isDemo = payment?.provider === 'mock';

  const downloadDemoSummary = () => {
    if (!payment || !bookingSummary) return;

    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const left = 18;
      const right = pageWidth - left;
      let y = 55;

      doc.setFillColor(10, 22, 40);
      doc.rect(0, 0, pageWidth, 43, 'F');
      doc.setTextColor(165, 214, 167);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('DEMO TRANSACTION', left, 16);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(20);
      doc.text('Demo payment successful', left, 29);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);

      const addSection = (title, rows) => {
        if (y > pageHeight - 28) {
          doc.addPage();
          y = 20;
        }
        doc.setTextColor(35, 91, 135);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(title, left, y);
        y += 7;
        doc.setFontSize(9);

        rows.forEach(([label, value]) => {
          const labelLines = doc.splitTextToSize(label, 55);
          const valueLines = doc.splitTextToSize(String(value), right - left - 65);
          const rowHeight = Math.max(labelLines.length, valueLines.length) * 4.5 + 4;
          if (y + rowHeight > pageHeight - 18) {
            doc.addPage();
            y = 20;
          }
          doc.setDrawColor(220, 226, 232);
          doc.line(left, y + rowHeight, right, y + rowHeight);
          doc.setTextColor(95, 105, 115);
          doc.setFont('helvetica', 'normal');
          doc.text(labelLines, left, y + 3.5);
          doc.setTextColor(25, 30, 35);
          doc.text(valueLines, left + 65, y + 3.5);
          y += rowHeight;
        });
        y += 7;
      };

      addSection('Payment details', [
        ['Order reference', payment.merchantOrderId],
        ['Purpose', payment.purpose.replaceAll('_', ' ')],
        ['Payment amount', money(payment.amountMinor)]
      ]);
      addSection('Transaction details', [
        ['Demo transaction reference', payment.providerTransactionRef || 'Verified'],
        ['Paid at', payment.paidAt ? new Date(payment.paidAt).toLocaleString() : 'Confirmed']
      ]);
      addSection('Booking summary', [
        ['Listing', bookingSummary.item?.title || 'Rental listing'],
        ['Rental dates', `${new Date(bookingSummary.startDate).toLocaleDateString()} - ${new Date(bookingSummary.endDate).toLocaleDateString()}`],
        ['Chargeable days', bookingSummary.chargeableDays],
        ['Daily rental price', money(bookingSummary.dailyPriceMinor)],
        ['Total rental amount', money(bookingSummary.totalAmountMinor)],
        ['Amount paid to date', money(bookingSummary.amountPaidMinor)],
        ['Remaining booking balance', bookingSummary.remainingBalanceMinor != null ? money(bookingSummary.remainingBalanceMinor) : 'Refreshing...']
      ]);

      const disclaimer = 'Demo transaction only. No real money was charged. This summary is not a payment receipt.';
      const disclaimerLines = doc.splitTextToSize(disclaimer, right - left);
      if (y + disclaimerLines.length * 5 + 8 > pageHeight - 18) {
        doc.addPage();
        y = 20;
      }
      doc.setFillColor(255, 248, 225);
      doc.roundedRect(left, y, right - left, disclaimerLines.length * 5 + 8, 2, 2, 'F');
      doc.setTextColor(100, 75, 0);
      doc.setFontSize(9);
      doc.text(disclaimerLines, left + 4, y + 6);

      const fileReference = String(payment.merchantOrderId || 'demo-transaction').replace(/[^a-zA-Z0-9_-]/g, '-');
      const pdfBlob = doc.output('blob');
      const downloadUrl = URL.createObjectURL(pdfBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = downloadUrl;
      downloadLink.download = `${fileReference}-summary.pdf`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (err) {
      setError(`Unable to download the demo summary: ${err.message}`);
    }
  };

  return (
    <main className="payment-result-page">
      <section className="payment-result-card">
        <header className="payment-result-header">
          {payment && <p className={`payment-status ${successful ? 'is-success' : ''}`}>{isDemo ? 'DEMO TRANSACTION' : payment.status.toUpperCase()}</p>}
          <h1>{successful ? isDemo ? 'Demo payment successful' : 'Payment confirmed' : payment?.status === 'pending' ? 'Payment processing' : payment ? `Payment ${payment.status}` : 'Checking payment status'}</h1>
        </header>
        {cancelled && payment?.status === 'pending' && <p>The checkout was cancelled or closed. Confirmation depends on the provider notification; refresh while it is processing.</p>}
        {error && <p role="alert" style={{color: '#ef9a9a'}}>{error}</p>}
        {!order && <p role="alert">Payment reference is missing.</p>}
        {!payment && !error && order && <p>Waiting for verified status from PayHere…</p>}
        {payment && (
          <>
            <section className="payment-detail-section">
              <h2>Payment details</h2>
              <dl className="payment-detail-list">
                <div><dt>Order reference</dt><dd>{payment.merchantOrderId}</dd></div>
                <div><dt>Purpose</dt><dd>{payment.purpose.replaceAll('_', ' ')}</dd></div>
                <div className="payment-amount"><dt>Payment amount</dt><dd>{money(payment.amountMinor)}</dd></div>
              </dl>
            </section>
            {successful && (
              <>
                <section className="payment-detail-section">
                  <h2>Transaction details</h2>
                  <dl className="payment-detail-list">
                    <div><dt>{isDemo ? 'Demo transaction reference' : 'Provider transaction'}</dt><dd>{payment.providerTransactionRef || 'Verified'}</dd></div>
                    <div><dt>Paid at</dt><dd>{payment.paidAt ? new Date(payment.paidAt).toLocaleString() : 'Confirmed'}</dd></div>
                  </dl>
                </section>
                {bookingSummary && (
                  <section className="payment-detail-section">
                    <h2>Booking summary</h2>
                    <dl className="payment-detail-list">
                      <div><dt>Listing</dt><dd>{bookingSummary.item?.title || 'Rental listing'}</dd></div>
                      <div><dt>Rental dates</dt><dd>{new Date(bookingSummary.startDate).toLocaleDateString()} – {new Date(bookingSummary.endDate).toLocaleDateString()}</dd></div>
                      <div><dt>Chargeable days</dt><dd>{bookingSummary.chargeableDays}</dd></div>
                      <div><dt>Daily rental price</dt><dd>{money(bookingSummary.dailyPriceMinor)}</dd></div>
                      <div><dt>Total rental amount</dt><dd>{money(bookingSummary.totalAmountMinor)}</dd></div>
                      <div><dt>Amount paid to date</dt><dd>{money(bookingSummary.amountPaidMinor)}</dd></div>
                      <div className="payment-balance"><dt>Remaining booking balance</dt><dd>{bookingSummary.remainingBalanceMinor != null ? money(bookingSummary.remainingBalanceMinor) : 'Refreshing…'}</dd></div>
                    </dl>
                  </section>
                )}
                {!bookingSummary && <section className="payment-detail-section"><dl className="payment-detail-list"><div className="payment-balance"><dt>Remaining booking balance</dt><dd>Refreshing…</dd></div></dl></section>}
                <p className="payment-disclaimer">{isDemo
                  ? 'Demo transaction only. No real money was charged. This summary is not a payment receipt.'
                  : 'This confirms the payment received. It is not a tax invoice.'}</p>
                <div className="payment-actions">
                  {isDemo && bookingSummary && <button className="payment-download-button" onClick={downloadDemoSummary}>Download demo summary (PDF)</button>}
                  <button className="payment-print-button" onClick={() => window.print()}>{isDemo ? 'Print demo summary' : 'Print receipt'}</button>
                </div>
              </>
            )}
            {payment.status === 'pending' && <p>We have not received verified confirmation yet. This page refreshes automatically; a redirect is not proof of payment.</p>}
            {['failed', 'cancelled', 'expired'].includes(payment.status) && <p>You can retry this payment from My Bookings. No successful payment was recorded for this attempt.</p>}
          </>
        )}
        <p className="payment-return-link"><Link href="/bookings">Return to My Bookings</Link></p>
      </section>
      <style jsx global>{`
        .payment-result-page {
          min-height: 100vh;
          padding: 32px 16px;
          background: linear-gradient(135deg, #0a1628, #0d2137);
          color: white;
        }
        .payment-result-card {
          max-width: 720px;
          margin: 40px auto;
          padding: 32px;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(100,181,246,0.2);
          border-radius: 18px;
        }
        .payment-result-header { margin-bottom: 28px; }
        .payment-result-header h1 { margin: 8px 0 0; font-size: 30px; }
        .payment-status {
          display: inline-block;
          margin: 0;
          padding: 6px 10px;
          border: 1px solid rgba(255,255,255,0.2);
          border-radius: 999px;
          color: #c5d3df;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.06em;
        }
        .payment-status.is-success { color: #a5d6a7; border-color: rgba(165,214,167,0.45); }
        .payment-detail-section { margin: 20px 0; }
        .payment-detail-section h2 { margin: 0 0 10px; font-size: 16px; color: #90caf9; }
        .payment-detail-list {
          margin: 0;
          padding: 4px 16px;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 10px;
          background: rgba(0,0,0,0.12);
        }
        .payment-detail-list > div {
          display: flex;
          justify-content: space-between;
          gap: 20px;
          padding: 11px 0;
          border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .payment-detail-list > div:last-child { border-bottom: 0; }
        .payment-detail-list dt { color: #b0bec5; }
        .payment-detail-list dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
        .payment-detail-list .payment-amount dd,
        .payment-detail-list .payment-balance dd { font-size: 18px; font-weight: 700; }
        .payment-detail-list .payment-balance { color: #a5d6a7; }
        .payment-disclaimer {
          margin: 24px 0 16px;
          padding: 12px 14px;
          border-left: 3px solid #ffca28;
          background: rgba(255,202,40,0.08);
          color: #ffe082;
          font-size: 14px;
        }
        .payment-print-button {
          padding: 11px 18px;
          border: 0;
          border-radius: 8px;
          background: #64b5f6;
          color: #0a1628;
          font-weight: 700;
          cursor: pointer;
        }
        .payment-actions { display: flex; flex-wrap: wrap; gap: 10px; }
        .payment-download-button {
          padding: 11px 18px;
          border: 1px solid #64b5f6;
          border-radius: 8px;
          background: transparent;
          color: #90caf9;
          font-weight: 700;
          cursor: pointer;
        }
        .payment-return-link { margin-top: 24px; }
        .payment-return-link a { color: #64b5f6; }
        @media (max-width: 520px) {
          .payment-result-card { margin: 12px auto; padding: 22px 16px; }
          .payment-result-header h1 { font-size: 25px; }
          .payment-detail-list > div { flex-direction: column; gap: 4px; }
          .payment-detail-list dd { text-align: left; }
        }
        @media print {
          @page { margin: 18mm; }
          body { background: white !important; }
          .payment-result-page { min-height: 0; padding: 0; background: white !important; color: #111 !important; }
          .payment-result-card {
            max-width: none;
            margin: 0;
            padding: 0;
            border: 0;
            border-radius: 0;
            background: white !important;
            color: #111 !important;
          }
          .payment-result-card * { color: #111 !important; }
          .payment-status { border-color: #777; }
          .payment-detail-section { break-inside: avoid; }
          .payment-detail-section h2 { border-bottom: 1px solid #bbb; }
          .payment-detail-list { padding: 0 10px; border-color: #bbb; background: white; }
          .payment-detail-list > div { border-color: #ddd; }
          .payment-disclaimer { border: 1px solid #888; background: white; }
          .payment-actions, .payment-return-link { display: none !important; }
        }
      `}</style>
    </main>
  );
}

export default function PaymentResult() {
  return (
    <Suspense fallback={<main style={{minHeight: '100vh', padding: '32px', background: '#0a1628', color: 'white'}}>Loading payment status…</main>}>
      <PaymentResultContent />
    </Suspense>
  );
}
