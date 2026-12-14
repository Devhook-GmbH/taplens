import type { Messages } from '@taplens/shared/i18n';
import type { enAccount } from './account/en';
import type { en } from './en';

export type ExtensionMessages = Messages<typeof en>;
export type AccountMessages = Messages<typeof enAccount>;
