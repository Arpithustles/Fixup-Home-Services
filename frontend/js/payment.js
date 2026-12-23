/**
 * Simulated QR checkout for completed service invoices.
 */

(function () {
  'use strict';

  const escapeHtml = value => String(value == null ? '' : value)
    .replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);

  const formatAmount = amount => `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

  document.addEventListener('DOMContentLoaded', async () => {
    const mount = document.getElementById('paymentPageContent');
    const session = window.FixupStore.getSession();
    const params = new URLSearchParams(window.location.search);
    const bookingId = params.get('bookingId');

    function showMessage(title, message, action) {
      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;">
          <h1 style="font-size:1.5rem;font-weight:800;margin-bottom:8px;">${escapeHtml(title)}</h1>
          <p style="color:var(--text-muted);">${escapeHtml(message)}</p>
          ${action || ''}
        </section>
      `;
    }

    if (!session || session.role !== 'CUSTOMER') {
      showMessage(
        'Customer sign-in required',
        'Sign in with the customer account that placed this booking to continue.',
        '<a class="btn-fixup btn-primary-fixup btn-sm" href="../pages/login.html">Go to sign in</a>'
      );
      return;
    }
    if (!bookingId) {
      showMessage('Booking not found', 'Open the payment page from one of your completed bookings.');
      return;
    }

    let booking = window.FixupStore.getBookingById(bookingId);
    try {
      if (!booking && window.FixupApi?.isAuthenticated()) {
        const remoteBookings = await window.FixupApi.getBookings();
        window.FixupStore.mergeRemoteBookings(remoteBookings);
        booking = window.FixupStore.getBookingById(bookingId);
      }
    } catch (error) {
      showMessage('Could not load your invoice', error.message);
      return;
    }

    if (!booking || booking.customerId !== session.userId) {
      showMessage('Booking not found', 'We could not find this booking in your account.');
      return;
    }
    if (booking.status !== 'completed') {
      showMessage('Payment not due yet', 'Payment becomes available after the provider generates the final bill.');
      return;
    }
    if (['paid', 'demo_paid'].includes(booking.paymentStatus)) {
      showMessage(
        'This service is already paid',
        `Payment reference: ${booking.paymentReference || 'Recorded'}`,
        '<a class="btn-fixup btn-primary-fixup btn-sm" href="bookings.html">View my bookings</a>'
      );
      return;
    }

    const items = booking.invoice?.items?.length
      ? booking.invoice.items
      : [{
        description: booking.serviceName,
        amount: Number(booking.quotedAmount ?? booking.totalAmount)
      }];
    const total = Number(booking.invoice?.total ?? booking.totalAmount);
    if (!Number.isFinite(total) || total <= 0) {
      showMessage('Invoice unavailable', 'The final bill amount is invalid. Contact Fixup support.');
      return;
    }

    function renderPaid(payment, updatedBooking) {
      if (updatedBooking) window.FixupStore.mergeRemoteBookings([updatedBooking]);
      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;text-align:center;">
          <div style="font-size:2.5rem;color:var(--success);margin-bottom:12px;"><i class="fa-solid fa-circle-check"></i></div>
          <span class="badge-fixup badge-success">DEMO PAYMENT COMPLETE</span>
          <h1 style="font-size:1.6rem;font-weight:800;margin:10px 0 8px;">Payment recorded</h1>
          <p style="color:var(--text-muted);">The demo checkout recorded a simulated payment for booking ${escapeHtml(booking.id)}. No money moved.</p>
          <p style="margin:14px 0 22px;"><strong>${formatAmount(payment.amount)}</strong> · Simulated · ${escapeHtml(payment.reference)}</p>
          <a class="btn-fixup btn-primary-fixup btn-sm" href="bookings.html">Back to my bookings</a>
        </section>
      `;
    }

    function renderDemoCheckout(paymentIntent) {
      if (!paymentIntent.qrCode || !paymentIntent.intentId || Number(paymentIntent.amount) !== total ||
          paymentIntent.demoOnly !== true) {
        showMessage('Demo checkout unavailable', 'The demo payment service returned an invalid request.');
        return;
      }

      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:18px;">
            <div>
              <span class="badge-fixup badge-primary"><i class="fa-solid fa-flask"></i> FIXUP DEMO CHECKOUT</span>
              <h1 style="font-size:1.6rem;font-weight:900;margin:10px 0 5px;">Review your final invoice</h1>
              <p style="color:var(--text-muted);">Free simulated checkout for demonstration only — no gateway account, UPI app, or real payment required.</p>
            </div>
            <div style="text-align:right;">
              <span style="font-size:.76rem;color:var(--text-muted);font-weight:700;">AMOUNT DUE</span>
              <div style="font-size:1.65rem;font-weight:900;color:var(--primary);">${formatAmount(total)}</div>
            </div>
          </div>

          <div style="background:var(--bg-surface-secondary);border-radius:var(--radius-md);padding:16px;margin-bottom:18px;">
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Booking</span><strong>${escapeHtml(booking.id)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Service</span><strong>${escapeHtml(booking.serviceName)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Professional</span><strong>${escapeHtml(booking.providerName || 'Fixup professional')}</strong>
            </div>
            ${items.map(item => `
              <div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-top:1px solid var(--border-color);">
                <span>${escapeHtml(item.description)}</span><strong>${formatAmount(item.amount)}</strong>
              </div>
            `).join('')}
            <div style="display:flex;justify-content:space-between;gap:12px;border-top:2px solid var(--border-color);padding-top:10px;margin-top:8px;font-size:1.08rem;">
              <strong>Final total</strong><strong>${formatAmount(total)}</strong>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;padding:20px;border:1px solid var(--border-color);border-radius:var(--radius-md);">
            <img src="${escapeHtml(paymentIntent.qrCode)}" alt="Demo QR visual only; it cannot accept payment" width="240" height="240" style="display:block;width:min(240px,100%);height:auto;background:#fff;padding:8px;border-radius:12px;">
            <strong style="margin-top:12px;">Demo QR — not payable</strong>
            <span style="font-size:.8rem;color:var(--text-muted);">Reference ${escapeHtml(paymentIntent.intentId)}</span>
          </div>

          <div role="note" style="padding:12px 14px;background:var(--warning-light);color:var(--text-secondary);border-radius:var(--radius-md);font-size:.88rem;margin:16px 0;">
            This QR is not a UPI payment code. Do not scan it with a banking app. No bank, UPI app, or payment provider is contacted, and no money moves.
          </div>
          <button type="button" id="simulateDemoPayment" class="btn-fixup btn-primary-fixup" style="width:100%;">
            Simulate successful payment · ${formatAmount(total)}
          </button>
          <p style="text-align:center;font-size:.78rem;color:var(--text-muted);margin:10px 0 0;">Only use this button to demonstrate the booking flow.</p>
        </section>
      `;

      document.getElementById('simulateDemoPayment').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = 'Recording simulated payment…';
        try {
          if (!window.FixupApi?.isAuthenticated()) {
            throw new Error('Your server session expired. Sign in again before confirming payment.');
          }
          const result = await window.FixupApi.confirmDemoQrPayment(paymentIntent.intentId);
          if (!result.success || result.status !== 'paid' || !result.payment || !result.booking) {
            throw new Error('The demo checkout did not record this payment.');
          }
          renderPaid(result.payment, result.booking);
        } catch (error) {
          button.disabled = false;
          button.textContent = `Simulate successful payment · ${formatAmount(total)}`;
          window.FixupToast.show('Demo payment not recorded', error.message, 'danger');
        }
      });
    }

    mount.innerHTML = `
      <section class="card-fixup" style="padding:28px;text-align:center;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size:2rem;color:var(--primary);"></i>
        <p style="margin-top:12px;color:var(--text-muted);">Preparing demo checkout…</p>
      </section>
    `;
    try {
      if (!window.FixupApi?.isAuthenticated()) {
        throw new Error('Sign in to your customer account to open the demo checkout.');
      }
      const paymentIntent = await window.FixupApi.createDemoQrPayment(booking.id);
      renderDemoCheckout(paymentIntent);
    } catch (error) {
      showMessage(
        'Demo checkout unavailable',
        error.message,
        '<a class="btn-fixup btn-secondary-fixup btn-sm" href="bookings.html">Back to bookings</a>'
      );
    }
  });
})();
