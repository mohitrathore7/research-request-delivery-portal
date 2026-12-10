# Contributing

## Workflow
1. Pick a story from the sprint board. Each story has acceptance criteria (see `docs/requirements.md`).
2. Create a branch: `feature/US-7-deliverable-versions` or `fix/<short-name>`.
3. Write the tests for the acceptance criteria first, then the code.
4. Open a pull request using the template. CI must be green. One approving review is required.
5. Squash-merge into `main`.

## Commit messages
Use [Conventional Commits](https://www.conventionalcommits.org/):
`feat(workflow): add revision loop`, `fix(auth): pin JWT algorithm`, `docs: ADR 0002`.

## Code review checklist
- Authorization: is the data scoped to the caller? Do unknown ids return 404?
- Are SQL queries parameterised, and do new list queries have a matching index?
- Are errors mapped to the right status codes (400 / 403 / 404 / 409)?
- Is the OpenAPI spec updated?

## Architecture decisions
Record significant decisions as an ADR in `docs/adr/` (context → decision → consequences).

## Running locally
See the README. Run `npm run lint && npm test` in `backend/` and `npm test` in `frontend/` before pushing.
