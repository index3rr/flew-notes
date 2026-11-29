<script lang="ts">
	import { isMobile } from '$lib/models/viewport';
	import Setting from './Setting.svelte';
	import RoundLayouts from './RoundLayouts.svelte';
	import { panelIds } from '$lib/models/panels';
	import { openPopup } from '$lib/models/popup';
	import Button from './Button.svelte';
	import { settingsGroups, settings } from '$lib/models/settings';
	import { onDestroy, onMount, tick } from 'svelte';
	import { settingScrollerIn, settingScrollerOut, settingTitleInOut } from '$lib/models/transition';
	import { downloadSettingsJson } from '$lib/models/file';
	import { flushSettingChanges } from '$lib/models/telemetry';

	const isPanelSetting = (key: string) => (panelIds as readonly string[]).includes(key);
	export let initialGroup: string | null = null;
	onMount(async () => {
		await tick();
		const index = settingsGroups.findIndex((group) => group.name === initialGroup);
		if (index >= 0) {
			if ($isMobile) openGroup(index);
			else scrollToGroupHeader(index);
		}
	});

	let mobileGroup: number | null = null;
	let content: HTMLElement;
	function openGroup(index: number | null) {
		mobileGroup = index;
		void tick().then(() => {
			if (content) content.scrollTop = 0;
		});
	}

	export let closePopup: () => void = () => undefined;
	onDestroy(() => {
		flushSettingChanges();
		settings.saveToLocalStorage();
	});

	let settingComponents: Setting[][] = [];
	let groupHeaderElements: HTMLElement[] = [];
	for (let i = 0; i < settingsGroups.length; i++) {
		settingComponents.push([]);
	}
	function scrollToSettingElement(groupIndex: number, index: number) {
		settingComponents[groupIndex][index].scrollToSelf();
	}
	function scrollToGroupHeader(groupIndex: number) {
		groupHeaderElements[groupIndex]?.scrollIntoView();
	}
	let groupVisibilities: boolean[];
	let settingVisibilities: boolean[][];
	function updateVisibilities() {
		settingVisibilities = settingsGroups.map((group) => {
			return group.settings.map((key) => {
				if (!settings.data[key]) {
					console.log(`Key: ${key} does not exist in settings.`);
					return false;
				}
				if (
					!settings.data[key].visibilityCondition ||
					(settings.data[key].visibilityCondition && settings.data[key].visibilityCondition())
				) {
					return true;
				}
				return false;
			});
		});
		groupVisibilities = settingVisibilities.map((group) => {
			return group.some((vis) => vis);
		});
	}
	updateVisibilities();
	onDestroy(
		settings.subscribe(['any'], () => {
			updateVisibilities();
		})
	);

	function openUploadDialog() {
		(document.getElementById('uploadId') as HTMLElement).click();
		closePopup();
	}
</script>

