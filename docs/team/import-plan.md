# Team source import

The original project code was provided by Leonid. These five parts import that existing code into this repository. The person who uploads a part is responsible for that import. This table does not say that each person originally wrote those files.

| Part | Member      | Files                                         |
| ---- | ----------- | --------------------------------------------- |
| 01   | Leonid      | Setup, docs, pictures, exports and test tools |
| 02   | Nurmuhammed | City data and A* paths                        |
| 03   | Artur       | Fleet planner                                 |
| 04   | Maxim       | Simulation, worker and road controls          |
| 05   | Alexander   | Interface, settings editor and CI workflow    |

Part 01 goes first. Parts 02, 03 and 04 use separate branches and may be imported in parallel after part 01. Merge these three parts before importing part 05. Part 05 adds the interface and the unchanged CI workflow last, when all app files are present.

During the import, some files and their dependencies are still missing. A partial repository is not a complete app. Do not remove imports or weaken tests to hide this. The full app can be built and tested after all five parts are merged.

The source files must match the hashes in import-manifest.json. Importing the same files again is a no-op. Stop if a path already has different content; keep any newer work safe. These imports do not fix known issues in the original prototype.

## Later changes

The manifest records the original five source imports. Later fixes and benchmark v2 support are normal project changes. Their files are not expected to match the old import hashes.
