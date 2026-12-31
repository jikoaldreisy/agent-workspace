/** An expected failure: the message is shown without a stack trace. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly exitCode: 1 | 2 = 1,
  ) {
    super(message);
    this.name = "UserError";
  }
}

export function usageError(message: string): UserError {
  return new UserError(message, 2);
}
