// Turkish interface copy, laid over the English in ../copy.ts: anything missing here (links, ids) falls back to it.
// server/test/copy.test.ts fails when an English text has no Turkish one or a placeholder is lost.
import { app } from './app';
import { landing } from './landing';
import { pages } from './pages';
import { reference } from './reference';
import { settings } from './settings';
import { setup } from './setup';
import { misc } from './misc';

export const tr = { ...app, pages: { ...setup, ...pages, ...settings }, ...reference, landing, misc };
