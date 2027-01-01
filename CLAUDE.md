# Project rules

## Checking changes

- Do not test changes. The user's computer is slow, testing overloads it, and the user tests everything themselves.
- This covers all of it: browser checks and screenshots, test suites, type checks (`tsc`), linting and builds.
- Finish the edit, say it is untested, and list briefly what the user should look at.
- Only if the user explicitly asks for a check: use Chrome (the Claude in Chrome tools), on the copy the user is already running.
- Never start a new server: no `npm run dev`, `next dev`, `next start` or preview server, on any port.
- If the project is not running, ask the user to start it instead of starting it yourself.
