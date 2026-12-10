import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Terms of Use — Orbit Constructions',
}

export default function TermsPage() {
  const effectiveDate = 'December 10, 2026'
  const version = '1.0'

  return (
    <div className="max-w-2xl mx-auto px-6 py-12 text-sm leading-relaxed" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <h1 className="text-2xl font-bold mb-1">Terms of Use</h1>
      <p className="text-gray-500 mb-1">Effective date: {effectiveDate} &mdash; Version {version}</p>
      <p className="text-gray-500 mb-8">Last updated: December 10, 2026</p>

      <p className="mb-6">
        These Terms of Use (&ldquo;Terms&rdquo;) govern your access to and use of Orbit Constructions (the
        &ldquo;Service&rdquo;), operated by <strong>Beltrão LLC</strong> (&ldquo;Company&rdquo;,
        &ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;). By accessing or using Orbit Constructions, you
        agree to be bound by these Terms. If you do not agree, do not use the Service.
      </p>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">1. Description of Service</h2>
        <p>
          Orbit Constructions is a workforce-management platform that allows construction businesses to track employee
          time, manage projects, record expenses and mileage, and oversee field operations. Access is
          granted only to authorized users of a subscribing business.
        </p>
        <p className="mt-2">
          <strong>Important:</strong> Orbit Constructions calculates worked hours and pay totals based on the data
          entered by your organization. It does <em>not</em> replace your payroll provider, bank, or any other
          system your company uses to actually pay employees. Your organization remains solely responsible for
          making payroll payments through its own payment systems.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">2. Eligibility &amp; Authorized Use</h2>
        <p className="mb-2">
          You must be at least 18 years old and authorized by your employer or business to use the Service.
          You are responsible for maintaining the confidentiality of your login credentials and for all
          activity under your account.
        </p>
        <p>
          You agree not to: (a) use the Service for any unlawful purpose; (b) attempt to gain unauthorized
          access to any part of the Service; (c) reverse-engineer, decompile, or disassemble any part of
          the Service; or (d) use the Service to transmit harmful, offensive, or fraudulent content.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">3. Plans, Pricing &amp; Free Trial</h2>
        <p className="mb-2">
          Orbit Constructions offers subscription plans (&ldquo;Plans&rdquo;) with different feature sets and
          team-size limits. Current Plan details, including pricing, are described at{' '}
          <a href="https://orbitconstructions.com/pricing" className="underline text-blue-600">orbitconstructions.com/pricing</a>
          . Prices are in US dollars.
        </p>
        <p className="mb-2">
          <strong>Free trial.</strong> New company accounts receive a 30-day free trial that includes every feature
          of the Pro plan. No credit card is required to start a trial. If you do not choose a paid Plan
          before the trial ends, your account will be downgraded and certain features will be restricted.
        </p>
        <p>
          <strong>Per-user pricing.</strong> Each Plan includes a base number of active workers. Additional workers
          beyond the Plan&rsquo;s included quantity are billed at the per-extra-worker rate shown on the pricing page.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">4. Billing &amp; Recurring Charges</h2>
        <p className="mb-2">
          Paid Plans are billed on a recurring basis (monthly or annually, as selected). By subscribing to a paid
          Plan, you authorize us to charge the payment method on file at each renewal period until you cancel.
        </p>
        <p className="mb-2">
          Billing occurs at the start of each renewal period. You will be notified by email before any change to
          your billing amount.
        </p>
        <p>
          If a payment fails, we will attempt to retry the charge. If payment is not received within a reasonable
          period, your account may be suspended until the balance is settled.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">5. Cancellation</h2>
        <p className="mb-2">
          You may cancel your subscription at any time from your account settings or by contacting us at{' '}
          <a href="mailto:we@novarks.com" className="underline text-blue-600">we@novarks.com</a>.
          Cancellation takes effect at the end of the current billing period. You will retain access to the
          Service until the end of that period.
        </p>
        <p>
          Cancelling a trial before it ends ends the trial immediately with no charge.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">6. Refunds</h2>
        <p>
          Fees paid for a completed billing period are non-refundable, except where required by applicable law.
          If you believe a charge was made in error, contact us within 30 days of the charge at{' '}
          <a href="mailto:we@novarks.com" className="underline text-blue-600">we@novarks.com</a>.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">7. Business Data, Ownership &amp; Export</h2>
        <p className="mb-2">
          Data entered into Orbit Constructions by your organization (employee records, time entries, project
          information, etc.) remains owned by your organization. We process this data solely to provide the Service.
        </p>
        <p className="mb-2">
          You may export your organization&rsquo;s data at any time using the export features in the Service.
        </p>
        <p>
          If your account is cancelled or suspended, your data is retained for 90 days to allow for export or
          reactivation. After 90 days, it may be permanently deleted. Please review our{' '}
          <a href="/privacy" className="underline text-blue-600">Privacy Policy</a> for full details.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">8. Intellectual Property</h2>
        <p>
          The Service, including all software, design, text, graphics, and other content, is the exclusive
          property of Beltrão LLC and is protected by applicable intellectual property laws. No
          license, right, title, or interest in the Service is transferred to you other than the limited
          right to use it as described in these Terms.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">9. Location Data</h2>
        <p>
          Certain features (such as GPS-based clock-in) require access to your device&rsquo;s location.
          Location data is used solely to verify proximity to an authorized job site at the moment of
          clock-in and is not stored beyond what is needed for that verification. You may deny location
          permission at any time, which will disable location-dependent features.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">10. Disclaimer of Warranties</h2>
        <p>
          THE SERVICE IS PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; WITHOUT WARRANTIES
          OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY,
          FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">11. Limitation of Liability</h2>
        <p>
          TO THE MAXIMUM EXTENT PERMITTED BY LAW, BELTRÃO LLC SHALL NOT BE LIABLE FOR ANY INDIRECT,
          INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS OR DATA, ARISING
          OUT OF OR IN CONNECTION WITH YOUR USE OF THE SERVICE. OUR TOTAL LIABILITY FOR ANY CLAIM UNDER
          THESE TERMS SHALL NOT EXCEED THE AMOUNTS YOU PAID US IN THE THREE (3) MONTHS PRECEDING THE CLAIM.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">12. Termination</h2>
        <p>
          We may suspend or terminate your access to the Service at any time for violation of these Terms,
          with or without notice. Upon termination, your right to use the Service ceases immediately.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">13. Governing Law</h2>
        <p>
          These Terms are governed by the laws of the United States. Any disputes shall be resolved in
          courts of competent jurisdiction.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">14. Changes to Terms</h2>
        <p>
          We may update these Terms from time to time. We will notify users of material changes by updating
          the version number and effective date above. Continued use of the Service after changes constitutes
          acceptance of the revised Terms.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="font-semibold text-base mb-2">15. Contact</h2>
        <p>
          For questions about these Terms, please contact us at{' '}
          <a href="mailto:we@novarks.com" className="underline text-blue-600">
            we@novarks.com
          </a>
          .
        </p>
      </section>

      <p className="mt-10 text-gray-400 text-xs">
        &copy; {new Date().getFullYear()} Beltrão LLC. All rights reserved.
      </p>
    </div>
  )
}
