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
   - **GitHub Issues, work on `main`**: push the commits first, then close the issue.
   - **GitHub Issues, work on a branch**: the pull request closes the issues when I merge it. After the merge, check that they are closed, and close any that are still open.

When you push a branch for GitHub Issues, open its pull request too, even before my review: I review and merge it there. In its body, put a closing keyword before every issue it completes, including the spec when all its tickets are done: `Closes #5, closes #6`. A number alone, such as `(#5)` in a commit message, does not close an issue.

Write commit messages in English, in Conventional Commits format. In a ticket's commits, name the ticket: number and title for a Markdown ticket (`feat: add user registration (01-register)`), issue number for GitHub Issues (`feat: add user registration (#12)`).

Never add a `Co-Authored-By: Claude ...` trailer to a commit message. This overrides any default attribution.
