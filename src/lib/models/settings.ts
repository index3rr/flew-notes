import { panelIds, panelNames } from './panels';
import { trackSettingChanged, setFunMode } from './telemetry';

export const SETTINGS_VERSION = 4;

type SettingBasic<T> = {
	name: string;
	value: T;
	auto: T;
	type: string;
	info?: string;
	visibilityCondition?: () => boolean;
};
type ToggleSetting = SettingBasic<boolean> & {
	type: 'toggle';
};
type RadioSetting = SettingBasic<number> & {
	type: 'radio';
	detail: {
		options: string[];
		customOption?: boolean;
		customOptionValue?: string;
	};
};
type SliderSetting = SettingBasic<number> & {
	type: 'slider';
	detail: {
		min: number;
		max: number;
		step: number;
		hue?: boolean;
	};
};
export type Hexcode = `#${string}`;
type TextSetting = SettingBasic<string> & { type: 'text' };
type ColorSetting = SettingBasic<Hexcode> & {
	type: 'color';
};
export type SaveableSettings = {
	settings: { [key: string]: number | boolean | string | Hexcode };
	isSettings: boolean;
	version: number;
};
export type Setting = ToggleSetting | RadioSetting | SliderSetting | ColorSetting | TextSetting;
class Settings {
	data: { [key: string]: Setting };
	callbacks: { [key: string]: ((key: string) => void)[] } = { any: [] };
	funIntervals: ReturnType<typeof setInterval>[] = [];
	constructor(settings: { [key: string]: Setting }) {
		this.data = settings;
	}
	init() {
		this.loadFromLocalStorage();
	}
	private validValue(setting: Setting, value: unknown): Setting['value'] {
		switch (setting.type) {
			case 'toggle':
				return typeof value === 'boolean' ? value : setting.auto;
			case 'text':
				return typeof value === 'string' ? value : setting.auto;
			case 'color':
				return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
					? (value as Hexcode)
					: setting.auto;
			case 'radio': {
				const count = setting.detail.options.length + (setting.detail.customOption ? 1 : 0);
				return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < count
					? value
					: setting.auto;
			}
			case 'slider':
				return typeof value === 'number' && Number.isFinite(value)
					? Math.max(setting.detail.min, Math.min(setting.detail.max, value))
					: setting.auto;
		}
	}
	setValue(key: string, value: boolean | number | string): void {
		if (!Object.prototype.hasOwnProperty.call(this.data, key)) return;
		value = this.validValue(this.data[key], value);
		const changed = this.data[key].value !== value;
		this.data[key].value = value;
		if (key === 'funMode') {
			if (value) {
				this.startFunMode();
			} else {
				this.stopFunMode();
			}
		}
		if (this.callbacks[key]) {
			for (const callback of this.callbacks[key]) {
				callback(key);
			}
		}
		for (const callback of this.callbacks['any']) {
			callback(key);
		}
		if (changed && key !== 'telemetry' && key !== 'funMode' && this.data[key].type !== 'text') {
			trackSettingChanged(key, value);
		}
	}
	startFunMode() {
		this.stopFunMode();
		setFunMode(true);
		this.setValue('colorTheme', 3);
		for (const key in this.data) {
			const s = this.data[key];
			if (key === 'maxLocalSaves' || key === 'transcriptModel') continue;
			if (s.type === 'slider') {
				const speed = 0.5 + Math.random() * 2;
				const min = s.detail.min;
				const max = s.detail.max;
				const mid = (min + max) / 2;
				const range = (max - min) / 2;
				this.funIntervals.push(
					setInterval(() => {
						const t = Date.now() / 1000;
						this.setValue(key, +(mid + Math.sin((t * Math.PI * 2) / speed) * range).toFixed(2));
					}, 16)
				);
			}
		}
		this.funIntervals.push(
			setInterval(() => {
				if (!(this.data.funMode.value as boolean)) return;
				const keys = Object.keys(this.data).filter(
					(k) =>
						this.data[k].type !== 'slider' &&
						k !== 'funMode' &&
						k !== 'colorTheme' &&
						k !== 'telemetry' &&
						k !== 'transcriptModel' &&
						k !== 'speechDropPromo'
				);
				if (keys.length === 0) return;
				const k = keys[Math.floor(Math.random() * keys.length)];
				const s = this.data[k];
				if (s.type === 'toggle') {
					this.setValue(k, Math.random() < 0.5);
				} else if (s.type === 'radio') {
					this.setValue(k, Math.floor(Math.random() * s.detail.options.length));
				} else if (s.type === 'color') {
					const r = Math.floor(Math.random() * 256)
						.toString(16)
						.padStart(2, '0');
					const g = Math.floor(Math.random() * 256)
						.toString(16)
						.padStart(2, '0');
					const b = Math.floor(Math.random() * 256)
						.toString(16)
						.padStart(2, '0');
					this.setValue(k, ('#' + r + g + b) as Hexcode);
				}
			}, 10)
		);
	}
	stopFunMode() {
		for (const interval of this.funIntervals) {
			clearInterval(interval);
		}
		this.funIntervals = [];
		setFunMode(false);
	}
	subscribe(keys: string[], callback: (key: string) => void): () => void {
		for (const key of keys) {
			if (!this.callbacks[key]) {
				this.callbacks[key] = [];
			}
			this.callbacks[key].push(callback);
			callback(key);
		}
		return () => {
			for (const key of keys) {
				this.callbacks[key] = this.callbacks[key].filter((el) => el != callback);
			}
		};
	}
	convertSettingsToJson(includeDefaults?: boolean): string {
		const jsonSettingsData: { [key: string]: number | boolean | string | Hexcode } = {};
		for (const key of Object.keys(this.data)) {
			// fun mode should never be saved
			if (key === 'funMode') continue;
			if (this.data[key].value != this.data[key].auto || includeDefaults) {
				jsonSettingsData[key] = this.data[key].value;
				if (this.data[key].type == 'radio') {
					const setting = this.data[key] as RadioSetting;
					if (setting.detail.customOptionValue) {
						jsonSettingsData[key + 'Custom'] = setting.detail.customOptionValue;
					}
				}
			}
		}

		const jsonData: SaveableSettings = {
			settings: jsonSettingsData,
			isSettings: true,
			version: SETTINGS_VERSION
		};

		return JSON.stringify(jsonData);
	}
	parseJsonToSettings(jsonData: unknown) {
		if (!jsonData || typeof jsonData !== 'object' || Array.isArray(jsonData)) return;
		const data = jsonData as Record<string, unknown>;
		if (
			data.isSettings !== true ||
			!data.settings ||
			typeof data.settings !== 'object' ||
			Array.isArray(data.settings)
		)
			return;
		const values = { ...(data.settings as Record<string, unknown>) };
		const version = typeof data.version === 'number' ? data.version : 0;
		// Keep existing preferences; old content-upload tiers become anonymous usage only.
		if (version < 4) {
			if (values.telemetry == null) values.telemetry = 2;
			else if (values.telemetry === 3 || values.telemetry === 4) values.telemetry = 2;
			delete values.showSaveButton;
		}
		const migrateNotesPanel =
			version < 2 &&
			(values.showSideDoc === true || values.notesPanel === 1 || values.notesPanel === 2);
		for (const key of Object.keys(values)) {
			if (key === 'funMode' || !Object.prototype.hasOwnProperty.call(this.data, key)) continue;
			const setting = this.data[key];
			if (
				setting.type === 'radio' &&
				setting.detail.customOption &&
				typeof values[key + 'Custom'] === 'string'
			) {
				setting.detail.customOptionValue = values[key + 'Custom'] as string;
			}
			this.setValue(key, this.validValue(setting, values[key]));
		}
		if (version < 2 && values.notesPanel == null)
			this.setValue('notesPanel', values.showSideDoc === true ? 2 : 0);
		if (migrateNotesPanel) this.setValue('notesPanel', 2);
		if (version < 2 && values.timersPanel == null) this.setValue('timersPanel', 1);
		// Version 2 omitted its default panel positions from saved settings.
		if (version === 2) {
			if (values.notesPanel == null) this.setValue('notesPanel', 2);
			if (values.coveragePanel == null) this.setValue('coveragePanel', 2);
			if (values.timersPanel == null) this.setValue('timersPanel', 1);
		}
		if (version < SETTINGS_VERSION) this.saveToLocalStorage();
	}

