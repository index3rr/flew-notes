import config from './playwright.config';
import fs from 'node:fs';
import path from 'node:path';

const root = process.env.PLAYWRIGHT_BROWSERS_PATH!;
const binary = (prefix: string, suffix: string) =>
	path.join(root, fs.readdirSync(root).find((name) => name.startsWith(prefix))!, suffix);

const executablePaths = {
	chromium: binary('chromium-', 'chrome-linux64/chrome'),
	firefox: binary('firefox-', 'firefox/firefox'),
	webkit: binary('webkit-', 'pw_run.sh')
};

export default {
	...config,
	workers: 3,
	projects: config.projects?.map((project) => ({
		...project,
		use: {
			...project.use,
			launchOptions: {
				...project.use?.launchOptions,
				executablePath:
					executablePaths[project.use?.browserName ?? project.use?.defaultBrowserType ?? 'chromium']
			}
		}
	}))
};
