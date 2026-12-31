// The host's settings, read from the environment and checked when it starts (ERD section 11, validation
// where data arrives): a bad setting stops the start and names the setting and why, instead of running
// with a guess. Secrets never go in the repository; the root `.env.schema` declares the settings.
import { z } from "zod";
import { HouseholdName, PersonName } from "@gramstock/identity-contract/records";
import { TimeZone } from "@gramstock/shared/dates";
import { Locale } from "@gramstock/shared/request-context";

/** The machine's own time zone, a new household's unless `GRAMSTOCK_DEV_TIME_ZONE` says otherwise. */
function machineTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const Settings = z.object({
  /**
   * For tests only: every request is made by one fixed person, so nobody is kept out. "1" turns it on; anything else
   * but nothing stops the start, so a typo can't be read as either.
   */
  GRAMSTOCK_DEV_MODE: z.literal("1", "dev_mode_must_be_one").optional(),
  /** The address people open the app at: it builds links, and over HTTPS the session cookie is sent over HTTPS only. */
  GRAMSTOCK_PUBLIC_URL: z
    .url({ protocol: /^https?$/u, error: "public_url_must_be_http" })
    .transform((url) => url.replace(/\/+$/u, ""))
    .default("http://127.0.0.1:3001"),
  /** `file:<path>` of the SQLite database, which is created if it isn't there; `file::memory:` keeps nothing. */
  DATABASE_URL: z
    .string()
    .regex(/^file:.+$/u, "database_url_must_be_a_file")
    .default("file:./gramstock.sqlite"),
  /** `file:<path>` of the local copy of USDA's foods (`bun run usda:download`). Without the file the search says so. */
  GRAMSTOCK_USDA_DATABASE_URL: z
    .string()
    .regex(/^file:.+$/u, "usda_database_url_must_be_a_file")
    .default("file:./usda-fdc.sqlite"),
  /** The address to listen on. Loopback by default: the web app is what others reach. */
  GRAMSTOCK_BACKEND_HOST: z.string().min(1).default("127.0.0.1"),
  GRAMSTOCK_BACKEND_PORT: z.coerce.number().pipe(z.int().min(1).max(65_535)).default(3000),
  /** The development person's language (L1), and a new household's. */
  GRAMSTOCK_DEV_LOCALE: Locale.default(Locale.parse("en-US")),
  /** A new household's time zone. Like the two names, read at the first start only: afterwards it is changed on screen. */
  GRAMSTOCK_DEV_TIME_ZONE: TimeZone.default(TimeZone.parse(machineTimeZone())),
  GRAMSTOCK_DEV_HOUSEHOLD_NAME: HouseholdName.default(HouseholdName.parse("Household")),
  GRAMSTOCK_DEV_PERSON_NAME: PersonName.default(PersonName.parse("Organiser")),
  /** Where unknown barcodes are looked up (D3). The staging server `https://world.openfoodfacts.net` is for developing against. */
  GRAMSTOCK_OPEN_FOOD_FACTS_URL: z
    .url({ protocol: /^https?$/u, error: "open_food_facts_url_must_be_http" })
    .transform((url) => url.replace(/\/+$/u, ""))
    .default("https://world.openfoodfacts.org"),
  /** The wait between two lookups. 4000 keeps under Open Food Facts' 15 reads a minute per IP address; lower it only for a server of your own or a test stand-in. */
  GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS: z.coerce.number().pipe(z.int().min(0).max(60_000)).default(4000),
  /** Who AI helpers ask (K). Without a key none is set up, and everything else works the same. */
  GRAMSTOCK_AI_PROVIDER: z.literal("anthropic", "ai_provider_must_be_anthropic").default("anthropic"),
  GRAMSTOCK_AI_MODEL: z.string().min(1).optional(),
  GRAMSTOCK_AI_API_KEY: z.string().min(1).optional(),
});

export interface HostConfig {
  /** No sign-in: every request is one fixed person's. For tests only. */
  readonly devMode: boolean;
  /** Where the app is opened, without a trailing slash. */
  readonly publicUrl: string;
  /** Where the SQLite file is, or `:memory:`. */
  readonly databasePath: string;
  /** Where the copy of USDA's foods is. */
  readonly usdaDatabasePath: string;
  readonly host: string;
  readonly port: number;
  readonly devLocale: Locale;
  readonly devTimeZone: TimeZone;
  readonly devHouseholdName: HouseholdName;
  readonly devPersonName: PersonName;
  /** The Open Food Facts server, without a trailing slash. */
  readonly openFoodFactsUrl: string;
  /** Milliseconds between two lookups there. */
  readonly openFoodFactsGapMs: number;
  /** The AI provider's key and model; null without a key. The model is the adapter's default when unset. */
  readonly ai: { readonly apiKey: string; readonly model: string | undefined } | null;
}

/** What a setting got wrong: its name and a code, never a sentence. */
export interface ConfigProblem {
  readonly setting: string;
  readonly reason: string;
}

export class ConfigError extends Error {
  readonly problems: readonly ConfigProblem[];
  constructor(problems: readonly ConfigProblem[]) {
    super(problems.map((problem) => `${problem.setting}: ${problem.reason}`).join("; "));
    this.name = "ConfigError";
    this.problems = problems;
  }
}

/** Reads and checks the settings; throws a `ConfigError` naming every bad one. */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): HostConfig {
  const parsed = Settings.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => ({
        setting: String(issue.path[0] ?? ""),
        // A check that names its own code does so in its message (a lowercase word with underscores); any other is Zod's.
        reason: /^[a-z_]+$/u.test(issue.message) ? issue.message : issue.code,
      })),
    );
  }
  const settings = parsed.data;
  const target = settings.DATABASE_URL.slice("file:".length);
  return {
    devMode: settings.GRAMSTOCK_DEV_MODE === "1",
    publicUrl: settings.GRAMSTOCK_PUBLIC_URL,
    databasePath: target === ":memory:" ? ":memory:" : target,
    usdaDatabasePath: settings.GRAMSTOCK_USDA_DATABASE_URL.slice("file:".length),
    host: settings.GRAMSTOCK_BACKEND_HOST,
    port: settings.GRAMSTOCK_BACKEND_PORT,
    devLocale: settings.GRAMSTOCK_DEV_LOCALE,
    devTimeZone: settings.GRAMSTOCK_DEV_TIME_ZONE,
    devHouseholdName: settings.GRAMSTOCK_DEV_HOUSEHOLD_NAME,
    devPersonName: settings.GRAMSTOCK_DEV_PERSON_NAME,
    openFoodFactsUrl: settings.GRAMSTOCK_OPEN_FOOD_FACTS_URL,
    openFoodFactsGapMs: settings.GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS,
    ai: settings.GRAMSTOCK_AI_API_KEY === undefined ? null : { apiKey: settings.GRAMSTOCK_AI_API_KEY, model: settings.GRAMSTOCK_AI_MODEL },
  };
}
