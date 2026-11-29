import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.skip(({ isMobile }) => !isMobile, 'Requires a touch device project');
test.use({ serviceWorkers: 'block' });

const panel = (page: Page, id: string) => page.locator(`[data-panel="${id}"]`);
const dock = (page: Page) => page.locator('.mobile-dock');
const cells = (page: Page) => page.locator('.flow [data-box-id] textarea');
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Panels', exact: true });
const action = (page: Page, name: string) => dock(page).getByRole('button', { name, exact: true });
const closePopup = (page: Page) => page.getByRole('button', { name: 'Close popup', exact: true });
const openPanels = (page: Page) => action(page, 'Open panels').tap();
const closePanels = (page: Page) =>
	sidebar(page).getByRole('button', { name: 'Close panels', exact: true }).tap();
const selectPanel = (page: Page, name: string) =>
	sidebar(page).getByRole('button', { name, exact: true }).tap();
const create = (page: Page) => page.getByRole('button', { name: 'New flow', exact: true }).tap();

async function setup(page: Page, preferences: Record<string, number | boolean> = {}) {
	await page.addInitScript((preferences) => {
		if (!localStorage.getItem('settings'))
			localStorage.setItem(
				'settings',
				JSON.stringify({
					isSettings: true,
					version: 4,
					settings: { clickToSelectBoxes: true, transitionSpeed: 0, ...preferences }
				})
			);
	}, preferences);
	await page.goto('/app');
	await expect(page.locator('body')).toHaveClass(/mobile.*coarse|coarse.*mobile/, {
		timeout: 15000
	});
}

async function longPress(cell: Locator) {
	const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0 };
	await cell.dispatchEvent('pointerdown', touch);
	await expect(cell).toHaveJSProperty('readOnly', true);
	await cell.dispatchEvent('pointerup', touch);
	await cell.dispatchEvent('click');
}

test('tap selection, keyboard editing, grouped replies and undo share the same flow', async ({
	page
}) => {
	await setup(page);
	await create(page);
	const first = cells(page).first();
	await first.tap();
	await expect(first).not.toBeFocused();
	await expect(first).toHaveJSProperty('readOnly', true);
	await first.tap();
	await expect(first).toBeFocused();
	await expect(first).toBeEditable();
	await first.fill('First argument');

	await action(page, 'add argument below').tap();
	const second = cells(page).nth(1);
	await expect(second).toBeFocused();
	await second.fill('Second argument');
	await action(page, 'hide keyboard').tap();
	await expect(second).not.toBeFocused();

	await longPress(first);
	await second.tap();
	await expect(action(page, 'done selecting')).toBeVisible();
	await action(page, 'respond to selected cells').tap();
	await expect(cells(page)).toHaveCount(3);
	await expect(page.locator('.groupReplies path')).toHaveCount(1);
	await expect(action(page, 'done selecting')).toHaveCount(0);
	await action(page, 'undo').tap();
	await expect(cells(page)).toHaveCount(2);
	await expect(first).toHaveValue('First argument');
	await expect(second).toHaveValue('Second argument');
	await action(page, 'redo').tap();
	await expect(page.locator('.groupReplies path')).toHaveCount(1);
});

test('dock editing and navigation keep the focused column within view', async ({ page }) => {
	await setup(page, { columnWidth: 500, starredPanel: 4 });
	await create(page);
	const first = cells(page).first();
	await first.tap();
	await first.tap();
	await first.fill('Argument');
	await action(page, 'add response').tap();
	const child = cells(page).nth(1);
	await expect(child).toBeFocused();
	await child.fill('Response');
	await action(page, 'focus parent cell').tap();
	await expect(first).toBeFocused();
	await action(page, 'focus first response').tap();
	await expect(child).toBeFocused();

	await action(page, 'add argument above').tap();
	await expect(cells(page)).toHaveCount(3);
	await action(page, 'focus cell below').tap();
	await expect(cells(page).nth(2)).toBeFocused();
	await action(page, 'focus cell above').tap();
	await expect(cells(page).nth(1)).toBeFocused();
	await action(page, 'Delete selected cell').tap();
	await expect(cells(page)).toHaveCount(2);
	await first.tap();
	await action(page, 'extend selected').tap();
	await expect(page.locator('.flow .extensionIcon')).toHaveCount(1);
	await expect
		.poll(() => page.locator('.flow').evaluate((element) => element.scrollLeft))
		.toBeGreaterThan(0);
	await first.tap();
	await action(page, 'toggle bold').tap();
	await expect(first.locator('..')).toHaveClass(/bold/);
	await action(page, 'Toggle crossed out').tap();
	await expect(first.locator('..')).toHaveClass(/crossed/);
	await action(page, 'Toggle starred argument').tap();
	await expect(first.locator('..').getByLabel('Starred argument')).toBeVisible();
	await action(page, 'toggle folded').tap();
	await expect(child).not.toBeVisible();
});

