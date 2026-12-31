# Operating the contributor agreement

This is a draft until approved and activated. The public agreement is in
[CLA.md](../CLA.md). The public organization default for projects without
their own guide is [CONTRIBUTING.md](../CONTRIBUTING.md). It applies only to
public projects. GitHub does not distribute workflows through community defaults.

## Activation

1. Confirm the legal name, rights, employer authority, public retention policy
   and treatment of pending patches with counsel. Check for separate upstream
   agreements and corporate arrangements. Review previously accepted work
   separately. Do not infer consent from an old commit.
2. Run `node --test cla/test/*.js`. Review and merge the central change first.
   Preserve the referenced action commit in the history or update the pinned
   SHA before enabling consumers. Keep write access to this repository limited
   to trusted maintainers. Protect the signature branch against force pushes
   and deletion while allowing the recorder to add receipts.
3. From the reviewed checkout run `node cla/activate.js <approved-commit>` to
   preview the issue. Add `--publish` once to create the public signing issue
   and initialize the ledger. The tool requires matching terms on main. If
   setup is interrupted after issue creation, reconcile the existing issue and
   ledger before retrying. The issue number is read from the ledger, never
   from issue titles or links in comments.
4. Use a real, willing contributor to check a first acceptance on the central
   repo. Confirm the unsigned failure, rocket reaction, receipt and passing
   status after `/cla recheck`. Never sign on behalf of a contributor.
5. Generate current patches with `python3 cla/rollout.py <action-commit> <new-directory>`
   using an authenticated GitHub CLI. Inspect inventory.csv and each repository's
   rules. Apply the relevant patch with `git apply --check` then `git apply` on a
   fresh review branch from the listed base. Follow that project's review
   process. The central repo already contains its own consumer. Do not replace
   upstream terms in forks or open PRs where PRs are disabled. Re-run discovery
   for new, initialized or unarchived repos.
6. Confirm the same account passes in a second project without signing again.
   For an existing PR, comment `/cla recheck` after installation. Verify the
   **Agent Workforce CLA** status on the PR head. The workflow job itself
   runs on the trusted base and is not the status to require.
7. After verifying the live status and checking compatibility with direct pushes,
   release automation and merge queues, add a separate default-branch ruleset
   using `gh api --method POST repos/AgentWorkforce/REPO/rulesets --input cla/require-check.json`.
   The template binds the check to GitHub Actions (app 15368). Do this once
   per compatible repo. It can block direct pushes. Never replace existing
   protection or apply it where PRs are disabled. Disable only this new ruleset
   before rolling back its workflow. Retain the ledger and accepted terms.

## Scope and evidence

The status checks the **PR opener** by numeric GitHub ID. Membership alone
does not establish legal coverage. Dependabot and Renovate dependency updates
are exempt. Other bots require human handling. For co-authored work, patches
in issues, direct pushes and contributions submitted through an agent, maintainers
must independently verify the actual contributors before incorporation. Check
the corresponding GitHub account ID in `v1.0/signatures/<id>.json` on the
`cla-signatures` branch, or confirm a separate written agreement. A signature
cannot establish who owns particular code or whether an employer consented.

The recorder accepts only a new, exact comment on the designated open issue.
It creates one receipt per account and version. It never checks out user code.
The consumer uses the base repo's token only for metadata and commit statuses.
It does not receive a cross-repository write secret. A missing receipt fails
the check. A malformed receipt, changed agreement or API error cannot pass.
If acceptance succeeds but the reaction fails, confirm the ledger and recheck.

For new terms, use a new version, digest, statement and signing issue. Retain
prior receipts. Update pins through review. Re-run tests and verify the new
check before requiring it. A recorded username can change, so match by ID.
