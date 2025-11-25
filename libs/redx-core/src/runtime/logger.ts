export class RedxLogger {
  log(message: string, ...meta: unknown[]): void {
    // Simple console logger; can be upgraded to pino later.
    console.log(message, ...meta);
  }

  warn(message: string, ...meta: unknown[]): void {
    console.warn(message, ...meta);
  }

  error(message: string | Error, ...meta: unknown[]): void {
    if (message instanceof Error) {
      console.error(message.message, message.stack, ...meta);
    } else {
      console.error(message, ...meta);
    }
  }
}
