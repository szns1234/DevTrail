import { runSuite } from './suite';
runSuite().catch(error => { console.error(error); process.exitCode = 1; });
