# ui (`@gramstock/ui`)

The look of every screen: [shadcn/ui](https://ui.shadcn.com) components (style `radix-nova`, on Radix UI), the Tailwind CSS 4 theme, and the helpers they use. The modules' `ui/` packages build their screens from it, and the web shell imports its stylesheet ([ERD section 10](../docs/erd.md#10-repository-one-repo-modules-you-can-take-out), [decision](../docs/decisions/architecture.md)).

| Path | What it holds |
|---|---|
| `src/components/` | The shadcn components, copied in by the shadcn CLI: change them like any code of ours. `person-mark.tsx` is our own: a person's initial on their colour (A11), and so is `search-select.tsx`: a select searched by typing |
| `src/hooks/` | What more than one module's screens need besides a component: `use-media-query.ts`, whether there is room for a panel beside a screen |
| `src/styles/globals.css` | Tailwind, the shadcn theme (colours, radius; light or dark as the device is set) and its base rules; system fonts, so the app calls no font service |
| `components.json` | Tells the CLI where things go and which style to use (`rtl` is on, so components use start/end, not left/right) |

**Adding a component:** `cd ui && node node_modules/.bin/shadcn add <name>`, then pin any dependency it adds to an exact version in `package.json` (the CLI writes ranges) and run `bun run check`.

**Rules:** it imports `shared/`, no module and no app (`ui-is-a-leaf`), and only a module's `ui/` package may import it (`only-module-screens-use-ui`); `bun run boundaries` checks both. Text is never written in a component: labels come from the caller's messages (the dialog takes its close button's name as a required `closeLabel`, where shadcn writes "Close"). The web shell tells Tailwind which folders to scan for classes (`web/src/app/globals.css`).
