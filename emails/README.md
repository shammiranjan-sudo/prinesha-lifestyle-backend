# emails/

Transactional email infrastructure: `mailer.ts` defines the
provider-agnostic `sendEmail` seam, `templates/` holds shared layout
components. Concrete emails (order confirmation, password reset, etc.)
are added alongside the business feature that triggers them.
