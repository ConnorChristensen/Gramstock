# The scan screen

**Status: Built, not reviewed** (its rules are in the [decision](../../../docs/decisions/stock.md#2026-12-22-the-scan-screen-handles-one-product-at-a-time-and-open-opens-the-next-sealed-package), proposed during milestone 6). Part of the [web docs](../README.md).

**Serves:** D1, D2, D3, D5, D8, D9, J9, H3. **Address:** `/scan`. **Module:** stock.

## Who uses it, and when
Anyone with food in one hand and the phone in the other: unpacking shopping (journey 2), opening a jar (journey 7), finishing a carton (journey 9). It must work one-handed, with the thumb, while looking at the package rather than the screen.

## Layout, top to bottom
1. **Mode**, three large buttons: **Scan in**, **Scan out**, **Open**, with one line under them saying what a scan does in that mode. The mode stays chosen until changed.
2. **"Thrown away, not used up"** (scan out only), a tick that makes the next scan-outs binned (D9).
3. **The camera picture.** When the camera can't start, the box says why (not a secure address, permission refused, no camera, broken) and the typed barcode still works. On an insecure address it will link to the setup page (J9).
4. **The entry** (scan in only), under the picture, for the product just scanned: its name, "This barcode adds 6 packages" for a multipack, the [printed date](../patterns.md#printed-dates) (and the amount for a loose product), **Add** and **Skip**. While it is open the camera reads nothing.
5. **Type a barcode**, a box and Look up, which takes the same path as a scan.
6. **Scanned so far**, a log, newest first: "2 packages of Test Milk 1 L added.", "Took out a package of Test Milk 1 L, with 300 ml left in it.", "Unknown barcode 4001234567890. Add it as a food".

## Behaviour
- A beep when a barcode is recognised, where the browser allows sound. The same code within 3 seconds is one scan.
- **Scan in** keeps the camera on (unpacking mode, D2): scan, type the date or leave it empty, Add, next.
- **Scan out** takes out the package cooking would use next, at once, with no confirmation; the log names what was taken and how much was left in it.
- **Open** opens the first sealed, unfrozen package in the same order, so an open one is never opened again.
- **An unknown barcode** in any mode goes to the log with "Add it as a food", which opens the [food form](food-form.md#a-new-food-from-an-unknown-barcode) with the barcode filled in.

## Proposed additions
- **Return from the food form** with the entry open for the new food, so its date is typed and unpacking carries on ([food form](food-form.md#proposed-the-rest-of-d3)).
- **Undo on the last log line** ("Undo") for scan out and open, once D15's history can reverse a movement: a wrong scan-out is otherwise fixed by adding the package again by hand.
- **Frozen on arrival said out loud:** a product "usually kept frozen" lands in the freezer (D1, journey 2's frozen peas); the entry should say "Goes in the freezer" so the person isn't surprised, with a tick to change it for this package.

## Why
- **One screen with modes,** instead of Grocy's separate Purchase, Consume and Open pages ([inspiration](../inspiration.md#grocy)): the camera, the typed barcode and the log are the same for all three.
- **One product at a time:** a date belongs to the package in the hand; a queue would attach dates to the wrong product.
- **Scan out costs one scan,** because it is the action that keeps stock honest (D8).

## Gaps between this doc and the code
- No link to the certificate setup page (J9: built with the install).
- Not yet tried on a real phone over HTTPS.

## Open questions
1. **Should the mode buttons be at the bottom,** within thumb reach, with the camera above? The current order puts them at the top.
2. **Which mode is chosen when the screen opens?** Now always Scan in. The last mode used is the other option; it risks scanning out by mistake after a day.
