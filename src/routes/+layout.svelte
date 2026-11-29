<script lang="ts">
	import { isMobile, isCoarse, keyboardInset } from '$lib/models/viewport';
	$: document.body.classList.toggle('mobile', $isMobile);
	$: document.body.classList.toggle('coarse', $isCoarse);
	$: document.body.style.setProperty('--keyboard-inset', $isMobile ? `${$keyboardInset}px` : '0px');
	import './global.css';
	import PartnerNotifications from '$lib/components/PartnerNotifications.svelte';
	import { preloadSelectedSpeechModel } from '$lib/models/speechModel';
	import { settings } from '$lib/models/settings';
	import { popups, closePopup, openPopup } from '$lib/models/popup';
	import { screenTransition } from '$lib/models/transition';
	import {
		initTelemetry,
		setTelemetryContext,
		trackAppOpened,
		type TelemetryTier
	} from '$lib/models/telemetry';
	import { panelIds } from '$lib/models/panels';
	import { debateStyleMap } from '$lib/models/debateStyle';
	import { afterNavigate } from '$app/navigation';

	import { onDestroy, onMount } from 'svelte';
	import { dev } from '$app/environment';
	import {
		giveGuestHostKey,
		initGuestConnection,
		parseConfirmLink,
		parseJoinLink,
		type Broadcast
	} from '$lib/models/sharingConnection';
	import Share from '$lib/components/Share.svelte';
	import CloseWindow from '$lib/components/CloseWindow.svelte';
	import Message from '$lib/components/Message.svelte';
	import Popup from '$lib/components/Popup.svelte';

	export let data: { ref: string | null };

	const colorThemeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
	if (colorThemeMediaQuery.matches) {
		document.body.classList.add('dark');
	}
	settings.init();
	onDestroy(preloadSelectedSpeechModel());

	const ref = data.ref ?? localStorage.getItem('telemetry_ref') ?? undefined;
	const updateTelemetryContext = () =>
		setTelemetryContext({
			debate_style: debateStyleMap[Number(settings.data.debateStyle.value)],
			enabled_panels: panelIds.filter((id) => Number(settings.data[id].value) > 0),
			theme: ['system', 'light', 'dark', 'custom'][Number(settings.data.colorTheme.value)]
		});
	onDestroy(settings.subscribe(['debateStyle', 'colorTheme', ...panelIds], updateTelemetryContext));
	afterNavigate(({ to }) => trackAppOpened(to?.url.pathname === '/app' ? 'app' : 'home'));

	onDestroy(
		settings.subscribe(['telemetry'], function () {
			const tier = settings.data.telemetry.value as number as TelemetryTier;
			initTelemetry(tier, ref);
		})
	);

	function updateColorTheme() {
		if (settings.data.colorTheme.value == 0) {
			document.body.classList.toggle('dark', colorThemeMediaQuery.matches);
		}
	}
	// listen for changes in system settings
	colorThemeMediaQuery.addEventListener('change', updateColorTheme);
	// listen for changes in color theme setting, and unsubscribe onDestroy
	onDestroy(
		settings.subscribe(['colorTheme'], function () {
			if (settings.data.colorTheme.value == 1) {
				document.body.classList.remove('dark');
				document.body.classList.remove('custom');
			} else if (settings.data.colorTheme.value == 2) {
				document.body.classList.add('dark');
				document.body.classList.remove('custom');
			} else if (settings.data.colorTheme.value == 3) {
				document.body.classList.remove('dark');
				document.body.classList.add('custom');
			} else {
				document.body.classList.remove('custom');
				updateColorTheme();
			}
		})
	);
	// listen for changes in cssVariables setting group, and unsubscribe onDestroy
	const cssVarIndex: { [key: string]: { name: string; unit: string } } = {
		accentHue: {
			name: 'accent-hue',
			unit: ''
		},
		accentSecondaryHue: {
			name: 'accent-secondary-hue',
			unit: ''
		},
		transitionSpeed: {
			name: 'transition-speed',
			unit: 'ms'
		},
		columnWidth: {
			name: 'column-width',
			unit: 'px'
		},
		borderRadius: {
			name: 'border-radius',
			unit: 'px'
		},
		padding: {
			name: 'padding',
			unit: 'px'
		},
		fontWeight: {
			name: 'font-weight',
			unit: ''
		},
		fontWeightBold: {
			name: 'font-weight-bold',
			unit: ''
		},
		gap: {
			name: 'gap',
			unit: 'px'
		},
		buttonSize: {
			name: 'button-size',
			unit: 'px'
		},
		lineWidth: {
			name: 'line-width',
			unit: 'px'
		},
		sidebarWidth: {
			name: 'sidebar-width',
			unit: 'px'
		},
		panelWidth: {
			name: 'panel-width',
			unit: 'px'
		},
		customScrollbarWidth: {
			name: 'custom-scrollbar-width',
			unit: 'px'
		},
		customBackgroundBack: {
			name: 'custom-background-back',
			unit: ''
		},
		customBackground: {
			name: 'custom-background',
			unit: ''
		},
		customBackgroundIndent: {
			name: 'custom-background-indent',
			unit: ''
		},
		customBackgroundActive: {
			name: 'custom-background-active',
			unit: ''
		},
		customBackgroundSecondary: {
			name: 'custom-background-secondary',
			unit: ''
		},
		customBackgroundSecondaryIndent: {
			name: 'custom-background-secondary-indent',
			unit: ''
		},
		customBackgroundSecondaryActive: {
			name: 'custom-background-secondary-active',
			unit: ''
		},
		customBackgroundAccentIndent: {
			name: 'custom-background-accent-indent',
			unit: ''
		},
		customBackgroundAccentActive: {
			name: 'custom-background-accent-active',
			unit: ''
		},
		customBackgroundAccentSecondaryIndent: {
			name: 'custom-background-accent-secondary-indent',
			unit: ''
		},
		customBackgroundAccentSecondaryActive: {
			name: 'custom-background-accent-secondary-active',
			unit: ''
		},
		customText: {
			name: 'custom-text',
			unit: ''
		},
		customTextSelect: {
			name: 'custom-text-select',
			unit: ''
		},
		customTextWeak: {
			name: 'custom-text-weak',
			unit: ''
		},
		customTextAccent: {
			name: 'custom-text-accent',
			unit: ''
		},
		customTextAccentSelect: {
			name: 'custom-text-accent-select',
			unit: ''
		},
		customTextAccentWeak: {
			name: 'custom-text-accent-weak',
			unit: ''
		},
		customTextAccentSecondary: {
			name: 'custom-text-accent-secondary',
			unit: ''
		},
		customTextAccentSecondarySelect: {
			name: 'custom-text-accent-secondary-select',
			unit: ''
		},
		customTextAccentSecondaryWeak: {
			name: 'custom-text-accent-secondary-weak',
			unit: ''
		},
		customColor: {
			name: 'custom-color',
			unit: ''
		},
		customColorFade: {
			name: 'custom-color-fade',
			unit: ''
		},
		customColorAccent: {
			name: 'custom-color-accent',
			unit: ''
		},
		customColorAccentFade: {
			name: 'custom-color-accent-fade',
			unit: ''
		},
		customColorAccentSecondary: {
			name: 'custom-color-accent-secondary',
			unit: ''
		},
		customColorAccentSecondaryFade: {
			name: 'custom-color-accent-secondary-fade',
			unit: ''
		},
		customScrollbarThumb: {
			name: 'custom-scrollbar-thumb',
			unit: ''
		},
		customScrollbarThumbHover: {
			name: 'custom-scrollbar-thumb-hover',
			unit: ''
		},
		customScrollbarBackground: {
			name: 'custom-scrollbar-background',
			unit: ''
		}
	};
	onDestroy(
		settings.subscribe(['fontFamily'], function (key: string) {
			const setting = settings.data.fontFamily;
			if (setting.type != 'radio') return;
			const index = setting.value;
			let chosenFont: string | undefined = undefined;
			if (setting.detail.customOption && setting.detail.options.length == index) {
				chosenFont = setting.detail.customOptionValue;
			} else if (setting.detail.options[index]) {
				chosenFont = setting.detail.options[index];
			}
			if (chosenFont) {
				document.body.style.setProperty(
					'--font-family',
					`'${chosenFont}', 'Merriweather Sans', sans-serif`
				);
			} else {
				document.body.style.setProperty('--font-family', `'Merriweather Sans', sans-serif`);
			}
		})
	);
	onDestroy(
		settings.subscribe(['fontSize'], function (_key: string) {
			const remFontSize = settings.data.fontSize.value as number;

			const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
			const pixelValue = remFontSize * rootFontSize;
			const roundedPixelValue = Math.round(pixelValue); // Round to nearest px
			const roundedRemFontSize = roundedPixelValue / rootFontSize;

			document.body.style.setProperty('--font-size', roundedRemFontSize + 'rem');
		})
	);
	function writeCssVariable(key: string, coarse = $isCoarse) {
		const { name, unit } = cssVarIndex[key];
		const value = settings.data[key].value;
		const effective = key === 'buttonSize' && coarse ? Math.max(44, Number(value)) : value;
		document.body.style.setProperty(`--${name}`, `${effective}${unit}`);
	}
	onDestroy(settings.subscribe(Object.keys(cssVarIndex), (key) => writeCssVariable(key)));
	$: writeCssVariable('buttonSize', $isCoarse);

	let closeWindow = false;
	onMount(function () {
		const hostKey = parseJoinLink();
		const guestKey = parseConfirmLink();
		const query = new URLSearchParams(location.search);

		if (hostKey != null) {
			initGuestConnection();
			giveGuestHostKey(hostKey);
			openPopup(Share, 'Share');
		} else if (guestKey != null) {
			const channel = new BroadcastChannel('guestKeySend');
			const message: Broadcast = {
				tag: 'guestKey',
				key: guestKey
			};
			channel.postMessage(message);
			let mismatch = false;
			channel.addEventListener('message', function (event) {
				const response: Broadcast = event.data;
				// close this tab, because the host has already connected
				if (response.tag == 'guestKeyRecieved') {
					if (response.broadcastId != guestKey.broadcastId) return;
					closeWindow = true;
					window.close();
				} else if (response.tag == 'guestKeyMismatch') {
					if (response.broadcastId != guestKey.broadcastId) return;
					mismatch = true;
				}
			});
			setTimeout(function () {
				if (!closeWindow) {
					if (mismatch) {
						openPopup(Message, 'Connection Message', {
							message: 'Connection id mismatch',
							error: true
						});
					} else {
						openPopup(Message, 'Connection Message', {
							message: 'No host awaiting guests',
							error: true
						});
					}
				}
			}, 1000);
		} else if (query.has('join') || query.has('confirm')) {
			openPopup(Message, 'Could not connect', {
				message: 'This collaboration link is incomplete. Ask your partner to send a new one.',
				error: true
			});
		}

		if (!dev && 'serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw.js');
		}
	});
