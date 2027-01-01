# EXFIL results in the function's log

After each new mission result, `exfilApi` writes the newest 300 results to its log, so they can be read without access to the database. No new data is collected, and the list has no ids or addresses. Docs: `docs/exfil-reports.md`.