	saveToLocalStorage() {
		try {
			localStorage.setItem('settings', this.convertSettingsToJson());
			return true;
		} catch {
			// Settings closes during Svelte's update cycle. A full/blocked storage area
			// must not interrupt component teardown and leave every control unresponsive.
			return false;
		}
	}
	loadFromLocalStorage() {
		let settingsData: unknown;
		try {
			const raw = localStorage.getItem('settings');
			if (!raw) return;
			settingsData = JSON.parse(raw);
		} catch {
			// A damaged settings entry must not prevent the app and its saved flows from opening.
			try {
				localStorage.removeItem('settings');
			} catch {
				/* Storage may be unavailable. */
			}
			return;
		}
		this.parseJsonToSettings(settingsData);
	}

	resetToAuto() {
		for (const key in this.data) {
			this.setValue(key, this.data[key].auto);
		}
	}
	randomize() {
		for (const key in this.data) {
			// never randomize fun mode or telemetry (gdpr)
			if (
				key === 'funMode' ||
				key === 'telemetry' ||
				key === 'maxLocalSaves' ||
				key === 'transcriptModel' ||
				key === 'speechDropPromo'
			)
				continue;
			const setting = this.data[key];
			if (setting.type == 'slider') {
				this.setValue(
					key,
					setting.detail.min + Math.random() * (setting.detail.max - setting.detail.min)
				);
			} else if (setting.type == 'radio') {
				this.setValue(key, Math.floor(Math.random() * setting.detail.options.length));
			} else if (setting.type == 'toggle') {
				this.setValue(key, Math.random() < 0.5);
			} else if (setting.type == 'color') {
				const r = Math.floor(Math.random() * 256)
					.toString(16)
					.padStart(2, '0');
				const g = Math.floor(Math.random() * 256)
					.toString(16)
					.padStart(2, '0');
				const b = Math.floor(Math.random() * 256)
					.toString(16)
					.padStart(2, '0');
				this.setValue(key, ('#' + r + g + b) as Hexcode);
			}
		}
	}
}
export const settings: Settings = new Settings({
	debateStyle: {
		name: 'Debate style',
		type: 'radio',
		value: 0,
		auto: 0,
		detail: {
			options: [
				'Policy',
				'Public Forum',
				'Lincoln Douglas',
				'Congress',
				'World Schools',
				'Big Questions',
				'NOF SPAR',
				'Parli',
				'Classic',
				'British Parliamentary',
				'International Public Policy Forum',
				'Extemp Debate'
			]
		},
		info: "Already created flows won't be affected by this setting"
	},
	LDSubstyle: {
		name: 'Debate substyle',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: {
			options: ['Classical', 'TOC Circuit']
		},
		visibilityCondition: () => {
			return settings.data.debateStyle.value == 2;
		}
	},
	colorTheme: {
		name: 'Color theme',
		type: 'radio',
		value: 0,
		auto: 0,
		detail: {
			options: ['System default', 'Light theme', 'Dark theme', 'Custom theme']
		}
	},
	customBackgroundBack: {
		name: 'Back background',
		type: 'color',
		value: '#1a1a1a',
		auto: '#1a1a1a',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackground: {
		name: 'Background',
		type: 'color',
		value: '#292929',
		auto: '#292929',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundIndent: {
		name: 'Highlighted background',
		type: 'color',
		value: '#3d3d3d',
		auto: '#3d3d3d',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundActive: {
		name: 'Clicked background',
		type: 'color',
		value: '#4d4d4d',
		auto: '#4d4d4d',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundSecondary: {
		name: 'Background',
		type: 'color',
		value: '#2e2e2e',
		auto: '#2e2e2e',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundSecondaryIndent: {
		name: 'Highlighted background',
		type: 'color',
		value: '#474747',
		auto: '#474747',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundSecondaryActive: {
		name: 'Clicked background',
		type: 'color',
		value: '#374143',
		auto: '#374143',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundAccentIndent: {
		name: 'Accent',
		type: 'color',
		value: '#3d565c',
		auto: '#3d565c',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundAccentActive: {
		name: 'Clicked accent',
		type: 'color',
		value: '#3d565c',
		auto: '#3d565c',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundAccentSecondaryIndent: {
		name: 'Accent',
		type: 'color',
		value: '#373737',
		auto: '#373737',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customBackgroundAccentSecondaryActive: {
		name: 'Clicked accent',
		type: 'color',
		value: '#3d3d3d',
		auto: '#3d3d3d',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customText: {
		name: 'Text',
		type: 'color',
		value: '#cccccc',
		auto: '#cccccc',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextSelect: {
		name: 'Selection',
		type: 'color',
		value: '#4d4d4d',
		auto: '#4d4d4d',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextWeak: {
		name: 'Weak text',
		type: 'color',
		value: '#808080',
		auto: '#808080',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccent: {
		name: 'Aff text',
		type: 'color',
		value: '#addeeb',
		auto: '#addeeb',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccentSelect: {
		name: 'Aff selection',
		type: 'color',
		value: '#0b4f60',
		auto: '#0b4f60',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccentWeak: {
		name: 'Aff weak text',
		type: 'color',
		value: '#6c8b93',
		auto: '#6c8b93',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccentSecondary: {
		name: 'Neg text',
		type: 'color',
		value: '#ebc8ad',
		auto: '#ebc8ad',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccentSecondarySelect: {
		name: 'Neg selection',
		type: 'color',
		value: '#60300b',
		auto: '#60300b',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customTextAccentSecondaryWeak: {
		name: 'Weak neg text',
		type: 'color',
		value: '#937d6c',
		auto: '#937d6c',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColor: {
		name: 'Selected lines',
		type: 'color',
		value: '#6b6b6b',
		auto: '#6b6b6b',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColorFade: {
		name: 'Unselected Lines',
		type: 'color',
		value: '#525252',
		auto: '#525252',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColorAccent: {
		name: 'Aff selected lines',
		type: 'color',
		value: '#408596',
		auto: '#408596',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColorAccentFade: {
		name: 'Aff highlighted lines',
		type: 'color',
		value: '#3d5e66',
		auto: '#3d5e66',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColorAccentSecondary: {
		name: 'Neg selected lines',
		type: 'color',
		value: '#966540',
		auto: '#966540',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customColorAccentSecondaryFade: {
		name: 'Neg highlighted lines',
		type: 'color',
		value: '#664f3d',
		auto: '#664f3d',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		}
	},
	customScrollbarThumb: {
		name: 'Scrollbar thumb',
		type: 'color',
		value: '#808080',
		auto: '#808080',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		},
		info: 'Only works with custom scrollbars enabled'
	},
	customScrollbarThumbHover: {
		name: 'Hovered scrollbar thumb',
		type: 'color',
		value: '#8c8c8c',
		auto: '#8c8c8c',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		},
		info: 'Only works with custom scrollbars enabled'
	},
	customScrollbarBackground: {
		name: 'Scrollbar background',
		type: 'color',
		value: '#1a1a1a',
		auto: '#1a1a1a',
		visibilityCondition: () => {
			return settings.data.colorTheme.value == 3;
		},
		info: 'Only works with custom scrollbars enabled'
	},
	columnWidth: {
		name: 'Column width',
		type: 'slider',
		value: 150,
		auto: 150,
		detail: {
			min: 50,
			max: 300,
			step: 1
		}
	},
	accentHue: {
		name: 'Primary color hue',
		type: 'slider',
		value: 192,
		auto: 192,
		detail: {
			min: 0,
			max: 360,
			step: 1,
			hue: true
		},
		info: 'This color will be used for aff',
		visibilityCondition: () => {
			return settings.data.colorTheme.value != 3;
		}
	},
	accentSecondaryHue: {
		name: 'Secondary color hue',
		type: 'slider',
		value: 26,
		auto: 26,
		detail: {
			min: 0,
			max: 360,
			step: 1,
			hue: true
		},
		info: 'This color will be used for neg',
		visibilityCondition: () => {
			return settings.data.colorTheme.value != 3;
		}
	},
	transitionSpeed: {
		name: 'Transition duration',
		type: 'slider',
		value: 300,
		auto: 300,
		detail: {
			min: 0,
			max: 1000,
			step: 1
		}
	},
	useTooltips: {
		name: 'Use tooltips',
		type: 'toggle',
		value: true,
		auto: true
	},
	fontSize: {
		name: 'Font size',
		type: 'slider',
		value: 0.9,
		auto: 0.9,
		detail: {
			min: 0.2,
			max: 2,
			step: 0.01
		}
	},
	fontWeight: {
		name: 'Font weight',
		type: 'slider',
		value: 300,
		auto: 300,
		detail: {
			min: 100,
			max: 900,
			step: 50
		}
	},
	fontWeightBold: {
		name: 'Font weight bold',
		type: 'slider',
		value: 700,
		auto: 700,
		detail: {
			min: 100,
			max: 900,
			step: 50
		}
	},
	fontFamily: {
		name: 'Font',
		type: 'radio',
		value: 0,
		auto: 0,
		detail: {
			options: ['Merriweather Sans', 'Helvetica', 'Georgia', 'Courier New'],
			customOption: true,
			customOptionValue: ''
		},
		info: 'Type in a custom font name if it is installed on your computer'
	},
	buttonSize: {
		name: 'Button size',
		type: 'slider',
		value: 20,
		auto: 20,
		detail: {
			min: 10,
			max: 50,
			step: 1
		}
	},
	lineWidth: {
		name: 'Line width',
		type: 'slider',
		value: 4,
		auto: 4,
		detail: {
			min: 0,
			max: 8,
			step: 1
		}
	},
	borderRadius: {
		name: 'Border radius',
		type: 'slider',
		value: 8,
		auto: 8,
		detail: {
			min: 0,
			max: 30,
			step: 1
		}
	},
	padding: {
		name: 'Padding',
		value: 8,
		auto: 8,
		type: 'slider',
		detail: {
			min: 0,
			max: 30,
			step: 1
		}
	},
	gap: {
		name: 'Grid gap',
		value: 8,
		auto: 8,
		type: 'slider',
		detail: {
			min: 0,
			max: 30,
			step: 1
		}
	},
	sidebarWidth: {
		name: 'Left panel width',
		value: 184,
		auto: 184,
		type: 'slider',
		detail: {
			min: 50,
			max: 500,
			step: 1
		}
	},
	showUndoRedoButtons: {
		name: 'Undo/redo buttons',
		value: true,
		auto: true,
		type: 'toggle'
	},
	showBoxCreationButtons: {
		name: 'Cell creation/deletion buttons',
		value: true,
		auto: true,
		type: 'toggle'
	},
	showQuickExtensionButtons: {
		name: 'Quick extension button',
		value: true,
		auto: true,
		type: 'toggle'
	},
	showBoxFormatButtons: {
		name: 'Cell format buttons',
		value: true,
		auto: true,
		type: 'toggle'
	},
	showNavigationButtons: {
		name: 'Touch navigation buttons',
		value: true,
		auto: true,
		type: 'toggle'
	},
	showFlowLibraryBar: {
		name: 'Show flow library top bar',
		value: true,
		auto: true,
		type: 'toggle'
	},
	maxLocalSaves: {
		name: 'Maximum browser saves',
		value: 20,
		auto: 20,
		type: 'slider',
		info:
			typeof window !== 'undefined' &&
			typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker ===
				'function'
				? "0 = unlimited, this doesn't effect flows in a linked folder"
				: '0 = unlimited',
		detail: { min: 0, max: 500, step: 1 }
	},

	autoflowPanel: {
		name: 'Autoflow',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	transcriptSource: {
		name: 'Transcription audio controls',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Microphone', 'Tab audio', 'Both'] }
	},
	transcriptExport: {
		name: 'Transcript export',
		type: 'radio',
		value: 0,
		auto: 0,
		detail: { options: ['Full transcript', 'Analytics only'] }
	},

	transcriptAnalyticsOnly: {
		name: 'Only show analytics while recording',
		value: false,
		auto: false,
		type: 'toggle'
	},
	timerStartOnPhrase: {
		name: 'Start speech timer on a phrase',
		value: false,
		auto: false,
		type: 'toggle'
	},
	timerStartPhrases: {
		name: 'Timer start phrases',
		value: 'begin, start',
		auto: 'begin, start',
		type: 'text',
		info: 'Separate phrases with commas. Requires transcription.'
	},
	timerExcludeCx: {
		name: 'Exclude CX and prep from automatic starts',
		value: true,
		auto: true,
		type: 'toggle'
	},
	pacingWordWeight: {
		name: 'Weight pacing by cell word count',
		value: false,
		auto: false,
		type: 'toggle'
	},
	cardMirrorPanel: {
		name: 'CardMirror',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	speechDropPromo: {
		name: 'Add Flew Notes promo to uploaded DOCX files',
		value: false,
		auto: false,
		type: 'toggle',
		info: "Appends: your opponent is using flew-notes.netlify.app, the only flowing app that doesn't suck"
	},
	cardMirrorOpenSpeechDrop: {
		name: 'Open SpeechDrop DOCX downloads in connected CardMirror',
		value: true,
		auto: true,
		type: 'toggle'
	},
	libraryPanel: {
		name: 'Flow library',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	transcriptPanel: {
		name: 'Transcript',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	collaborationPanel: {
		name: 'Collaboration',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	tabsPanel: {
		name: 'Tabs',
		value: 1,
		auto: 1,
		type: 'radio',
		detail: {
			options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed']
		}
	},
	timersPanel: {
		name: 'Timers',
		value: 3,
		auto: 3,
		type: 'radio',
		detail: {
			options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed']
		}
	},
	notesPanel: {
		name: 'Notes',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: {
			options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed']
		}
	},
	starredPanel: {
		name: 'Starred arguments',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	coveragePanel: {
		name: 'Coverage',
		value: 0,
		auto: 0,
		type: 'radio',
		info: 'Lists arguments the next speech still has to answer and arguments the other side dropped',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	coverageShowDropped: {
		name: 'Show dropped arguments',
		value: true,
		auto: true,
		type: 'toggle'
	},
	coverageShowExtended: {
		name: 'Show extended arguments',
		value: true,
		auto: true,
		type: 'toggle',
		info: 'Include dropped arguments already extended in this speech.'
	},

	transcriptModel: {
		name: 'Transcription model',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Automatic', 'Fast', 'Balanced', 'Accurate', 'Best'] }
	},
	speechDropPanel: {
		name: 'SpeechDrop',
		value: 0,
		auto: 0,
		type: 'radio',
		detail: { options: ['Off', 'Left', 'Right', 'Left collapsed', 'Right collapsed'] }
	},
	panelWidth: {
		name: 'Right panel width',
		value: 300,
		auto: 300,
		type: 'slider',
		detail: {
			min: 50,
			max: 1000,
			step: 1
		}
	},
	customScrollbar: {
		name: 'Custom scrollbars',
		type: 'toggle',
		value: false,
		auto: false,
		info: 'Reload for these changes to take effect'
	},
	customScrollbarWidth: {
		name: 'Custom scrollbar width',
		value: 6,
		auto: 6,
		type: 'slider',
		detail: {
			min: 1,
			max: 26,
			step: 1
		},
		info: 'Does not work on Firefox'
	},
	consistentEnterBehaviour: {
		name: 'Pressing enter always creates new cell',
		value: false,
		auto: false,
		type: 'toggle',
		info: 'Reload for these changes to take effect'
	},
	tabReturnsToParent: {
		name: 'Pressing tab returns to parent on overrun',
		value: false,
		auto: false,
		type: 'toggle',
		info: 'Reload for these changes to take effect'
	},
	shiftArrowThroughCells: {
		name: 'Shift + arrow selects cells',
		value: true,
		auto: true,
		type: 'toggle'
	},
	dottedLines: {
		name: 'Dotted lines',
		value: true,
		auto: true,
		type: 'toggle'
	},
	timerAutoAdvance: {
		name: 'Select next speech when time ends',
		value: true,
		auto: true,
		type: 'toggle'
	},
	timerStartOnSpeech: {
		name: 'Start speech timer on transcription',
		info: 'Start the selected paused timer when speech matches the opponent document.',
		value: false,
		auto: false,
		type: 'toggle'
	},
	pacingEnabled: {
		name: 'Enable pacing',
		info: "Type ':30' in a cell to fix that cell's allocation at 30 seconds.",
		type: 'toggle',
		value: false,
		auto: false
	},
	pacingGracePeriod: {
		name: 'Grace period (seconds)',
		type: 'slider',
		value: 10,
		auto: 10,
		detail: {
			min: 0,
			max: 60,
			step: 1
		},
		visibilityCondition: () => {
			return settings.data.pacingEnabled.value as boolean;
		}
	},
	telemetry: {
		name: 'Share anonymous diagnostics',
		type: 'radio',
		value: 0,
		auto: 0,
		detail: {
			options: ['None', 'Errors only', 'Errors and usage']
		},
		info: 'Share anonymous errors and usage.'
	},
	replaceEmptyPageOnImport: {
		name: 'Replace the current empty page when importing',
		type: 'toggle',
		value: true,
		auto: true
	},
	autoflowIncludeCites: {
		name: 'Include citations in flowed tags',
		type: 'toggle',
		value: false,
		auto: false
	},
	autoflowCardMirrorControls: {
		name: 'Show CardMirror heading controls',
		type: 'toggle',
		value: false,
		auto: false
	},
	clickToSelectBoxes: {
		name: 'Click to select, click again to edit',
		type: 'toggle',
		value: false,
		auto: false,
		info: 'Drag a selected box to move it with its responses. Double-click or press Enter to edit.'
	},
	...Object.fromEntries(
		panelIds.map((id) => [
			id + 'ShowName',
			{ name: 'Show panel name', type: 'toggle' as const, value: true, auto: true }
		])
	),

	funMode: {
		name: 'Fun mode (EPILEPSY WARNING)',
		type: 'toggle',
		value: false,
		auto: false,
		info: 'SERIOUSLY. DO NOT USE IF YOU ARE SENSITIVE TO FLASHING LIGHTS! This setting may be difficult to disable.'
	}
});

type SettingsGroup = {
	name: string;
	settings: string[];
};
const panelSettings: Partial<Record<(typeof panelIds)[number], string[]>> = {
	tabsPanel: ['replaceEmptyPageOnImport'],
	autoflowPanel: ['autoflowIncludeCites', 'autoflowCardMirrorControls'],
	coveragePanel: ['coverageShowDropped', 'coverageShowExtended'],
	transcriptPanel: [
		'transcriptModel',
		'transcriptSource',
		'transcriptAnalyticsOnly',
		'transcriptExport'
	],
	speechDropPanel: ['cardMirrorOpenSpeechDrop', 'speechDropPromo'],
	libraryPanel: ['showFlowLibraryBar', 'maxLocalSaves'],
	timersPanel: [
		'timerAutoAdvance',
		'timerStartOnSpeech',
		'timerStartOnPhrase',
		'timerStartPhrases',
		'timerExcludeCx',
		'pacingEnabled',
		'pacingWordWeight',
		'pacingGracePeriod'
	]
};
export const settingsGroups: SettingsGroup[] = [
	{
		name: 'General',
		settings: [
			'debateStyle',
			'LDSubstyle',
			'colorTheme',
			'columnWidth',
			'transitionSpeed',
			'useTooltips',
			'telemetry'
		]
	},
	{ name: 'Panels', settings: ['sidebarWidth', 'panelWidth'] },
	...panelIds.map((id) => ({
		name: panelNames[id],
		settings: [id, id + 'ShowName', ...(panelSettings[id] ?? [])]
	})),

	{
		name: 'Colors',
		settings: ['colorTheme', 'accentHue', 'accentSecondaryHue']
	},
	{
		name: 'Background Colors',
		settings: [
			'customBackgroundBack',
			'customBackground',
			'customBackgroundIndent',
			'customBackgroundActive',
			'customBackgroundAccentIndent',
			'customBackgroundAccentActive'
		]
	},
	{
		name: 'Neg Background Colors',
		settings: [
			'customBackgroundSecondary',
			'customBackgroundSecondaryIndent',
			'customBackgroundSecondaryActive',
			'customBackgroundAccentSecondaryIndent',
			'customBackgroundAccentSecondaryActive'
		]
	},
	{
		name: 'Text Colors',
		settings: [
			'customText',
			'customTextSelect',
			'customTextWeak',
			'customTextAccent',
			'customTextAccentSelect',
			'customTextAccentWeak',
			'customTextAccentSecondary',
			'customTextAccentSecondarySelect',
			'customTextAccentSecondaryWeak'
		]
	},
	{
		name: 'Line Colors',
		settings: [
			'customColor',
			'customColorFade',
			'customColorAccent',
			'customColorAccentFade',
			'customColorAccentSecondary',
			'customColorAccentSecondaryFade'
		]
	},
	{
		name: 'Scrollbar Colors',
		settings: ['customScrollbarThumb', 'customScrollbarThumbHover', 'customScrollbarBackground']
	},
	{
		name: 'Font',
		settings: ['fontFamily', 'fontSize', 'fontWeight', 'fontWeightBold']
	},
	{
		name: 'Spacing',
		settings: ['columnWidth', 'buttonSize', 'padding', 'gap']
	},
	{
		name: 'Borders',
		settings: ['lineWidth', 'borderRadius', 'dottedLines']
	},
	{
		name: 'Animations',
		settings: ['transitionSpeed', 'useTooltips']
	},
	{
		name: 'Toolbar',
		settings: [
			'showUndoRedoButtons',
			'showBoxCreationButtons',
			'showQuickExtensionButtons',
			'showBoxFormatButtons'
		]
	},
	{
		name: 'Scrollbars',
		settings: ['customScrollbar', 'customScrollbarWidth']
	},
	{
		name: 'Controls',
		settings: [
			'clickToSelectBoxes',
			'showNavigationButtons',
			'consistentEnterBehaviour',
			'tabReturnsToParent',
			'shiftArrowThroughCells'
		]
	},
	{ name: 'Fun', settings: ['funMode'] }
];
