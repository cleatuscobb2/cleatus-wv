/** Why a reel can't be shown or made, in words fit to show. */
export class ReelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReelError';
  }
}

/** `work`, or `late` thrown when it takes longer than `secs`: nothing here may leave a person watching a bar that never moves. */
export function inTime<T>(work: Promise<T>, secs: number, late: () => Error): Promise<T> {
  return new Promise((ok, no) => {
    const clock = setTimeout(() => no(late()), secs * 1000);
    work.then(ok, no).finally(() => clearTimeout(clock));
  });
}
