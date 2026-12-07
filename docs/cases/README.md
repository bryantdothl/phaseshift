# Published cases

Each `PS-….json` file here is a full investigation report exactly as the live deployment produced it: every observation, every source call with its retrieval time, the hypothesis checks and the Trade Guard verdict. Nothing is edited after the run.

The server reads this folder when a case is not in its live archive, so `/case/<id>` links keep working after restarts, and the git history shows when each case was added.

To add one: run an investigation on the live app, then save `GET /api/cases/<id>` (the `report` field) as `docs/cases/<id>.json`.
