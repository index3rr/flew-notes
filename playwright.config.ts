import { devices, type PlaywrightTestConfig } from '@playwright/test';

const mobileTests = /mobile\.spec\.ts$/;
const config: PlaywrightTestConfig = {
	use: { baseURL: 'http://localhost:4173' },
	webServer: {
		command: 'npm run build && npm run preview',
		port: 4173
	},
	testDir: 'tests',
	testMatch: /(.+\.)?(test|spec)\.[jt]s/,
	projects: [
		{
			name: 'Chrome',
			testIgnore: mobileTests,
			use: { browserName: 'chromium' }
		},
		{
			name: 'Firefox',
			testIgnore: mobileTests,
			use: { browserName: 'firefox' }
		},
		{
			name: 'WebKit',
			testIgnore: mobileTests,
			use: { browserName: 'webkit' }
		},
		{
			name: 'mobile-chrome',
			testMatch: mobileTests,
			use: { ...devices['Pixel 7'] }
		},
		{
			name: 'mobile-safari',
			testMatch: mobileTests,
			use: { ...devices['iPhone 14'] }
		},
		{
			name: 'mobile-landscape',
			testMatch: mobileTests,
			use: {
				...devices['iPhone 14 landscape'],
				viewport: { width: 844, height: 390 },
				screen: { width: 844, height: 390 }
			}
		}
	]
};

export default config;
