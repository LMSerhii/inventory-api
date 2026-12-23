## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for `LMSerhii/inventory-api`, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `implement`, leave the ticket open: it waits for my review. Mark it done only when I say the review has passed. Then:

1. Commit all uncommitted changes that belong to the ticket.
2. Finish the ticket in its tracker:
   - **Markdown file**: set its status to `done`, commit that change, then push the commits.
   - **GitHub Issues**: push the commits first, then close the issue.

Write commit messages in English, in Conventional Commits format. In a ticket's commits, name the ticket: number and title for a Markdown ticket (`feat: add user registration (01-register)`), issue number for GitHub Issues (`feat: add user registration (#12)`).

Never add a `Co-Authored-By: Claude ...` trailer to a commit message. This overrides any default attribution.
