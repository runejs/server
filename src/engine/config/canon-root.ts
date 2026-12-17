import { join } from 'path';

/**
 * Where the quest canon lives: the dynamic quests, and what a running server writes beside them (quest items' and
 * live items' numbers, live item edits, the registries' live layers). On the deployed server it is a volume the
 * server writes; `deploy/host/canon.sh pull` copies it into a checkout to commit.
 */
export const canonRoot = (): string => process.env.RUNEJS_DYNAMIC_QUESTS || join('data', 'quests', 'dynamic');
