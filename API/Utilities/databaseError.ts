export function isDuplicateKey(error: unknown) {
  return error instanceof Error && "code" in error && error.code === 11000;
}
