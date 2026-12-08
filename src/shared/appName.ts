/**
 * The product's name as people see it: the macOS menu (and its About, Hide and
 * Quit items), window titles, and the packaged app. Keep electron-builder.yml's
 * `productName` equal to this; `test/app-name.test.cjs` holds them together.
 */
export const APP_NAME = "MiaOfficeManager";

/** The house this app belongs to, lettered on the office floor in every
 *  install. A proper name, never translated. */
export const PROGRAM_MARK = 'MantisWare';

/** Where the program mark leads, opened in the browser. */
export const PROGRAM_URL = 'https://mantisware.co.za';

/** The mark's full name, shown when the pointer rests on it. */
export const PROGRAM_TITLE = 'MantisWare';

/** Who made the app: lettered on the platform's other side, mirroring the
 *  program mark (owner, 2026-12-06); a proper name, never translated. */
export const AUTHOR_MARK = 'MantisWare';

/** Where the author mark leads, opened in the browser. */
export const AUTHOR_URL = 'https://mantisware.co.za';

/** The author mark's full name, shown when the pointer rests on it. */
export const AUTHOR_TITLE = 'Waldo Marais';

/** Copyright line for the macOS About panel and the packaged app. */
export const COPYRIGHT = 'Copyright © 2026 MantisWare';

/** Short credits line for About: who makes the product. */
export const CREDITS = 'A MantisWare product by Waldo Marais';

/** The product website. */
export const PRODUCT_URL = 'https://miaofficemanager.com';

/** Short brand line for About (style guide). */
export const SLOGAN = 'Your office, in view.';

/** The dry tagline under the slogan. */
export const TAGLINE = 'Mia runs the office. You run the business.';

/** The data folder under Application Support. Pinned explicitly so a future
 *  rename of the app never moves it (Electron would otherwise derive the folder
 *  from the name and start empty). Was `munder-difflin`; the owner chose a clean
 *  folder over carrying old data forward (2026-09-24). */
export const APP_DATA_DIR = 'miaofficemanager';

/** The URL scheme the app registers for shareable hires
 *  (`miaofficemanager://hire?src=<https-url>`). Was `munderdifflin://`, which the
 *  upstream project's website links to; claiming it would have opened this app
 *  on their hire gallery's links (owner, 2026-09-24). */
export const APP_URL_SCHEME = 'miaofficemanager';
