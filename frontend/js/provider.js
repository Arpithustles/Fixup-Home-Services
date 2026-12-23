/**
 * FIXUP SERVICE PROVIDER DASHBOARD CONTROLLER (provider.js)
 * Provider dashboard metrics, earnings analytics, loyal customers,
 * job progression (Assigned, In Progress, Completed), and 15-day recurring KYC countdown.
 */

(function () {
  'use strict';

  function getPrefix() {
    const p = window.location.pathname.replace(/\\/g, '/');
    if (p.includes('/frontend/provider/')) return '../../';
    return './';
  }

  const prefix = getPrefix();
  let activeChartFilter = 'weekly';
  const escapeHtml = value => String(value == null ? '' : value)
    .replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);

  window.initProviderDashboard = function () {
    const session = window.FixupStore.getSession();
    if (!session || session.role !== 'SERVICE_PROVIDER') {
      window.location.href = `${prefix}frontend/pages/login.html`;
      return;
    }

    const pro = window.FixupStore.getProviderById(session.userId) || window.FixupStore.getProviders()[0];
    if (!pro) return;

    // Personalization
    const welcomeName = document.getElementById('proWelcomeName');
    const avatarInitials = document.getElementById('proAvatarInitials');
    if (welcomeName) welcomeName.textContent = pro.name;
    if (avatarInitials) {
      avatarInitials.textContent = pro.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }

    const hasProviderHistory = updateProviderHistoryVisibility(pro);

    render9Kpis(pro);
    setupDutyToggle(pro);
    setupKycCountdown(pro);
    if (hasProviderHistory) renderEarningsChart();
    renderAssignedJobs(pro);
    renderLoyalCustomers(pro);
    renderReviewsSummary(pro);
    window.FixupApi?.startBookingSync();

    // Chart filter buttons
    document.querySelectorAll('.chart-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.chart-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeChartFilter = btn.dataset.range;
        renderEarningsChart();
      });
    });

    // Payout button
    document.getElementById('btnRequestPayout')?.addEventListener('click', () => {
      const currentPro = window.FixupStore.getProviderById(session.userId) || pro;
      if (!currentPro.payoutDetails?.upiId) {
        window.FixupToast.show('Payout UPI is missing', 'Add a UPI ID to your provider profile before requesting a payout.', 'warning');
        return;
      }
      const todayEarnings = Number(currentPro.earnings?.today) || 0;
      if (todayEarnings <= 0) {
        window.FixupToast.show('No payout balance', 'Provider earnings are added after a customer pays for a completed service.', 'warning');
        return;
      }
      currentPro.earnings.today = 0;
      window.FixupStore.save();
      render9Kpis(currentPro);
      window.FixupToast.show('Demo payout recorded', `₹${todayEarnings} recorded for ${currentPro.payoutDetails.upiId}. No real money was transferred.`, 'success', 6000);
    });

    window.addEventListener('fixup-store-updated', () => {
      const updatedPro = window.FixupStore.getProviderById(session.userId) || pro;
      const hasUpdatedHistory = updateProviderHistoryVisibility(updatedPro);
      render9Kpis(updatedPro);
      renderAssignedJobs(updatedPro);
      renderLoyalCustomers(updatedPro);
      renderReviewsSummary(updatedPro);
      if (hasUpdatedHistory) renderEarningsChart();
    });
  };

  function updateProviderHistoryVisibility(pro) {
    const hasHistory = Number(pro.completedJobs) > 0 ||
      Number(pro.reviewsCount) > 0 ||
      Number(pro.earnings?.total) > 0;
    document.getElementById('providerDashboardIntro').textContent = hasHistory
      ? 'Manage your service requests, earnings, and customer feedback.'
      : 'Manage service requests and build your customer rating.';
    document.getElementById('providerNewAccountNote').style.display = hasHistory ? 'none' : 'block';
    document.querySelectorAll('[data-provider-history]').forEach(card => {
      card.style.display = hasHistory ? '' : 'none';
    });
    document.getElementById('providerEarningsAnalytics').style.display = hasHistory ? '' : 'none';
    document.getElementById('btnRequestPayout').style.display = hasHistory ? '' : 'none';
    return hasHistory;
  }

  // 9 Overview Statistic Cards
  function render9Kpis(pro) {
    const e = pro.earnings || { total: 0, last7Days: 0, last30Days: 0, last6Months: 0, today: 0 };
    setVal('kpiTotalEarnings', `₹${e.total.toLocaleString('en-IN')}`);
    setVal('kpiEarnings7Days', `₹${e.last7Days.toLocaleString('en-IN')}`);
    setVal('kpiEarnings30Days', `₹${e.last30Days.toLocaleString('en-IN')}`);
    setVal('kpiEarnings6Months', `₹${e.last6Months.toLocaleString('en-IN')}`);
    setVal('kpiCompletedJobs', pro.completedJobs || 0);
    setVal('kpiPendingJobs', pro.pendingJobs || 0);
    setVal('kpiAssignedJobs', pro.assignedJobs || 0);
    const ratingsCount = Number(pro.reviewsCount) || 0;
    setVal('kpiAvgRating', ratingsCount ? `${pro.rating} ★` : '0');
    setVal('kpiAvgRatingLabel', ratingsCount ? `Avg Customer Rating (${ratingsCount})` : 'Customer Ratings');
    setVal('kpiFeedbackPoints', pro.feedbackPoints || 0);
  }

  function setVal(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  // Duty Toggle
  function setupDutyToggle(pro) {
    const toggle = document.getElementById('proDutyToggle');
    const label = document.getElementById('proDutyLabel');
    const dot = document.getElementById('proDutyPulse');

    if (toggle) {
      toggle.checked = pro.status === 'online';
      updateDutyUI(toggle.checked);

      toggle.addEventListener('change', async () => {
        const isOnline = toggle.checked;
        toggle.disabled = true;
        try {
          const status = isOnline ? 'online' : 'offline';
          if (window.FixupApi?.isAuthenticated()) {
            await window.FixupApi.updateDutyStatus(pro.id, status);
          }
          pro.status = status;
          window.FixupStore.updateProviderStatus(pro.id, status);
          updateDutyUI(isOnline);
          window.FixupToast.show(
            isOnline ? 'Duty Online' : 'Duty Offline',
            isOnline ? 'You are now visible to dispatch radar for incoming requests.' : 'Incoming leads paused. Take a rest!',
            isOnline ? 'success' : 'info'
          );
        } catch (error) {
          toggle.checked = !isOnline;
          updateDutyUI(!isOnline);
          window.FixupToast.show('Availability not updated', error.message, 'danger');
        } finally {
          toggle.disabled = false;
        }
      });
    }

    function updateDutyUI(online) {
      if (label) label.textContent = online ? 'Online (Accepting Jobs)' : 'Offline (Paused)';
      if (dot) dot.style.background = online ? 'var(--success)' : 'var(--text-light)';
    }
  }

  // 15-Day Live KYC Countdown Clock
  function setupKycCountdown(pro) {
    const timerBadge = document.getElementById('kycCountdownBadge');
    if (!timerBadge) return;

    function updateClock() {
      const remaining = window.FixupStore.getKycRemainingTime(pro.nextKycDate);
      if (remaining.isDue) {
        timerBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> KYC Verification Due Now';
        timerBadge.className = 'kyc-countdown-badge' + ' badge-danger';
      } else {
        const pad = (n) => String(n).padStart(2, '0');
        timerBadge.innerHTML = `<i class="fa-solid fa-clock"></i> Next KYC In: ${remaining.days}d ${pad(remaining.hours)}h ${pad(remaining.minutes)}m ${pad(remaining.seconds)}s`;
      }
    }

    updateClock();
    setInterval(updateClock, 1000);
  }

  // Native HTML5 Canvas Earnings Chart
  function renderEarningsChart() {
    const canvas = document.getElementById('providerEarningsCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Handle high DPI
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * window.devicePixelRatio;
    canvas.height = rect.height * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    const width = rect.width;
    const height = rect.height;

    ctx.clearRect(0, 0, width, height);

    let labels = [];
    let values = [];

    if (activeChartFilter === 'daily') {
      labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      values = [1200, 1850, 1400, 2200, 1950, 2800, 1850];
    } else if (activeChartFilter === 'weekly') {
      labels = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
      values = [8200, 9400, 7800, 8650];
    } else if (activeChartFilter === 'monthly') {
      labels = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      values = [28000, 31500, 29000, 36000, 34200, 39000];
    } else if (activeChartFilter === 'sixMonths') {
      labels = ['Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6'];
      values = [26000, 28000, 31000, 29500, 34000, 35500];
    }

    const paddingLeft = 50;
    const paddingRight = 30;
    const paddingTop = 20;
    const paddingBottom = 40;
    const chartW = width - paddingLeft - paddingRight;
    const chartH = height - paddingTop - paddingBottom;
    const maxVal = Math.max(...values) * 1.25;

    // Draw grid lines
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px sans-serif';

    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
      const y = paddingTop + (chartH / gridLines) * i;
      const val = Math.round(maxVal - (maxVal / gridLines) * i);
      ctx.beginPath();
      ctx.moveTo(paddingLeft, y);
      ctx.lineTo(width - paddingRight, y);
      ctx.stroke();
      ctx.fillText(`₹${val}`, 6, y + 4);
    }

    // Draw Bars or Line Chart with gradient
    const barW = Math.min(42, (chartW / labels.length) * 0.55);
    labels.forEach((label, idx) => {
      const x = paddingLeft + (chartW / labels.length) * (idx + 0.5);
      const barH = (values[idx] / maxVal) * chartH;
      const y = paddingTop + chartH - barH;

      // Draw Bar
      const grad = ctx.createLinearGradient(0, y, 0, paddingTop + chartH);
      grad.addColorStop(0, '#1d4ed8');
      grad.addColorStop(1, '#60a5fa');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x - barW / 2, y, barW, barH, [6, 6, 0, 0]);
      ctx.fill();

      // Label
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, height - 14);

      // Value text on hover
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`₹${values[idx]}`, x, y - 6);
    });
  }

  // Assigned & Pending Jobs Management
  function renderAssignedJobs(pro) {
    const container = document.getElementById('assignedJobsContainer');
    if (!container) return;

    const allBookings = window.FixupStore.getBookings();
    const myJobs = allBookings.filter(b => b.providerId === pro.id && b.status !== 'completed' && b.status !== 'cancelled');

    if (myJobs.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 20px; background: var(--bg-surface); border: 1px dashed var(--border-color); border-radius: var(--radius-xl);">
          <i class="fa-solid fa-clipboard-check" style="font-size: 2.2rem; color: var(--text-light); margin-bottom: 10px;"></i>
          <h4 style="font-size: 1.15rem; font-weight: 800; margin-bottom: 4px;">No Active Assigned Jobs</h4>
          <p style="color: var(--text-muted); font-size: 0.88rem;">Keep your Duty switch Online to receive instant local dispatch calls.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = myJobs.map(b => {
      const proShare = Math.round(b.totalAmount * 0.85);
      return `
        <div class="card-fixup" style="margin-bottom: 20px; border-left: 4px solid var(--primary);">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
            <div>
              <span class="badge-fixup badge-primary">${b.id}</span>
              ${b.isEmergency ? '<span class="badge-fixup badge-danger"><i class="fa-solid fa-bolt"></i> Emergency Rush</span>' : ''}
              <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 6px;">${b.serviceName}</h3>
              <p style="color: var(--text-muted); font-size: 0.88rem; margin: 4px 0 0 0;">
                <i class="fa-solid fa-location-arrow text-primary"></i> ${b.customerAddress}
              </p>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">EST. PROVIDER SHARE</div>
              <div style="font-size: 1.6rem; font-weight: 900; color: var(--success);">₹${proShare}</div>
                <span style="font-size: 0.75rem; color: var(--text-muted);">Added after customer payment</span>
            </div>
          </div>

          <div style="background: var(--bg-surface-secondary); padding: 14px 18px; border-radius: var(--radius-md); margin-bottom: 18px; display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; font-size: 0.88rem;">
            <div>
              <span style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase;">Customer</span>
              <div style="font-weight: 700;">${b.customerName}</div>
            </div>
            <div>
              <span style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase;">Contact</span>
              <div><a href="tel:${b.customerPhone}" style="color: var(--primary); font-weight: 700;"><i class="fa-solid fa-phone"></i> ${b.customerPhone}</a></div>
            </div>
            <div>
              <span style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase;">Scheduled Slot</span>
              <div style="font-weight: 700;">${b.date} (${b.timeSlot})</div>
            </div>
            <div>
              <span style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase;">Current Status</span>
              <div><span class="badge-fixup ${b.status === 'in_progress' ? 'badge-primary' : 'badge-info'}">${b.status.replace('_', ' ').toUpperCase()}</span></div>
            </div>
          </div>

          <!-- Step Progression Actions -->
          <div style="display: flex; gap: 10px; flex-wrap: wrap;">
            ${b.status === 'assigned' ? `
              <button class="btn-fixup btn-primary-fixup btn-sm btn-pro-step" data-id="${b.id}" data-status="accepted" data-step="3">
                <i class="fa-solid fa-check"></i> 1. Accept Job
              </button>
              <button class="btn-fixup btn-secondary-fixup btn-sm btn-pro-reject" data-id="${b.id}">
                Decline
              </button>
            ` : ''}

            ${b.status === 'accepted' ? `
              <button class="btn-fixup btn-primary-fixup btn-sm btn-pro-step" data-id="${b.id}" data-status="in_progress" data-step="4">
                <i class="fa-solid fa-screwdriver-wrench"></i> 2. Reached & Started Work
              </button>
            ` : ''}

            ${b.status === 'in_progress' ? `
              <button class="btn-fixup btn-primary-fixup btn-sm btn-pro-step" data-id="${b.id}" data-status="completed" data-step="5" style="background: var(--success); border-color: var(--success); color: #fff;">
                <i class="fa-solid fa-circle-check"></i> Service completed / Issue resolved
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');

    // Attach step actions
    container.querySelectorAll('.btn-pro-step').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const newStatus = btn.dataset.status;
        const stepNum = Number(btn.dataset.step);
        btn.disabled = true;
        let updatedBooking;
        try {
          if (window.FixupApi?.isAuthenticated()) {
            const remoteBooking = await window.FixupApi.updateBookingStatus(id, newStatus);
            window.FixupStore.mergeRemoteBookings([remoteBooking]);
            updatedBooking = window.FixupStore.getBookingById(id);
          } else {
            updatedBooking = window.FixupStore.updateBookingStatus(id, newStatus, stepNum);
          }
        } catch (error) {
          window.FixupToast.show('Job status not updated', error.message, 'danger');
          renderAssignedJobs(pro);
          return;
        }
        if (!updatedBooking) {
          window.FixupToast.show('Job status not updated', 'Refresh the page and check the job status before trying again.', 'danger');
          renderAssignedJobs(pro);
          return;
        }

        if (newStatus === 'completed') {
          window.FixupToast.show('Service marked complete', 'The customer can now pay from My Bookings. Earnings are added after payment.', 'success', 5000);
        } else {
          window.FixupToast.show('Job updated', 'The booking status has been updated.', 'info');
        }
      });
    });
  }

  // Top 5 Loyal Customers
  function renderLoyalCustomers(pro) {
    const container = document.getElementById('loyalCustomersContainer');
    if (!container) return;

    const customers = pro.loyalCustomers || [];
    document.getElementById('providerLoyalCustomersSection').style.display = customers.length ? '' : 'none';
    if (customers.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = customers.map(c => {
      const initials = c.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
      return `
        <div class="loyal-cust-card">
          <div class="loyal-cust-initials">${initials}</div>
          <div style="flex: 1;">
            <div style="font-weight: 800; font-size: 0.95rem;">${c.name}</div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">
              <strong>${c.bookingsCount} Services Booked</strong> • ₹${c.totalSpent.toLocaleString('en-IN')} Spent
            </div>
            <div style="font-size: 0.75rem; color: var(--primary); margin-top: 2px;">
              Last served: ${c.lastDate}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Feedback & Ratings
  function renderReviewsSummary(pro) {
    const listContainer = document.getElementById('providerReviewsList');
    if (!listContainer) return;

    const section = document.getElementById('providerReviewsSection');
    if (!(Number(pro.reviewsCount) > 0)) {
      section.style.display = 'none';
      listContainer.replaceChildren();
      return;
    }

    const reviews = window.FixupStore.data.reviews || [];
    const providerReviews = reviews.filter(review => review.providerId === pro.id);
    section.style.display = providerReviews.length ? '' : 'none';
    listContainer.innerHTML = providerReviews.map(r => `
      <div style="background: var(--bg-surface-secondary); padding: 16px 20px; border-radius: var(--radius-md); margin-bottom: 12px; border: 1px solid var(--border-color);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <strong style="font-size: 0.95rem;">${escapeHtml(r.authorName)} (${escapeHtml(r.location)})</strong>
          <span style="color: var(--accent); font-size: 0.85rem;"><i class="fa-solid fa-star"></i> ${escapeHtml(r.rating)}.0</span>
        </div>
        <p style="font-size: 0.88rem; color: var(--text-secondary); margin: 0; font-style: italic;">
          ${r.content ? `"${escapeHtml(r.content)}"` : 'Rating only; no written feedback.'}
        </p>
      </div>
    `).join('');
  }
})();
