# Bill, report, tax document and Flex corrections

## Bill payments

Open Completed payments in Bills. The history filter can show all recorded payments. Use the payment row menu to undo a manual confirmation or remove a match or posted allocation. A match that retained a separate confirmation offers both actions. The correction is recorded with the action date, original payment date and amount, occurrence, and actor.

The posted transaction and its unrelated allocations remain in the ledger. Remaining amounts use the existing occurrence calculation, including other payments and confirmed no-cash offsets. A pending offset decision must be resolved first. Corrections reopen the dated occurrence independently of the recurring schedule pointer. A one-time schedule closed by a confirmation opens again if the owner has left that closure in place. A later explicit schedule change takes precedence. A corrected posted transaction can still be explicitly linked to the appropriate obligation through Transactions.

## Flex retrieval and approval

Saving a connection records its configuration. Retrieve report and enabled nightly retrieval archive one validated, account-matched XML statement as a draft. Use Investment settings or Imports history to review its account, dates, native closing positions, cash, activity and accruals. The Action Centre shows pending connected reports for their profile and owner scope.

Reports use a one-to-one mapping to a CAD-based, owner-authorized Pulse account. Correct the mapping in Accounts before retrieving again if it is wrong. Manual XML can include multiple source statements and the canonical parser selects the one mapped to the destination. Its original file is visible to the uploading profile. A connected query must return one account so its archived file contains only the linked account’s evidence.

Identical evidence reuses its draft. Other reports stay in the queue. For overlapping dates, review older closing reports first. Approval retains existing activity identity and keeps the current valuation when a draft is older than the recorded balance. A newer approved draft for a closing date blocks approval of an earlier draft for that date. Dismissed drafts retain their source in Imports history and scheduled retrieval skips the same evidence. Closing a review keeps the draft available. Disconnecting removes credentials and scheduled retrieval for that account. Previously retrieved drafts remain subject to profile, account and owner-scope checks.

## Saved reports

Reports keeps the identity of the opened configuration as its filters change. Save changes updates that report, including its name. Use Save as new in the report actions menu to make a separate copy. Deletion requires confirmation. A stale edit or deletion asks the user to reopen the report before retrying. Every saved configuration belongs to the signed-in profile.

## Protected tax documents

Tax documents has Edit details, Replace PDF and Remove document in each document’s actions. The tax year, person, creation date and document identity remain associated with the original record. Type and an applicable tax result can be corrected. A conflicting version requires reopening the document.

Replacement writes and flushes private PDF bytes before publishing their metadata revision by atomic rename. Downloads resolve the active metadata and PDF together. Removal withdraws that metadata and cleans up the retired PDF. If the host stops during a write or cannot remove already retired bytes, the unfinished metadata or retired file stays private and outside the active list. Review such files offline with Pulse stopped. Copy the entire tax companion with the associated database snapshot during a quiescent backup. Prior backups can still contain documents since removed or replaced.

Older Pulse revisions expect the initial tax filename and can recompute former automatic bill matches. Rehearse downgrade on an isolated copy. After anyone uses these new workflows, a simple executable downgrade can change results. Preserve all current data and reconcile writes before considering a restored snapshot or compatibility conversion.

## Docker release builds

Supply the full approved commit ID to `node scripts/build-release-image.mjs <commit> --check`. Use `--build` to build the checked archive in Docker. The builder checks Git entry types, an application path allowlist, known private filenames, and common protected content signatures. It verifies the archive manifest before sending the archive directly to Docker. Uncommitted files and verification artifacts are outside the input. Compose consumes the resulting local image. Runtime environment variables and the storage volume are supplied when the container starts.

Ordinary local Docker builds are covered by an allowlist in `.dockerignore` and narrow Dockerfile copies. Use the checked builder for candidate images. Store recovery material outside the repository. The automated canary check uses synthetic SQLite, sidecar, document, configuration and archive names and inspects the archive received by a stand-in builder.
