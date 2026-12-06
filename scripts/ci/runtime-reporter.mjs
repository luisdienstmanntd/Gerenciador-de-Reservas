import { writeFileSync } from 'node:fs';

// Advanced reporter API is pinned and exercised against the installed Vitest.
export default class RuntimeReporter {
    state = { schema: 1, started: false, finalized: false, expectedModules: 0,
        completedModules: 0, unhandledErrors: 0, moduleErrors: 0,
        processTimeout: false, reason: null };
    write() {
        writeFileSync(process.env.CI_RUNTIME_REPORT || '/tmp/vitest-runtime.json',
            JSON.stringify(this.state));
    }
    onInit() { this.write(); }
    onTestRunStart(specifications) {
        this.state.started = true;
        this.state.expectedModules = specifications.length;
        this.write();
    }
    onTestModuleEnd() {
        this.state.completedModules++;
        this.write();
    }
    onProcessTimeout() {
        this.state.processTimeout = true;
        this.write();
    }
    onTestRunEnd(modules, unhandledErrors, reason) {
        this.state.unhandledErrors = unhandledErrors.length;
        this.state.moduleErrors = modules.reduce((count, module) => count
            + module.errors().length
            + [...module.children.allSuites()].reduce((sum, suite) => sum + suite.errors().length, 0), 0);
        this.state.reason = reason;
        this.state.finalized = true;
        this.write();
    }
}
