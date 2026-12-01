// The E2B adapter a self-hosted host uses (host/src/machine/e2b.ts), as Imp's cloud runs it: from the setup, size and
// agentd's files a deploy put in the Worker's assets (cloud/scripts/computer.ts), on the owner's E2B account, woken only
// through `ensure()`. Split from computer.ts, which decides when the computer may run and counts its time.
import { arr, bool, compile, int, obj, str } from "@earendil-works/pi-schema";
import {
  e2bProvider,
  type Machine,
  type Runtime,
} from "../../host/src/machine/machine.ts";

const manifestSchema = compile(
  obj(
    {
      setup: str(),
      size: obj({ cpus: int(), memoryMB: int() }),
      runtime: obj({
        digest: str(),
        files: arr(obj({ path: str(), executable: bool() })),
      }),
    },
    { open: true }
  )
);

/** Where a deploy put the computer's files in the Worker's assets. */
const asset = (path: string) => `https://assets.local/machine/${path}`;

/** The setup, size and runtime a deploy put in the Worker's assets; undefined when it put none there. */
async function manifest(assets: Fetcher) {
  const response = await assets.fetch(asset("machine.json"));

  const checked = response.ok
    ? manifestSchema.validate(await response.json())
    : undefined;

  return checked?.ok ? checked.value : undefined;
}

type Manifest = NonNullable<Awaited<ReturnType<typeof manifest>>>;

/** The runtime's files, read from the Worker's assets. */
async function assetsRuntime(
  assets: Fetcher,
  { runtime }: Manifest
): Promise<Runtime> {
  const files = await Promise.all(
    runtime.files.map(async (file) => {
      const response = await assets.fetch(
        asset(`${runtime.digest}/${file.path}`)
      );

      if (!response.ok) {
        throw new Error(`The computer's file ${file.path} is missing.`);
      }

      const data = new Uint8Array(await response.arrayBuffer());

      return file.executable
        ? { path: file.path, data, executable: true as const }
        : { path: file.path, data };
    })
  );

  return { files, digest: runtime.digest };
}

export type CloudMachinesOptions = {
  readonly apiKey: string;
  /** Signs each computer's agentd token. */
  readonly secret: string;
  readonly assets: Fetcher;
  /** Whose computers these are, which E2B's dashboard shows on each. */
  readonly email: () => string;
};

/** The person's machines, made from what the deploy put in the assets. */
export function cloudMachines(options: CloudMachinesOptions) {
  let found: Promise<Manifest | undefined> | undefined;
  let provider: ReturnType<typeof e2bProvider> | undefined;

  return {
    /** The machine `key`, started or resumed, which suspends after `idleSuspendMs` unused and by `deadline` at the latest. */
    async ensure(
      key: string,
      idleSuspendMs: number,
      deadline: () => number
    ): Promise<Machine> {
      found ??= manifest(options.assets);

      const made = await found;

      if (!made) {
        found = undefined;

        throw new Error(
          "This deploy of Imp's cloud has no computer's files (cloud/scripts/computer.ts)."
        );
      }

      provider ??= e2bProvider({
        secret: options.secret,
        apiKey: options.apiKey,
        runtime: async () => await assetsRuntime(options.assets, made),
        autoResume: false,
        metadata: options.email() ? { email: options.email() } : {},
      });

      const image = await provider.prepareImage({
        setup: made.setup,
        size: made.size,
      });

      return await provider.ensure({ key, image, idleSuspendMs, deadline });
    },
  };
}
