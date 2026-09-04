import fs from 'fs';
import util from 'util';

const readdir = util.promisify(fs.readdir);
const stat = util.promisify(fs.stat);

export async function getFiles(directory: string, blacklist: string[]);
export async function getFiles(directory: string, whitelist: string[], useWhitelist: boolean);
export async function* getFiles(directory: string, list: string[] = [], useWhitelist?: boolean): AsyncGenerator<string> {
    const files = await readdir(directory);

    for (const file of files) {
        const path = directory + '/' + file;
        const statistics = await stat(path);

        if (statistics.isDirectory()) {
            // (Jameskmonger) I set the default value of `true` here, not sure if it is correct.
            for await (const child of getFiles(path, list, useWhitelist || false)) {
                yield child;
            }
        } else {
            if (!useWhitelist) {
                // blacklist
                const invalid = list.some(item => file === item);

                if (invalid) {
                    continue;
                }
            } else {
                // whitelist
                const invalid = !list.some(item => file.endsWith(item));

                if (invalid) {
                    continue;
                }
            }

            yield path;
        }
    }
}
