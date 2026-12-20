# shared/ (`@gramstock/shared`)

The only code every module may use (ERD section 10): the types and rules they have in common, such as IDs, units, dates, ranges, the request context and the rule for settings that flow down the food tree, and text folding for search.

It imports no module and no app, and uses no Bun- or Node-only APIs, because both the Bun backend and the Node.js web app use it.
