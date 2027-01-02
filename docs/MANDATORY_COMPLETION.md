# Operational workflow notes

Use [Everyday Pulse maintenance](MAINTENANCE.md) for current Flex setup, nightly processing, review and recovery. [Final household acceptance](FINAL_ACCEPTANCE.md) reflects the approved scope.

## Bill payments

Use the Completed payments menu in Bills to undo a confirmation or remove a posted match or allocation. Pulse keeps the bank transaction and its unrelated allocations. The correction reopens the original occurrence and retains its original amount, date and actor. Resolve any pending offset decision first. An explicit later schedule edit takes precedence.

## Saved reports and tax documents

Save changes updates the opened report. Save as new creates a separate report in the signed-in profile. A stale edit or deletion requires reopening the report.

Tax document replacement keeps the year, owner and document identity. Pulse publishes the new PDF and its metadata together. Keep the tax companion folder and its SQLite snapshot together during recovery. Prove downgrade compatibility on an isolated copy before any production cutover.

## Docker release builds

Use the [checked Docker build](../README.md#run-it) and [backup recovery instructions](../README.md#backups-and-recovery). The release canary test verifies that private artifacts stay out of the build context.
