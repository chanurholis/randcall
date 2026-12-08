import base from './playwright.config.ts';
export default { ...base, testDir: '/Users/chachanurholis/Workdspaces/AI/randcall/e2e', outputDir: '/private/tmp/claude-501/s/604439525366/scratchpad/out',
  use: { ...base.use, launchOptions: { ...base.use!.launchOptions, executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' } },
  webServer: { ...base.webServer, cwd: '/Users/chachanurholis/Workdspaces/AI/randcall' } };
