<script lang="ts">
	import { speechModelState } from '$lib/models/speechModel';
	import Toggle from './Toggle.svelte';
	import Radio from './Radio.svelte';
	import Slider from './Slider.svelte';
	import Button from './Button.svelte';
	import { settings, type Setting } from '$lib/models/settings';
	import { tweened } from 'svelte/motion';
	import { onDestroy } from 'svelte';
	import { settingIn, settingOut } from '$lib/models/transition';
	import ColorSelector from './ColorSelector.svelte';
	export let setting: Setting;
	export let key: string;
	export let displayName: string | null = null;
	export let onValueChange: ((value: Setting['value']) => void) | null = null;

	let value: any = setting.value;

	function setValue(value: any) {
		if (onValueChange) {
			setting.value = value;
			onValueChange(value);
		} else settings.setValue(key, value);
		value = setting.value;
	}
	$: if (!onValueChange || value !== setting.value) setValue(value);

	function resetValue() {
		setValue(setting.auto);
	}

	onDestroy(
		settings.subscribe([key], function (key) {
			if (setting.value != value) {
				value = setting.value;
			}
		})
	);

	let spotlight = tweened(0);
	let element: HTMLElement;
	export function scrollToSelf() {
		element.scrollIntoView();
		spotlight = tweened(1, {
			duration: 2000
		});
		$spotlight = 0;
	}
</script>

<div
	class="top"
	bind:this={element}
	in:settingIn={{ skip: false }}
	out:settingOut={{ skip: false }}
>
	<div class="spotlight" style={`--spotlight:${$spotlight}`} />
	<span class="above">
		<div class="titleReset">
			<h2>{displayName ?? setting.name}</h2>
			<div class="reset" class:hidden={value == setting.auto}>
				<Button
					icon="arrowRoundLeft"
					tooltip="reset to default"
					tooltipLayout="right"
					on:click={resetValue}
				/>
			</div>
		</div>

		{#if setting.type == 'toggle'}
			<Toggle bind:value auto={setting.auto} name={displayName ?? setting.name} />
		{/if}
		{#if setting.type == 'color'}
			<ColorSelector bind:value />
		{/if}
		{#if setting.info && setting.type != 'toggle' && setting.type != 'color'}
			<p class="info">{setting.info}</p>
		{/if}
	</span>
	{#if setting.type == 'radio'}
		<Radio
			name={setting.name}
			bind:value
			auto={setting.auto}
			detail={setting.detail}
			on:forceUpdate={() => setValue(value)}
		/>
	{/if}
	{#if key === 'transcriptModel' && $speechModelState.status !== 'idle'}<p
			class="model-state"
			role="status"
		>
			{$speechModelState.status === 'loading'
				? 'Loading model…'
				: $speechModelState.status === 'ready'
				? 'Model ready'
				: $speechModelState.error}
		</p>{/if}
	{#if setting.type == 'text'}
		<input
			class="text-setting"
			aria-label={setting.name}
			bind:value
			on:input={() => setValue(value)}
		/>
	{/if}
	{#if setting.type == 'slider'}
		<Slider bind:value auto={setting.auto} detail={setting.detail} />
	{/if}
	{#if setting.info && (setting.type == 'toggle' || setting.type == 'color')}
		<p class="info">{setting.info}</p>
	{/if}
</div>

<style>
	.model-state {
		color: var(--text-weak);
		font-size: 0.85em;
	}
	.text-setting {
		box-sizing: border-box;
		width: 100%;
		background: var(--background-indent);
		color: var(--text);
		font: inherit;
		border: none;
		outline: none;
		border-radius: var(--border-radius);
		padding: var(--padding);
	}
	.text-setting:focus {
		background: var(--background-active);
	}
	.top {
		position: relative;
		border-radius: var(--border-radius);
		padding: var(--padding);
		max-width: 30rem;
		min-width: 10rem;
		width: 100%;
		box-sizing: border-box;
	}
	.spotlight {
		background-color: var(--this-background-indent);
		opacity: var(--spotlight);
		border-radius: var(--border-radius);
		position: absolute;
		height: 100%;
		width: 100%;
		top: calc(-1 * var(--padding) / 2);
		left: calc(-1 * var(--padding) / 2);
	}
	.above {
		position: relative;
		display: flex;
		flex-direction: row;
		gap: 1em;
		align-items: center;
		padding-bottom: var(--padding);
		height: auto;
	}
	.above h2 {
		width: max-content;
		white-space: nowrap;
	}
	.above .titleReset {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 1em;
	}
	p.info {
		color: var(--this-text-weak);
		opacity: 0;
		transition: opacity var(--transition-speed);
		margin: 0;
	}
	@media (hover: hover) {
		.top:hover p.info {
			opacity: 1;
		}
	}
	.hidden {
		color: var(--this-text-weak);
	}
	.reset {
		opacity: 1;

		transition: opacity var(--transition-speed);
	}
	.reset.hidden {
		opacity: 0;
	}
	@media (max-width: 800px) {
		.above h2 {
			width: auto;
			white-space: normal;
			overflow-wrap: anywhere;
		}
		.above {
			flex-direction: column;
			align-items: flex-start;
			gap: 0;
		}
	}
	@media (hover: none) {
		p.info {
			opacity: 1;
		}
	}
</style>