test('cut and paste move the whole response subtree', async ({ page }) => {
	await setup(page);
	await create(page);
	await cells(page).first().tap();
	await cells(page).first().tap();
	await cells(page).first().fill('Original argument');
	await action(page, 'add response').tap();
	await cells(page).nth(1).fill('Original reply');
	await action(page, 'hide keyboard').tap();
	await cells(page).first().tap();
	await action(page, 'add argument below').tap();
	await cells(page).first().tap();
	await action(page, 'cut cells').tap();
	await expect(cells(page)).toHaveCount(1);
	await cells(page).first().tap();
	await action(page, 'paste cells').tap();
	await expect(cells(page)).toHaveCount(2);
	await expect(cells(page).first()).toHaveValue('Original argument');
	await expect(cells(page).last()).toHaveValue('Original reply');
});

test('the dock clears the simulated keyboard and coarse targets remain reachable', async ({
	page
}) => {
	await setup(page, { buttonSize: 12 });
	await create(page);
	await cells(page).first().tap();
	await cells(page).first().tap();
	const viewportHeight = page.viewportSize()!.height;
	const inset = viewportHeight < 500 ? 90 : 220;
	await page.evaluate((inset) => {
		const viewport = window.visualViewport!;
		Object.defineProperty(viewport, 'height', {
			value: document.documentElement.clientHeight - inset
		});
		viewport.dispatchEvent(new Event('resize'));
	}, inset);
	await expect
		.poll(async () => {
			const rect = (await dock(page).boundingBox())!;
			return rect.y + rect.height;
		})
		.toBeLessThanOrEqual(viewportHeight - inset);
	await expect(cells(page).first()).toBeFocused();
	await action(page, 'add response').tap();
	await expect(cells(page)).toHaveCount(2);
	await expect(cells(page).last()).toBeFocused();
	const controls = await dock(page)
		.getByRole('button')
		.evaluateAll((buttons) => buttons.map((button) => [button.clientWidth, button.clientHeight]));
	expect(controls.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
	const addButton = page.locator('.flow button.add').first();
	await expect(addButton).toHaveCSS('opacity', '1');
	await expect(page.locator('.tooltip')).toHaveCount(0);
});

test('panels stay mounted while switching sides and closing the sheet', async ({ page }) => {
	await setup(page, { timersPanel: 3, transcriptPanel: 4, collaborationPanel: 2, notesPanel: 1 });
	await openPanels(page);
	await selectPanel(page, 'Notes');
	await expect(panel(page, 'notesPanel').locator('.panel-placeholder')).toBeVisible();
	await selectPanel(page, 'Timers');
	await panel(page, 'timersPanel').getByRole('button', { name: 'Start 1AC timer' }).tap();
	await closePanels(page);
	await expect(panel(page, 'timersPanel')).toHaveCount(1);
	await expect(panel(page, 'timersPanel')).toBeHidden();
	const clock = page.getByLabel('Speech time');
	await expect(clock).toBeVisible();
	const initialTime = await clock.textContent();
	await expect(clock).not.toHaveText(initialTime!);
	await openPanels(page);
	await selectPanel(page, 'Transcript');
	await panel(page, 'transcriptPanel')
		.getByRole('textbox', { name: 'Opponent speech document' })
		.fill('Reference speech');
	await selectPanel(page, 'Collaboration');
	await panel(page, 'collaborationPanel')
		.getByRole('button', { name: 'Enable collaboration' })
		.tap();
	await page.getByRole('button', { name: 'host new room' }).tap();
	await closePopup(page).tap();
	await closePanels(page);
	await openPanels(page);
	await expect(
		panel(page, 'collaborationPanel').getByRole('textbox', { name: 'Message your partner' })
	).toBeVisible();
	await selectPanel(page, 'Transcript');
	await expect(
		panel(page, 'transcriptPanel').getByRole('textbox', { name: 'Opponent speech document' })
	).toHaveValue('Reference speech');
	await selectPanel(page, 'Timers');
	await expect(
		panel(page, 'timersPanel').getByRole('button', { name: 'Pause 1AC timer' })
	).toBeVisible();
});

test('popups fit and Settings opens a single group with a way back', async ({ page }) => {
	await setup(page);
	for (const name of ['Help', 'Settings', 'File menu', 'share']) {
		await page.getByRole('button', { name, exact: true }).tap();
		const popup = page.locator('.popups > .top');
		await expect(popup).toBeVisible();
		expect(await popup.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
		expect(
			await popup.evaluate((element) => {
				const rect = element.getBoundingClientRect();
				return (
					rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
				);
			})
		).toBe(true);
		if (name === 'Settings') {
			await page.getByRole('button', { name: 'Controls', exact: true }).tap();
			await expect(page.getByRole('heading', { name: 'Touch navigation buttons' })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeHidden();
			await page.getByRole('button', { name: 'All settings', exact: true }).tap();
			await expect(page.getByRole('button', { name: 'Controls', exact: true })).toBeVisible();
		}
		await closePopup(page).tap();
	}
});

test('a hidden page flushes pending edits before the debounce', async ({ page }) => {
	await setup(page);
	await create(page);
	const first = cells(page).first();
	await first.tap();
	await first.tap();
	await expect(first).toBeFocused();
	await page.evaluate(() => {
		const input = document.querySelector<HTMLTextAreaElement>('.flow textarea')!;
		input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true }));
		input.value = 'Saved immediately on background';
		input.dispatchEvent(new InputEvent('input', { bubbles: true }));
		Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await expect
		.poll(
			() =>
				page.evaluate(() =>
					Object.keys(localStorage).some(
						(key) =>
							key.startsWith('flow:') &&
							localStorage.getItem(key)?.includes('Saved immediately on background')
					)
				),
			{ timeout: 800, intervals: [25, 50, 100] }
		)
		.toBe(true);
});

test('SpeechDrop, Autoflow and the Library support file pickers and tap actions', async ({
	page
}) => {
	const doc = await readFile('test-files/autoflow/headings.docx');
	const saved = JSON.parse(await readFile('test-files/persistancy/Round.json', 'utf8'));
	const importedName = 'Saved argument page';
	saved.nodes[saved.nodes.root.children[0]].value.content = importedName;
	await page.addInitScript(
		({ saved, importedName }) => {
			const key = 'flow:mobile-source';
			localStorage.setItem(key, JSON.stringify(saved));
			const now = new Date().toISOString();
			localStorage.setItem(
				'savedFlows',
				JSON.stringify({
					[key]: {
						title: 'Saved source',
						created: now,
						modified: now,
						flowInfos: [{ content: importedName, invert: false }]
					}
				})
			);
		},
		{ saved, importedName }
	);
	let uploaded = false;
	await page.route('**/api/speechdrop/mobileRoom', async (route) => {
		if (route.request().method() === 'POST')
			uploaded = route.request().postDataBuffer()?.includes('mobile.txt') ?? false;
		await route.fulfill({ json: { files: [{ index: 0, name: 'speech.docx' }], ok: true } });
	});
	await page.route('**/api/speechdrop/mobileRoom/0', (route) =>
		route.fulfill({
			body: doc,
			contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
		})
	);
	await setup(page, {
		speechDropPanel: 1,
		libraryPanel: 4,
		autoflowPanel: 2,
		transcriptPanel: 3,
		replaceEmptyPageOnImport: false
	});
	await create(page);
	await cells(page).first().tap();
	await openPanels(page);
	await selectPanel(page, 'SpeechDrop');
	await panel(page, 'speechDropPanel')
		.getByRole('textbox', { name: 'SpeechDrop room code' })
		.fill('mobileRoom');
	await expect(
		panel(page, 'speechDropPanel').getByRole('button', { name: 'speech.docx', exact: true })
	).toBeVisible();
	await panel(page, 'speechDropPanel')
		.locator('input[type=file]')
		.setInputFiles({
			name: 'mobile.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('A mobile upload')
		});
	await expect.poll(() => uploaded).toBe(true);
	await panel(page, 'speechDropPanel').getByRole('button', { name: 'open in transcript' }).tap();
	await expect(
		panel(page, 'transcriptPanel').getByRole('textbox', { name: 'Opponent speech document' })
	).not.toHaveValue('');
	await selectPanel(page, 'SpeechDrop');
	await panel(page, 'speechDropPanel').getByRole('button', { name: 'open in autoflow' }).tap();
	const blocks = panel(page, 'autoflowPanel').locator('.blocks .panel-row');
	await expect(blocks.first()).toBeVisible();
	await blocks.first().getByRole('button', { name: 'insert into focused cell' }).tap();
	await expect(cells(page).first()).not.toHaveValue('');
	await openPanels(page);
	await blocks.first().getByRole('button', { name: 'copy block to a new page' }).tap();
	await selectPanel(page, 'Flow library');
	await panel(page, 'libraryPanel')
		.locator('.page-row')
		.filter({ has: page.getByRole('button', { name: `Select ${importedName}`, exact: true }) })
		.getByRole('button', { name: 'Add selected pages', exact: true })
		.tap();
	await closePanels(page);
	await expect(
		page
			.getByRole('navigation', { name: 'Mobile flow pages' })
			.getByRole('button', { name: importedName, exact: true })
	).toBeVisible();
});

test('first run enables tap-to-select and the tutorial stays reachable at 360px', async ({
	page
}) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await page.goto('/app');
	const setup = page.getByRole('region', { name: 'Set up Flew', exact: true });
	await expect(setup).toBeVisible();
	await setup.getByRole('button', { name: 'start tutorial' }).tap();
	const tutorial = page.getByRole('region', { name: 'Getting started', exact: true });
	await expect(tutorial).toBeVisible();
	await create(page);
	await expect(tutorial).toContainText('Add flow pages');
	await tutorial.getByRole('button', { name: 'next' }).tap();
	await expect(tutorial).toContainText('Tap a cell');
	const first = cells(page).first();
	await first.tap();
	await expect(first).toHaveJSProperty('readOnly', true);
	await first.tap();
	await expect(first).toBeEditable();
	await expect(first).toBeFocused();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('unsupported tab capture falls back to the microphone and the model stays idle', async ({
	page
}) => {
	await page.addInitScript(() => {
		const capture = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices);
		Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: capture } });
	});
	await setup(page, { transcriptPanel: 2, transcriptSource: 1 });
	await openPanels(page);
	await selectPanel(page, 'Transcript');
	const transcript = panel(page, 'transcriptPanel');
	await expect(transcript.getByRole('button', { name: 'Start transcription' })).toBeVisible();
	await expect(transcript.getByRole('button', { name: 'Transcribe tab audio' })).toHaveCount(0);
	await expect(transcript.getByRole('status')).toContainText('downloads a large speech model');
});

