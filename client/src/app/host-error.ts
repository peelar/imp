// Why a stream or a call to the host failed (live.ts), apart so a screen can tell a refusal that wants the person to
// sign in from any other failure.

/** Why a stream or a call failed: `signedOut` when Imp's cloud wants this Mac signed in. */
export class HostError extends Error {
  readonly signedOut: boolean;

  constructor(message: string, signedOut = false) {
    super(message);
    this.name = "HostError";
    this.signedOut = signedOut;
  }
}
