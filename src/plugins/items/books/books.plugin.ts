import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { BOOK_INTERFACE, NEXT_PAGE, PREVIOUS_PAGE, turnPage } from './book';

/** Turning the pages of whatever book is open (book.ts opens it). */
export default {
    pluginId: 'rs:books',
    hooks: [{ type: 'widget_interaction', widgetIds: BOOK_INTERFACE, childIds: [PREVIOUS_PAGE, NEXT_PAGE], handler: turnPage }],
} satisfies ContentPlugin;
