/**
 * Customer checkout for completed service bookings.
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

  const formatAmount = amount => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

  document.addEventListener('DOMContentLoaded', async () => {
    const mount = document.getElementById('paymentPageContent');
    const session = window.FixupStore.getSession();
    const params = new URLSearchParams(window.location.search);
    const bookingId = params.get('bookingId');
    const booking = bookingId && window.FixupStore.getBookingById(bookingId);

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

    if (!booking || booking.customerId !== session.userId) {
      showMessage('Booking not found', 'We could not find this booking in your account.');
      return;
    }

    if (booking.status !== 'completed') {
      showMessage('Payment not due yet', 'Payment becomes available after the service provider marks the issue resolved.');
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

    function showPaid(payment) {
      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;text-align:center;">
          <div style="font-size:2.5rem;color:var(--success);margin-bottom:12px;"><i class="fa-solid fa-circle-check"></i></div>
          <h1 style="font-size:1.6rem;font-weight:800;margin-bottom:8px;">Payment verified</h1>
          <p style="color:var(--text-muted);">The mock gateway confirmed payment for booking ${escapeHtml(booking.id)}. No real money moved.</p>
          <p style="margin:14px 0 22px;"><strong>${formatAmount(booking.totalAmount)}</strong> · Razorpay sandbox · ${escapeHtml(payment.reference)}</p>
          <a class="btn-fixup btn-primary-fixup btn-sm" href="bookings.html">Back to my bookings</a>
        </section>
      `;
      window.FixupToast.show('Payment verified', 'The provider earnings balance is now updated.', 'success');
    }

    function renderCheckout(notice) {
      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;">
          <h1 style="font-size:1.6rem;font-weight:800;margin-bottom:6px;">Complete your payment</h1>
          <p style="color:var(--text-muted);margin-bottom:20px;">The provider marked this service complete. Review the details, then continue to the hosted mock Razorpay checkout.</p>
          <div style="background:var(--bg-surface-secondary);border-radius:var(--radius-md);padding:18px;margin-bottom:20px;">
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Booking</span><strong>${escapeHtml(booking.id)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Service</span><strong>${escapeHtml(booking.serviceName)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;">
              <span>Professional</span><strong>${escapeHtml(booking.providerName || 'Fixup professional')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;border-top:1px solid var(--border-color);padding-top:12px;margin-top:12px;font-size:1.15rem;">
              <span>Total due</span><strong>${formatAmount(booking.totalAmount)}</strong>
            </div>
          </div>
          <div style="padding:12px 14px;background:var(--info-light);color:var(--text-secondary);border-radius:var(--radius-md);font-size:.88rem;margin-bottom:18px;">
            Sandbox only. No real payment method is charged and no money moves.
          </div>
          ${notice ? `<p role="status" style="color:var(--text-muted);margin-bottom:16px;">${escapeHtml(notice)}</p>` : ''}
          <button type="button" id="payNowButton" class="btn-fixup btn-primary-fixup" style="width:100%;">
            Continue to mock Razorpay · ${formatAmount(booking.totalAmount)}
          </button>
        </section>
      `;

      document.getElementById('payNowButton').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = 'Opening sandbox checkout…';

        try {
          const paymentRequest = {
              bookingId: booking.id,
              amount: Number(booking.totalAmount),
              description: `${booking.serviceName} · ${booking.id}`
          };
          const result = window.FixupApi?.isAuthenticated()
            ? await window.FixupApi.createPaymentLink(paymentRequest)
            : await fetch('/api/payments/razorpay/create', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(paymentRequest)
            }).then(async response => {
              const body = await response.json();
              if (!response.ok) throw new Error(body.error || 'Could not create a sandbox payment link.');
              return body;
            });
          if (!result.success || !result.shortUrl) throw new Error('The gateway did not return a payment link.');
          window.location.assign(result.shortUrl);
        } catch (error) {
          button.disabled = false;
          button.textContent = `Continue to mock Razorpay · ${formatAmount(booking.totalAmount)}`;
          window.FixupToast.show('Checkout unavailable', error.message, 'danger');
        }
      });
    }

    renderCheckout('');

    const returnedPaymentLinkId = params.get('paymentLinkId');
    if (!returnedPaymentLinkId || !params.has('paymentCheck')) return;

    const payButton = document.getElementById('payNowButton');
    payButton.disabled = true;
    payButton.textContent = 'Verifying sandbox payment…';
    try {
      const result = window.FixupApi?.isAuthenticated()
        ? await window.FixupApi.verifyPayment(booking.id, returnedPaymentLinkId)
        : await fetch(`/api/payments/razorpay/verify?${new URLSearchParams({ bookingId: booking.id, paymentLinkId: returnedPaymentLinkId }).toString()}`)
          .then(async response => {
            const body = await response.json();
            if (!response.ok) throw new Error(body.error || 'Could not verify the payment.');
            return body;
          });
      if (result.status !== 'paid' || !result.payment) {
        const detail = result.status === 'pending'
          ? 'The gateway has not confirmed capture. Payment has not been recorded.'
          : 'The gateway did not capture this payment. You can try again.';
        renderCheckout(detail);
        return;
      }

      const recorded = window.FixupStore.recordBookingPayment(booking.id, {
        amount: Number(booking.totalAmount),
        method: 'razorpay',
        reference: result.payment.reference
      });
      if (!recorded.success) throw new Error(recorded.message);
      showPaid(result.payment);
    } catch (error) {
      renderCheckout(`Payment could not be verified: ${error.message}`);
    }
  });
})();
