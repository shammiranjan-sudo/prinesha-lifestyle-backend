# jobs/

Background job foundation. `types.ts` defines the `Job` contract concrete
jobs implement. No queue/runner is wired up yet, and no business jobs
(e.g. order-confirmation email, inventory sync) are implemented here.
