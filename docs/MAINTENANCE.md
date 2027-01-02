# Everyday Pulse maintenance

Open [Pulse](http://localhost:8080) and check the owner shown in the top bar before importing files or reviewing balances.

| When | What to do |
| --- | --- |
| Daily | Review Action Centre, then check upcoming Bills or Calendar obligations. Use either view to change a date or match a payment. |
| Weekly | In Imports, select the owner and destination account. Preview new bank and card exports, review overlaps and approve the import. Confirm a few posted amounts against the original statement and keep the original files. |
| Nightly | IBKR runs at 2 a.m. Toronto time while Pulse is running and catches up when it next starts after a missed run. Investment Settings shows the last successful retrieval and the statement date. The same statement can recur on weekends or holidays. |
| Monthly | Compare statement balances and dates in Accounts. Review unmatched obligations, Budget and Net Worth after reconciliation. Preserve the previous observation when correcting a historical balance. |
| Annually | Check the reported date and account coverage before comparing annual results. Archive original statements, evidence and a protected backup. |
| As needed | Update recurring bills, insurance and expected transfers in Bills or Calendar. Keep estimates marked until confirmed. |

## IBKR review and errors

Verified closing values apply automatically when the holdings and cash reconcile. Open **Investments → IBKR connection settings** or **Imports** when Action Centre links to a report. Check unmatched or ambiguous activity before approving it. An older approval can record activity while preserving a newer closing valuation.

If Action Centre reports an error, open the IBKR settings and read the sanitized message. Update a rejected credential only in Pulse's connection settings. Confirm one successful retrieval and check that nightly retrieval is on. Repeated submissions are unnecessary while IBKR prepares a report.

## Backups and recovery

Run `npm run db:backup -- --financial-only` from the app directory during a quiet period. This uses the SQLite backup path, includes source document folders, and leaves the Flex credential in its existing configuration. Keep backups in private storage and include every companion folder. A JSON export is useful for portability. Use the SQLite backup and companion folders for recovery.

If Pulse looks stale or shows an error, confirm the app is running, then reload and check the affected statement and owner view. For confirmed data corruption, stop Pulse and keep the affected directory. Verify the backup in a separate restore directory before switching any production data path. Keep the matching SQLite file and document folders together. Reconnect IBKR through its settings when recovering to a new data directory. [Backup and restore verification](TESTING_STANDARDS.md#backup-and-recovery-verification)
