// Makes the end-to-end run's USDA database, with a made-up food, in place of the one `bun run usda:download` makes.
import { writeDatabase } from "@gramstock/usda-fdc/scripts/write-database";

const path = Bun.argv[2];
if (path === undefined) {
  throw new Error("say where the database goes");
}
writeDatabase(path, [{ data_set: "foundation", release: "2000-01-01", foods: [{ fdc_id: 9000001, name: "Testfruit, raw", category: "Test Fruits", values: { energy_kcal: 97, protein: 0.5, fat: 0.25 } }] }]);
