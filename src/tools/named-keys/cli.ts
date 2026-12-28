import { faultsOf, namedInPlugins, registers } from './registers';

/** node dist/tools/named-keys/cli.js: the keys the plugins name that no register of the server has, or one of another kind. Exits 1 on any. */
void registers().then(known => {
    const named = namedInPlugins();
    const faults = faultsOf(named, known);
    faults.forEach(fault => console.log(fault));
    console.log(`${named.length} keys named in src/plugins, ${faults.length} at fault.`);
    process.exit(faults.length ? 1 : 0);
});
