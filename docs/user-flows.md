# Gramstock: user flows

What a person can do in the app and the path they take, as [Mermaid](https://mermaid.js.org) diagrams. They show the web app **as it is built**, so that a developer can see where a job takes too many steps, or can be done in too many ways. What the app must do is in the [PRD](prd.md); the addresses and the navigation bar are in [navigation.md](../web/docs/navigation.md).

**Keep it true:** a change that adds, removes or reroutes a screen, a panel, a question or a way into one changes its diagram in the same commit.

## Reading the diagrams
| Shape | Meaning |
|---|---|
| Rounded box | A screen with its own address |
| Rectangle | A step: a panel, a form or a button on a screen |
| Diamond | Where the path splits: a question to the person, or something the app checks |
| Cylinder | Household data changes: stock, the plan, foods, recipes or the shopping list |
| Dotted arrow | An optional side step, or a way back |

Left out: loading, errors, cancelling, "back" links and Reload notices, which work the same everywhere.

**Signs that a flow is too complicated:** a screen that many arrows enter, a question asked on every path, or two paths that end in the same place for the same reason. A step is worth keeping only if a requirement needs it ([principles](prd.md#4-product-principles): "small and calm", "nothing behind a hidden step").

## 1. The screens and the links between them
They are reached signed in ([section 10](#10-signing-in-and-joining)).

The navigation bar reaches the nine screens in bold from everywhere, and the browser goes back, so a link on a screen has to take something along: a food, a recipe, a day or a filter ([decision](decisions/product.md#2026-12-30-a-screen-has-no-links-that-only-repeat-the-navigation)). Those links are drawn here. Not drawn: where a screen returns to after saving, which the sections below show.

```mermaid
flowchart LR
  home(["<b>Home</b>"])
  plan(["<b>Plan</b>"])
  recipes(["<b>Recipes</b>"])
  log(["<b>Log a meal</b>"])
  scan(["<b>Scan</b>"])
  stock(["<b>Stock</b>"])
  foods(["<b>Foods</b>"])
  settings(["<b>Settings</b>"])
  shopping(["<b>Shopping</b>"])
  recipe(["Recipe"])
  template(["Template"])
  editor(["Recipe editor"])
  templateEditor(["Template editor"])
  newRecipe(["New recipe"])
  ai(["Import with AI"])
  paste(["Import a recipe"])
  convert(["Convert"])
  cook(["Cook mode"])
  food(["Food form"])
  lives(["Shelf lives"])

  home -->|"nothing planned"| plan
  home -->|"a meal"| recipe
  home -->|"Cooked"| log
  home -->|"not converted or not verified"| convert
  home -->|"cookable now"| recipes
  home -->|"needs attention"| stock

  recipes --> recipe
  recipes --> template
  recipes --> newRecipe
  recipes --> templateEditor
  newRecipe --> ai --> editor
  newRecipe --> paste
  newRecipe --> editor
  recipe --> editor
  recipe -->|"Convert, Check and cook"| convert --> cook
  recipe --> plan
  recipe --> cook --> log
  recipe --> log
  recipe --> food
  template --> templateEditor
  template --> plan
  template --> log

  plan --> recipe
  plan --> cook
  plan --> log
  plan -->|"not converted or not verified"| convert
  plan -->|"a value is missing"| food
  plan -->|"targets"| settings

  stock -->|"empty"| scan
  stock --> food
  scan -->|"unknown barcode"| food
  foods --> food
  foods --> lives
  food --> lives
  lives --> food
  food -->|"a recipe's dish"| recipe
```

## 2. Scanning
[D](features/d-stock/prd.md): D1, D2, D3, D5, D8, D9, D16, D17. The screen opens in Purchase. A barcode comes from the camera, from the box to type one in, or from a phone scanner app.

```mermaid
flowchart TD
  scan(["Scan"]) --> mode{"Mode?"}
  mode -->|"Purchase, Consume, Open or Bin"| code["Scan or type a barcode"]
  code --> known{"Does a product have it?"}

  known -->|"yes, Purchase"| typing{"Date or amount to type?"}
  typing -->|"no"| added[("Package added")]
  typing -->|"yes"| entry["Type it, then Add"] --> added
  added -.->|"within the hour"| undo["Undo"] --> gone[("Package taken back")]
  known -->|"yes, Consume"| out[("Package used up")]
  known -->|"yes, Bin"| bin[("Package thrown away")]
  known -->|"yes, Open"| sealed{"A sealed one?"}
  sealed -->|"yes"| opened[("Package opened")]
  sealed -->|"no"| nothing["Says there is none to open"]

  known -->|"no"| unknown["Add it as a food"]
  unknown --> which{"New product?"}
  which -->|"no"| attach[("Barcode added to a product")] -.->|"scan it again"| code
  which -->|"yes"| form(["Food form, filled in from Open Food Facts"])
  form --> saved[("Product saved")]
  saved -->|"Purchase: scanned in by itself"| typing
```

## 3. Stock
[D](features/d-stock/prd.md): D1, D5, D6, D8, D9, D13, D18.

```mermaid
flowchart TD
  stock(["Stock"]) --> find["Search, filter by status, or change the category level"]
  stock --> add["Add package: product, date, freezer"] --> added[("Package added")]
  find --> row{"What is the row?"}
  row -->|"category"| products["Its products"] --> details
  row -->|"product"| details["Its packages"]
  details --> what{"What happened to one?"}
  what -->|"Open, Freeze or Thaw"| state[("State and date change")]
  what -->|"Used up or Binned"| gone[("Package gone")]
  what -->|"Change amount or Change date"| fix["Type it"] --> fixed[("Package corrected")]
  details -.-> food(["Food form"])
```

The same details open in a panel beside a recipe or a template, from any of its foods.

## 4. Foods and shelf lives
[B](features/b-foods/prd.md) and [C](features/c-expiry-defaults/prd.md): B1 to B4, B5b, B9, B10, B15 to B18, C2 to C2b.

```mermaid
flowchart TD
  foods(["Foods"]) -->|"New food"| kind
  foods -->|"a food's name"| edit(["Food form, filled in"])
  foods -->|"Shelf lives"| lives(["Shelf lives"])

  kind{"Product or category?"}
  kind -->|"product"| product["Name, measure, brand, size, barcode, nutrition, shelf life"]
  kind -->|"category"| category["Name, measure, minimum in stock, default nutrition"]
  product --> tree["Place it: categories above, and foods inside a category"]
  category --> tree
  tree --> alike{"Like a food there already is?"}
  alike -->|"no, or it is different"| saved[("Food saved, with new foods placed around it")]
  alike -->|"the same product"| edit
  saved -.->|"Add another food"| kind

  edit --> change["Change it"] --> changed[("Food changed")]
  edit --> remove["Delete food, then confirm"] --> deleted[("Food deleted")]

  lives --> life["Add or change one"] --> lifeSaved[("Shelf life saved")]
  lives --> lifeDelete["Delete one"] --> used{"Used by products?"}
  used -->|"yes"| instead["Say what they use instead"] --> lifeGone[("Shelf life deleted")]
  used -->|"no"| lifeGone
```

A shelf life can also be made in the food form ("Save as a shelf life"), and a category in the recipe editor's food box.

## 5. Recipes and templates
[E](features/e-recipes-and-nutrition/prd.md): E1, E7, E8, E9a, E12; [K](features/k-ai-helpers/prd.md): K7.

```mermaid
flowchart TD
  recipes(["Recipes"]) -->|"New recipe"| newRecipe(["New recipe: choose how to start"])
  newRecipe -->|"Start with an empty form"| editor(["Recipe editor"])
  newRecipe -->|"Import a recipe"| paste(["Import a recipe: name, ingredients, steps"])
  newRecipe -->|"Import with AI, while AI is on"| ai(["Import with AI: a link or the text"])
  recipes -->|"New template"| templateEditor(["Template editor: groups of foods"])

  ai -->|"Fill in the recipe"| working{"Recipe read?"}
  working -->|"no, or stopped: what was given stays"| ai
  working -->|"page can't be opened: Paste the text instead"| ai
  working -->|"yes, nothing stored yet"| editor
  paste --> imported[("Recipe saved, not converted")]
  imported --> recipe(["Recipe"])
  recipe -->|"Edit"| editor
  recipe -->|"Convert, or Check and cook"| convert(["Convert: measure out each line"])
  convert -->|"Start cooking: saved, converted and verified"| cook(["Cook mode"])
  editor --> saved[("Recipe saved")]
  saved --> complete{"Every line has a food and an amount?"}
  complete -->|"no: can be planned, not cooked"| recipe
  complete -->|"yes"| ready(["Recipe, ready to use"])
  ready --> next["Scale it, Add to plan, Start cooking or Cooked"]

  templateEditor --> templateSaved[("Template saved")] --> template(["Template"])
  template --> templateNext["Scale it, Add to plan or Log meal"]
```

A recipe saved from AI is marked “Not verified” until it is finished on Convert; saving it in the editor doesn’t change that. On Convert a new food can be added for a line, and a weight typed for a volume can change the food’s density. Going back from its filled-in form returns to the link or text.

Deleting a recipe or a template is in its editor, after one confirmation. A recipe made for one planned meal can't be edited: the meal is planned again.

## 6. Planning the week
[F](features/f-week-planner/prd.md): F1 to F5, F2a, F10a, F14. "Add to plan" on a recipe or template opens the same panel with it chosen, and asks for the day and the meal.

```mermaid
flowchart TD
  plan(["Plan"]) -->|"+ in a slot"| what{"What?"}
  link["Add to plan, on a recipe or template"] --> dayMeal["Choose the day and meal"] --> what

  what -->|"a recipe"| make["Make about: how many times"]
  what -->|"a template"| bowl["The bowl: filled from the house, swap anything"]
  what -->|"leftovers"| batch["Choose a batch"]
  what -->|"a food"| food["Choose the food"]
  what -->|"Skip"| skip["Who skips"] --> skipped[("Meal skipped")]
  make --> who["Who eats, and how much"]
  bowl --> who
  batch --> who
  food --> who
  who --> planned[("Meal planned")]

  plan -->|"a planned meal"| open["The meal's panel"]
  open --> portions["Change portions, batch or who skips"] --> planned
  open --> remove["Remove from the plan"] --> removed[("Meal removed")]
  open --> cookIt["Cook or eat it: section 7"]
  plan -->|"a skipped meal"| undoSkip["Undo skip"] --> unskipped[("Skip removed")]
```

On a day gone by nothing in stock changes: "+" records what was eaten, without templates or "Make about", and a meal has "Correct this meal".

## 7. Cooking, logging and eating
[F](features/f-week-planner/prd.md): F8, F8a, F15; [E](features/e-recipes-and-nutrition/prd.md): E2, E8a, E11; [D](features/d-stock/prd.md): D7a, D12. **Everything cooked goes through Log a meal,** the only screen where a cook changes stock.

```mermaid
flowchart TD
  subgraph from["Where it starts"]
    nav["Log a meal, in the navigation"]
    today["Cooked, on a meal on Home"]
    meal["A planned meal's panel"]
    recipe(["Recipe"])
    template(["Template"])
  end

  meal --> kind{"What was planned?"}
  kind -->|"leftovers or a food"| eatOld{"Past its date?"}
  eatOld -->|"no"| eaten[("Stock and plan: eaten")]
  eatOld -->|"yes"| eatAsk["Use it or not, for each package"] --> eaten
  kind -->|"a recipe"| converted
  today --> converted{"Recipe converted and verified?"}
  converted -->|"no, or not verified"| convert(["Convert"]) -->|"Start cooking, with the meal"| cook
  converted -->|"yes"| how
  recipe --> how{"Follow the steps?"}

  how -->|"Start cooking"| cook(["Cook mode: gather, then the steps"])
  how -->|"Cooked"| log(["Log a meal"])
  cook -->|"Cooked"| log
  template -->|"Log meal"| log
  nav -->|"a recipe, a template or only a name"| log

  log --> foods["What came out of stock"]
  foods --> made["How much was made, and who ate"]
  made --> left{"Any left?"}
  left -->|"yes"| leftovers["Freezer or not, and the date"] --> saved
  left -->|"no"| saved[("Stock, plan and leftovers")]
  saved --> plan(["Plan, or the recipe if the meal isn't on the plan"])
```

- **Food past its date** is asked about once, before Cook mode or Log a meal opens. If refusing it leaves too little, the person chooses "Cook anyway" or goes back. Log a meal asks again only when a change there takes another old package.
- **Leftovers** can be marked eaten only once their batch is cooked.
- **Undo** is on the planned meal and, for the last cook, on the recipe's page. It isn't offered once the leftovers have been used, or a package it took from is gone.

## 8. Shopping
[G](features/g-shopping/prd.md): G1, G4, G5. Filling the list from the plan and from minimums (G2, G3) and putting ticked entries away into stock (G5) aren't built, so no arrow joins Shopping to another screen.

```mermaid
flowchart LR
  shopping(["Shopping"]) --> add["A food with an amount, or any words"] --> onList[("Entry on the list")]
  onList --> tick["Tick it off"] --> ticked[("Entry ticked")]
  ticked -.->|"untick"| onList
  ticked --> clear["Clear ticked"] --> cleared[("Entries gone")]
  onList --> open["Open it: change or remove"] --> changed[("Entry changed or gone")]
```

## 9. Settings
Each card is changed on its own, so there is no path to draw. **Household:** name and time zone, members, their invitations (section 10) and usual portions, meal slots, first day of the week, AI helpers, order of typed dates, expiry caution, scanner address. **Personal:** colour, password, product names, nutrition and targets, how the day is spread, energy unit.

## 10. Signing in and joining
[A](features/a-accounts-and-household/prd.md): A1, A2. Without a session every screen leads to Sign in, which returns to it. Signing out is at the foot of the side bar, and in the phone's More sheet.

```mermaid
flowchart TD
  any(["Any screen, without a session"]) --> signIn(["Sign in"])
  signIn --> right{"Username and password right?"}
  right -->|"no"| signIn
  right -->|"yes"| back(["Where they were going"])
  signIn -.->|"password forgotten"| ask["Ask an organiser"]

  invite["Members: Invite someone, or Invite to sign in"] --> link["Copy the link and send it"]
  ask --> reset["Members: New password link"] --> link
  link --> open(["The link's page"])
  server["On the server: bun run account:link"] -->|"first account, or a locked-out organiser"| open
  open --> works{"Link still works?"}
  works -->|"no"| dead["Says to ask for a new one"]
  works -->|"yes, to join"| join["Username and password"] --> account[("Account made, signed in")]
  works -->|"yes, new password"| fresh["Password"] --> changed[("Password changed, signed in")]
  account --> home(["Home"])
  changed --> home

  out["Sign out"] --> signIn
```
