# Claude instructions for this repo

Read `TOONER_PROJECT_NOTES.md` first: it has the working rules (section 0), the project map and the current state of Tooner Studio.

Most important rules (full list in the notes file):
- Make only the change that was asked for.
- Do NOT run the full test suite or browser / Electron tests unless the owner asks. Run only the single test that covers the change.
- Keep replies short and say what was not tested.
- One feature per session; new features start in a new session.
- Every new feature ships with its guide entry (src/ui/guides.ts; the 📖 button on its section title).
