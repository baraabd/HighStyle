class CustomError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

export = CustomError;