test('large spacing preferences leave room for the flow and dock in landscape', async ({
	page
}) => {
	await page.setViewportSize({ width: 844, height: 390 });
	await setup(page, {
		buttonSize: 50,
		padding: 30,
		gap: 30,
		borderRadius: 30,
		fontSize: 1.5,
		columnWidth: 50
	});
	await create(page);
	const flow = (await page.locator('.grid > .flow').boundingBox())!;
	expect(flow.height).toBeGreaterThanOrEqual(100);
	const rail = (await dock(page).boundingBox())!;
	expect(rail.y + rail.height).toBeLessThanOrEqual(390);
	await cells(page).first().tap();
	await expect(action(page, 'add response')).toBeEnabled();
});

test('the Tabs menu reorders pages with taps', async ({ page }) => {
	await setup(page);
	await create(page);
	const title = page.getByPlaceholder('type name here');
	await title.fill('First page');
	const strip = page.getByRole('navigation', { name: 'Mobile flow pages' });
	await strip.locator('.addTab').getByRole('button', { name: 'neg', exact: true }).tap();
	await title.fill('Second page');
	await openPanels(page);
	await panel(page, 'tabsPanel').getByRole('button', { name: 'Tabs menu' }).tap();
	await page.getByRole('menuitem', { name: 'Move page up' }).tap();
	await closePanels(page);
	const ordered = strip.locator('.tab button');
	await expect(ordered).toHaveText(['Second page', 'First page']);
});