</script>

<svelte:head>
	<title>Flew Notes</title>
	<meta
		name="description"
		content="App for flowing in competitive debate, better than Excel or Google Sheets. Supports Policy, Lincoln-Douglas, Public Forum, Congress, and World Schools debate."
	/>
	<link rel="canonical" href="https://flew-notes.netlify.app/" />
	<link rel="manifest" href="/manifest.json" />
	<meta name="theme-color" content="#ffffff" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="default" />
	<meta name="apple-mobile-web-app-title" content="Flew Notes" />
	<link rel="apple-touch-icon" href="/favicon.png" />
</svelte:head>
{#if closeWindow}
	<CloseWindow reason="confirm link information has been sent to host tab" />
{:else}
	<slot />
	<PartnerNotifications />
{/if}
{#if $popups.length > 0}
	<!-- we can ignore because pressing escape on window already has same functionality -->
	<!-- svelte-ignore a11y-click-events-have-key-events -->
	<!-- svelte-ignore a11y-no-static-element-interactions -->
	<div
		class="screen"
		on:click|self={() => {
			closePopup(0);
		}}
		transition:screenTransition
	>
		<!-- svelte-ignore a11y-no-static-element-interactions -->
		<!-- svelte-ignore a11y-click-events-have-key-events -->
		<div
			class="popups"
			on:click|self={() => {
				closePopup(0);
			}}
		>
			<Popup popup={$popups[0]} />
		</div>
	</div>
{/if}

<style>
	.screen {
		background-color: var(--color-screen);
		width: 100%;
		height: 100vh;
		height: 100dvh;
		box-sizing: border-box;
		padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
		position: fixed;
		display: flex;
		top: 0;
		left: 0;
		align-items: center;
		justify-content: center;
		z-index: 999;
	}
	:global(body.mobile) .screen {
		height: auto;
		inset: 0 0 var(--keyboard-inset);
		z-index: 1001;
	}
	:global(body.mobile) .popups {
		height: 100%;
		min-height: 0;
	}
	.popups {
		width: 100%;
		height: min-content;
		display: flex;
		align-items: center;
		justify-content: center;
	}
</style>
