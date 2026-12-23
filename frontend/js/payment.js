/**
 * Cashfree Sandbox checkout for completed service invoices.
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

  let cashfreeSdkPromise;

  function loadCashfreeSdk() {
    if (typeof window.Cashfree === 'function') return Promise.resolve();
    if (!cashfreeSdkPromise) {
      cashfreeSdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
        script.async = true;
        script.onload = () => typeof window.Cashfree === 'function'
          ? resolve()
          : reject(new Error('Cashfree checkout could not be initialized.'));
        script.onerror = () => reject(new Error('Cashfree checkout could not be loaded.'));
        document.head.appendChild(script);
      }).catch(error => {
        cashfreeSdkPromise = null;
        throw error;
      });
    }
    return cashfreeSdkPromise;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const mount = document.getElementById('paymentPageContent');
    const session = window.FixupStore.getSession();
    const params = new URLSearchParams(window.location.search);
    const bookingId = params.get('bookingId');
    const returnedOrderId = params.get('cashfreeOrderId');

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
    if (booking.paymentStatus === 'paid') {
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
          <span class="badge-fixup badge-success">CASHFREE SANDBOX</span>
          <h1 style="font-size:1.6rem;font-weight:800;margin:10px 0 8px;">Payment confirmed</h1>
          <p style="color:var(--text-muted);">Cashfree verified payment for booking ${escapeHtml(booking.id)}.</p>
          <p style="margin:14px 0 22px;"><strong>${formatAmount(payment.amount)}</strong> · UPI · ${escapeHtml(payment.reference)}</p>
          <p style="font-size:.82rem;color:var(--text-muted);margin-bottom:18px;">Sandbox mode: no real money was charged.</p>
          <a class="btn-fixup btn-primary-fixup btn-sm" href="bookings.html">Back to my bookings</a>
        </section>
      `;
    }

    function renderCheckout(order) {
      if (order.status === 'paid' && order.payment) {
        renderPaid(order.payment, order.booking);
        return;
      }
      const paymentOrder = order.data;
      if (!paymentOrder?.paymentSessionId || paymentOrder.amount !== total) {
        showMessage('Checkout unavailable', 'Cashfree did not return a valid payment session for this invoice.');
        return;
      }

      mount.innerHTML = `
        <section class="card-fixup" style="padding:28px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:18px;">
            <div>
              <span class="badge-fixup badge-primary"><i class="fa-solid fa-shield-halved"></i> CASHFREE SANDBOX</span>
              <h1 style="font-size:1.6rem;font-weight:900;margin:10px 0 5px;">Pay your final invoice</h1>
              <p style="color:var(--text-muted);">Complete your UPI payment securely in Cashfree checkout.</p>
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

          <div role="note" style="padding:12px 14px;background:var(--warning-light);color:var(--text-secondary);border-radius:var(--radius-md);font-size:.88rem;margin:16px 0;">
            Cashfree Sandbox is for testing only. No real money is charged.
          </div>
          <button type="button" id="startCashfreeCheckout" class="btn-fixup btn-primary-fixup" style="width:100%;">
            Continue to Cashfree · ${formatAmount(total)}
          </button>
          <button type="button" id="checkCashfreePayment" class="btn-fixup btn-secondary-fixup btn-sm" style="width:100%;margin-top:10px;">
            I have completed payment — check status
          </button>
          <p id="cashfreeStatus" role="status" style="text-align:center;font-size:.82rem;color:var(--text-muted);margin:10px 0 0;">
            Order ${escapeHtml(paymentOrder.orderId)} · UPI only
          </p>
        </section>
      `;

      document.getElementById('startCashfreeCheckout').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = 'Opening secure checkout…';
        try {
          await loadCashfreeSdk();
          const cashfree = window.Cashfree({ mode: 'sandbox' });
          await cashfree.checkout({
            paymentSessionId: paymentOrder.paymentSessionId,
            redirectTarget: '_self'
          });
        } catch (error) {
          button.disabled = false;
          button.textContent = `Continue to Cashfree · ${formatAmount(total)}`;
          window.FixupToast.show('Checkout could not open', error.message || 'Please try again.', 'danger');
        }
      });

      const status = document.getElementById('cashfreeStatus');
      loadCashfreeSdk()
        .then(() => {
          status.textContent = `Order ${paymentOrder.orderId} · UPI ready`;
        })
        .catch(error => {
          status.textContent = error.message;
        });

      document.getElementById('checkCashfreePayment').addEventListener('click', async event => {
        const button = event.currentTarget;
        const status = document.getElementById('cashfreeStatus');
        button.disabled = true;
        status.textContent = 'Checking payment status with Cashfree…';
        try {
          const result = await window.FixupApi.verifyCashfreePayment(booking.id, paymentOrder.orderId);
          if (result.status === 'paid' && result.payment) {
            renderPaid(result.payment, result.booking);
            return;
          }
          status.textContent = result.status === 'expired'
            ? 'This checkout session expired. Refresh this page to create a new one.'
            : 'Payment is not confirmed yet. If you have just paid, wait a moment and check again.';
        } catch (error) {
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      });
    }

    mount.innerHTML = `
      <section class="card-fixup" style="padding:28px;text-align:center;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size:2rem;color:var(--primary);"></i>
        <p style="margin-top:12px;color:var(--text-muted);">Preparing secure Cashfree checkout…</p>
      </section>
    `;
    try {
      if (!window.FixupApi?.isAuthenticated()) {
        throw new Error('Sign in to your customer account to open the payment checkout.');
      }
      if (returnedOrderId) {
        const verification = await window.FixupApi.verifyCashfreePayment(booking.id, returnedOrderId);
        if (verification.status === 'paid' && verification.payment) {
          renderPaid(verification.payment, verification.booking);
          return;
        }
      }
      const order = await window.FixupApi.createCashfreeOrder(booking.id);
      renderCheckout(order);
    } catch (error) {
      showMessage(
        'Cashfree checkout unavailable',
        error.message,
        '<a class="btn-fixup btn-secondary-fixup btn-sm" href="bookings.html">Back to bookings</a>'
      );
    }
  });
})();