<div class="top palette-plain" class:mobile={$isMobile}>
	<div class="outline" class:mobile-hidden={$isMobile && mobileGroup !== null}>
		<div class="outlineScroll" class:customScrollbar={settings.data.customScrollbar.value}>
			<ul>
				{#if $isMobile}
					<li class="title"><button on:click={() => openGroup(-1)}>Settings tools</button></li>
				{/if}
				{#each settingsGroups as group, groupIndex}
					{#if groupVisibilities[groupIndex]}
						<li
							class="title"
							in:settingTitleInOut={{ skip: false }}
							out:settingTitleInOut={{ skip: false }}
						>
							<button
								on:click={() => {
									if ($isMobile) openGroup(groupIndex);
									else scrollToGroupHeader(groupIndex);
								}}
							>
								{group.name}
							</button>
						</li>
					{/if}
					{#if !$isMobile}
						{#each group.settings as key, index}
							{#if settingVisibilities[groupIndex][index]}
								<li in:settingScrollerIn={{ skip: false }} out:settingScrollerOut={{ skip: false }}>
									<button on:click={() => scrollToSettingElement(groupIndex, index)}>
										{isPanelSetting(key) ? 'Position' : settings.data[key].name}
									</button>
								</li>
							{/if}
						{/each}
					{/if}
				{/each}
			</ul>
		</div>
	</div>
	<div
		class="content"
		bind:this={content}
		class:mobile-hidden={$isMobile && mobileGroup === null}
		class:customScrollbar={settings.data.customScrollbar.value}
	>
		{#if $isMobile}
			<div class="back">
				<Button icon="arrowLeft" text="All settings" on:click={() => openGroup(null)} />
			</div>
		{/if}
		{#if !$isMobile || mobileGroup === -1}
			<section class="controls">
				<Button
					icon="screen"
					text="Round layouts"
					on:click={() => {
						closePopup();
						openPopup(RoundLayouts, 'Round layouts');
					}}
				/>
			</section>
			<section class="controls">
				<Button
					icon="arrowRoundLeft"
					text="reset all settings"
					on:click={() => settings.resetToAuto()}
				/>
				<Button
					icon="dots"
					text="randomize settings"
					tooltip="why would you click this"
					on:click={() => settings.randomize()}
				/>
			</section>
			<section class="controls">
				<Button
					icon="upload"
					text="import settings"
					tooltip="import settings from file"
					on:click={() => openUploadDialog()}
				/>
				<Button
					icon="download"
					text="export settings"
					tooltip="export settings to file"
					on:click={() => downloadSettingsJson()}
				/>
			</section>
		{/if}
		<section class="settings">
			<ul>
				<!-- {#each Object.keys(settings.data) as key, index}
					<Setting {key} setting={settings.data[key]}
         displayName={isPanelSetting(key) ? 'Position' : null} bind:this={settingComponents[index]} />
				{/each} -->
				{#each settingsGroups as group, groupIndex}
					{#if !$isMobile || mobileGroup === groupIndex}
						{#if groupVisibilities[groupIndex]}
							<li
								class="title"
								bind:this={groupHeaderElements[groupIndex]}
								in:settingTitleInOut={{ skip: false }}
								out:settingTitleInOut={{ skip: false }}
							>
								<h1>
									{group.name}
								</h1>
							</li>
						{/if}
						{#each group.settings as key, index}
							{#if settingVisibilities[groupIndex][index]}
								<Setting
									{key}
									setting={settings.data[key]}
									displayName={isPanelSetting(key) ? 'Position' : null}
									bind:this={settingComponents[groupIndex][index]}
								/>
							{/if}
						{/each}
					{/if}
				{/each}
			</ul>
		</section>
	</div>
</div>

<style>
	.top {
		width: min(calc(100vw - var(--padding) * 2), 1100px);
		height: min(calc(100vh - var(--padding) * 2), 700px);
		height: min(calc(100dvh - var(--padding) * 2), 700px);
		display: grid;
		grid-template-columns: calc(max(150px, 20%) + var(--padding-big)) 1fr;
	}
	.outline {
		width: 100%;
		padding-top: calc(var(--button-size) + var(--padding) * 2);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: left;
		gap: var(--padding);
		background-color: var(--background-secondary);
		overflow: hidden;
	}
	.outlineScroll {
		overflow: auto;
		height: 100%;
		padding: 0 var(--padding);
	}
	.outlineScroll ul {
		padding-bottom: 50vh;
	}

	.settings .title {
		width: 100%;
		max-width: 30rem;
		box-sizing: border-box;
		padding: calc(var(--padding-big) * 2) var(--padding) var(--padding) var(--padding);
	}
	.settings .title h1 {
		font-weight: var(--font-weight-bold);
	}
	.outline button {
		border: none;
		background: none;
		display: block;
		width: calc(100% - var(--padding));
		text-align: left;
		border-radius: var(--border-radius);
		color: var(--this-text);
		padding: var(--padding);
		overflow-wrap: break-word;
		transition: background var(--transition-speed);
		font-weight: var(--font-weight);
		margin-left: var(--padding);
	}
	@media (hover: hover) {
		.outline button:hover {
			background-color: var(--this-background-indent);
		}
	}
	.outline button:active {
		transition: none;
		background-color: var(--this-background-active);
	}

	.outline .title button {
		font-weight: var(--font-weight-bold);
		margin-top: var(--padding);
		padding: var(--padding);
		margin-left: 0;
		width: 100%;
	}

	.content {
		box-sizing: border-box;
		width: 100%;
		padding-top: calc(var(--button-size) + var(--padding));
		overflow: auto;
		scroll-behavior: smooth;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--padding-big);
		height: inherit;
		position: relative;
	}
	.settings {
		width: 100%;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.settings ul {
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.content > .settings > ul {
		padding-bottom: 50vh;
	}
	.controls {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: var(--padding);
		justify-content: center;
	}
	@media (max-width: 800px) {
		.controls {
			flex-direction: column;
		}
	}
	.top.mobile {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
	}
	.mobile .mobile-hidden {
		display: none;
	}
	.mobile .content {
		min-height: 0;
		height: 100%;
		padding-top: calc(var(--button-size) + var(--padding) * 2);
	}
	.mobile .outline .title button {
		margin-top: 0;
	}
	.mobile .back {
		align-self: flex-start;
		margin-inline: var(--padding);
	}
	.mobile .content > .settings > ul {
		padding-bottom: var(--padding-big);
	}
</style>
