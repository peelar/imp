// Putting the owner's keys on a request of an app's or of the host's own, where no mitmproxy runs: Imp's cloud
// (cloud/src/keys.ts). It does for one whole request what inject.py does in mitmproxy: each rule for the request's
// host sets its header with the key, a key's stand-in anywhere in the headers becomes the key, a connection's key
// (onlyFor) goes only on that connection's requests and, without a header, only where the request holds its stand-in
// (in its body too), and every key is taken out of the answer's headers and body. Each use is recorded. With
// inject.py and the sign-ins (logins.ts), this is the only code that reads a value back (AGENTS.md).
//
// No redirect is followed, the answer is cut off past MAX_BODY, and a request that takes longer than TIMEOUT_MS fails.
import type { AppAnswer, AppRequest } from "./app-fetch.ts";
import type { EgressRule, EgressRules, EgressUse } from "./egress-proxy.ts";

const MAX_BODY = 5 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

/** Headers an app may not set: the connection's own, the proxy's, and the ones the host uses. */
const DROPPED =
  /^(host|connection|keep-alive|content-length|transfer-encoding|upgrade|te|trailer|accept-encoding|proxy-.*|x-imp-.*)$/i;

export type InjectOptions = {
  readonly rules: EgressRules;
  /** A key's value, read from the vault for this one request. */
  readonly value: (name: string) => Promise<string>;
  readonly onUse: (use: EgressUse) => void;
};

/** A key read for a request: its name, value and stand-in. */
type Used = {
  readonly name: string;
  readonly value: string;
  readonly standIn: string;
  /** A connection's key, which may stand in the request's body too. */
  readonly inBody: boolean;
};

function replaceAll(
  text: string,
  pairs: readonly (readonly [string, string])[]
) {
  let done = text;

  for (const [from, to] of pairs) {
    if (from !== "") {
      done = done.replaceAll(from, to);
    }
  }

  return done;
}

type Applying = {
  readonly rules: EgressRules;
  readonly host: string;
  /** The app or connection the request is for. */
  readonly label: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly body: string;
};

/** The rules that put a key on this request: a connection's only on its own requests, a headerless one only where its stand-in is. */
function applying({
  rules,
  host,
  label,
  headers,
  body,
}: Applying): EgressRule[] {
  const carries = (rule: EgressRule) => {
    const standIn = rules.standIns[rule.secret] ?? "";

    return (
      standIn !== "" &&
      ([...headers.values()].some((value) => value.includes(standIn)) ||
        (Boolean(rule.onlyFor) && body.includes(standIn)))
    );
  };

  return (rules.hosts[host.toLowerCase()] ?? []).filter(
    (rule) =>
      (!rule.onlyFor || rule.onlyFor === label) &&
      (rule.header !== "" || carries(rule))
  );
}

/** The request's headers as an app may send them, by lowercase name, with Imp's own User-Agent unless it has one. */
function headersOf(request: AppRequest) {
  const headers = new Map([["user-agent", `Imp app ${request.app}`]]);

  for (const [name, value] of Object.entries(request.headers)) {
    if (!DROPPED.test(name)) {
      headers.set(name.toLowerCase(), value);
    }
  }

  headers.set("accept-encoding", "identity");

  return headers;
}

/** Reads the answer whole, refused past MAX_BODY. */
async function bodyOf(response: Response) {
  const tooBig = new Error(`The answer is over ${MAX_BODY / 1024 / 1024} MB.`);

  if (Number(response.headers.get("content-length") ?? 0) > MAX_BODY) {
    await response.body?.cancel();

    throw tooBig;
  }

  const bytes = await response.arrayBuffer();

  if (bytes.byteLength > MAX_BODY) {
    throw tooBig;
  }

  return new TextDecoder().decode(bytes);
}

const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

/** The request with its keys put on: its headers and body, and the keys it carries; or why a key couldn't be read. */
async function withKeys(
  request: AppRequest,
  { rules, value }: InjectOptions
): Promise<
  | {
      readonly headers: Map<string, string>;
      readonly body: string;
      readonly used: Used[];
    }
  | { readonly failed: string; readonly error: string }
> {
  const headers = headersOf(request);

  const rulesHere =
    request.secret === undefined
      ? []
      : applying({
          rules,
          host: new URL(request.url).hostname,
          label: request.app,
          headers,
          body: request.body,
        });

  // Each key is read for this request alone.
  const read = await Promise.allSettled(
    rulesHere.map(async (rule) => await value(rule.secret))
  );

  const used: Used[] = [];

  for (const [i, rule] of rulesHere.entries()) {
    const key = read[i];

    if (key?.status !== "fulfilled") {
      return {
        failed: rule.secret,
        error: `Imp could not read the secret ${rule.secret}: ${why(key?.reason)}`,
      };
    }

    if (rule.header !== "") {
      const credential = rule.basicUser
        ? btoa(`${rule.basicUser}:${key.value}`)
        : key.value;

      headers.set(rule.header.toLowerCase(), `${rule.prefix}${credential}`);
    }

    used.push({
      name: rule.secret,
      value: key.value,
      standIn: rules.standIns[rule.secret] ?? "",
      inBody: Boolean(rule.onlyFor),
    });
  }

  const into = used.map((key) => [key.standIn, key.value] as const);

  for (const [name, text] of headers) {
    headers.set(name, replaceAll(text, into));
  }

  // The host's own request for a connection may hold a stand-in in its body, such as a refresh token.
  const body = replaceAll(
    request.body,
    used.flatMap((key) =>
      key.inBody ? [[key.standIn, key.value] as const] : []
    )
  );

  return { headers, body, used };
}

/** Sends `request`, with the keys its rules name put on it when it names one, and every key taken out of the answer. */
export async function sendWithKeys(
  request: AppRequest,
  options: InjectOptions
): Promise<AppAnswer> {
  const url = new URL(request.url);

  const use = (name: string, status: number, error: string) => {
    options.onUse({
      secret: name,
      method: request.method,
      host: url.hostname,
      path: url.pathname.slice(0, 200),
      status,
      error,
      app: request.app,
    });
  };

  const keyed = await withKeys(request, options);

  if ("failed" in keyed) {
    use(keyed.failed, 502, keyed.error);

    return {
      status: 502,
      headers: { "content-type": "text/plain" },
      body: keyed.error,
    };
  }

  const { headers, body, used } = keyed;
  let response: Response;

  try {
    response = await fetch(url, {
      method: request.method,
      headers: Object.fromEntries(headers),
      ...(body !== "" && { body }),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    for (const key of used) {
      use(key.name, 0, why(cause));
    }

    throw new Error(`${url.hostname} could not be reached: ${why(cause)}`, {
      cause,
    });
  }

  const out = used.map((key) => [key.value, key.standIn] as const);

  const answer = {
    status: response.status,
    headers: Object.fromEntries(
      [...response.headers].map(([name, text]) => [name, replaceAll(text, out)])
    ),
    body: replaceAll(await bodyOf(response), out),
  };

  for (const key of used) {
    use(key.name, response.status, "");
  }

  return answer;
}
