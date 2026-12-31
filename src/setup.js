// The common base with the data of this app. Everything that shows a text imports `say` from here (`t` is a time in this app).
import { createBase } from './common/base.js';
import { TEXTS } from './i18n.js';
import { appVersion, openUrl } from './host.js';

export const REPO = 'alejandrodeveloper7/ClipForge';
/** Variables of styles.css that follow the background color. */
const GREYS = 'bg panel panel2 line line2 dim faint field hover hover-line press on track dash toast toast-line thumb'.split(' ');
let changed = () => {};
/** `fn(name)` runs when the person changes the language or a color. */
export const onBaseChange = (fn) => { changed = fn; };
export const base = createBase({ app: 'ClipForge', repo: REPO, texts: TEXTS, greys: GREYS, version: await appVersion(), openUrl, onChange: (name) => changed(name) });
export const say = base.t;
