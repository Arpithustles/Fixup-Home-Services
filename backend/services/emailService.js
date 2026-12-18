/**
 * FIXUP EMAIL & NOTIFICATION SERVICE (emailService.js)
 * Supports SMTP (NodeMailer / SendGrid) with secure environment variables.
 * In development, if SMTP credentials are not configured, it explicitly warns
 * and outputs the message body to server logs rather than silently failing.
 */

class EmailService {
  constructor() {
    this.isConfigured = Boolean(
      process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
    );

    if (this.isConfigured) {
      console.log('✅ Fixup Email Service: Live SMTP credentials detected.');
    } else {
      console.log('⚠️ Fixup Email Service: SMTP credentials not set in environment. Running in development logger mode.');
    }
  }

  async sendMail({ to, subject, html, text }) {
    if (!to || !subject) {
      throw new Error('Missing recipient or subject for email notification.');
    }

    if (!this.isConfigured) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('SMTP is required to send email in production.');
      }
      console.log(`\n================== [OUTGOING FIXUP NOTIFICATION] ==================`);
      console.log(`TO: ${to}`);
      console.log(`SUBJECT: ${subject}`);
      console.log(`BODY: ${text || html}`);
      console.log(`STATUS: [DEV_LOGGED - Configure SMTP_HOST/USER/PASS in .env for live dispatch]`);
      console.log(`====================================================================\n`);
      return { success: true, mode: 'DEV_LOGGED', recipient: to };
    }

    // Live transport would send here when SMTP is provided
    try {
      const transporter = require('nodemailer').createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });

      const info = await transporter.sendMail({
        from: process.env.SMTP_FROM || '"Fixup Home Services" <no-reply@fixup.in>',
        to,
        subject,
        text,
        html
      });

      return { success: true, messageId: info.messageId };
    } catch (err) {
      console.error('SMTP Delivery Error:', err.message);
      throw err;
    }
  }

  // Helper Templates
  async sendRegistrationOtp(to, otpCode, role) {
    return this.sendMail({
      to,
      subject: 'Verify your Fixup account',
      text: `Your Fixup ${role} account verification code is: ${otpCode}. It expires in 5 minutes. Do not share this code with anyone.`
    });
  }

  async sendBookingConfirmation(to, booking) {
    const providerContact = booking.providerPhone && booking.providerEmail
      ? `Your assigned professional is ${booking.providerName}. Contact: ${booking.providerPhone}, ${booking.providerEmail}.`
      : 'Your professional is being matched. We will share their contact details once assigned.';
    return this.sendMail({
      to,
      subject: `Booking Confirmed: ${booking.serviceName} (${booking.id})`,
      text: `Hello ${booking.customerName}, your request for ${booking.serviceName} is confirmed for ${booking.date} (${booking.timeSlot}). Amount due after the service is completed: ₹${booking.totalAmount}. ${providerContact}`
    });
  }

  async sendKycReminder(to, providerName, daysRemaining) {
    return this.sendMail({
      to,
      subject: `Urgent: Mandatory 15-Day KYC Audit Due in ${daysRemaining} Days`,
      text: `Dear ${providerName}, your recurring 15-day identity & police audit is due in ${daysRemaining} days. Please verify your profile to remain eligible for customer dispatches.`
    });
  }
}

module.exports = new EmailService();
