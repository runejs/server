import { watch } from 'chokidar';
import type { Observable } from 'rxjs';
import { Subject } from 'rxjs';

export function watchSource(dir: string): Observable<void> {
    const subject = new Subject<void>();
    const watcher = watch(dir);
    watcher.on('ready', () => {
        watcher.on('all', () => {
            subject.next();
        });
    });

    return subject.asObservable();
}

export function watchForChanges(dir: string, regex: RegExp): void {
    const watcher = watch(dir);
    watcher.on('ready', () => {
        watcher.on('all', () => {
            Object.keys(require.cache).forEach(id => {
                if (regex.test(id)) {
                    delete require.cache[id];
                }
            });
        });
    });
}
