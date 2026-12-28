/** OpenUI mounts its inspector by itself in development. Imported before it, this says no. */
const flags = globalThis as unknown as Record<symbol, boolean>
flags[Symbol.for('openui.devtools.autoMount')] = true
export {}
