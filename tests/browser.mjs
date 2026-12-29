import { webkit } from 'playwright';

export const launch = () =>
  webkit.launch({
    headless: true,
    executablePath: process.env.WEBKIT_PATH || undefined,
  });
