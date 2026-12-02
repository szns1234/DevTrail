import { app } from 'electron';
import { runSuite } from './suite';
app.whenReady().then(async () => { await runSuite(); app.exit(0); }).catch(error => { console.error(error); app.exit(1); });
