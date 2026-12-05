import { AsyncLocalStorage } from 'node:async_hooks';

// Never put a remote caller's credential in process.env or shared config.
export const requestContext = new AsyncLocalStorage<{ apiKey: string; remote: boolean }>();
