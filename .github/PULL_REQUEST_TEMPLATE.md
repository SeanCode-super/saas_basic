## Summary

<!-- Describe what this PR changes and which module (`server/`, `web/`, `mobile/`, `docs/`) is affected. -->

## Delivery evidence

<!-- Apply docs/STANDARDIZATION_POLICY.md to every edition, client, and deployment. -->

- User outcome and acceptance criteria
- Alternatives considered and basis for the choice, where applicable
- Verified environment, cases, results and links, including denial and recovery paths
- Improvements over the baseline, remaining gaps and rollback steps

## Checklist

- [ ] Backend modules pass `mvn verify` (including ArchUnit & tenant isolation tests)
- [ ] Frontend passes `pnpm --dir web run check` (`build`, `eslint`, `stylelint`, `vitest`)
- [ ] Mobile passes `make mobile-check`
- [ ] Estate changes include source revision, independent reviewer, QA retest and outstanding integration evidence
- [ ] New schema changes add an incremental Flyway script (never modify historical `V1..V74` migrations)
- [ ] Documentation / `ROADMAP.md` updated if public behavior changed
