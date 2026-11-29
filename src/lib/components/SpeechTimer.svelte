<script lang="ts">
	import type { TimeState, TimerSpeech } from '$lib/models/timer';
	import { onDestroy, tick } from 'svelte';
	import Button from './Button.svelte';
	import Timer from './Timer.svelte';
	import { get } from 'svelte/store';
	import { matchesStartPhrase } from '$lib/models/transcript';
	import { speechDetected, transcribedPhrase } from '$lib/models/collaboration';
	import { settings } from '$lib/models/settings';

	export let resetTimeIndex: number;

	export let speeches: TimerSpeech[];

	export let time: number = speeches[resetTimeIndex].time;

	export let state: TimeState;

	let selectedButton: HTMLButtonElement | undefined;
	let speechStrip: HTMLDivElement | undefined;
	function centerSelectedSpeech(button?: HTMLButtonElement, strip?: HTMLDivElement) {
		if (!button || !strip) return;
		const selected = button.getBoundingClientRect();
		const viewport = strip.getBoundingClientRect();
		strip.scrollLeft += selected.left - viewport.left + (selected.width - viewport.width) / 2;
	}

	let resetTimeIndexInit = false;
	async function resetTimeIndexUpdate() {
		if (resetTimeIndexInit) {
			await tick();
			pause();
			reset();
		}
		resetTimeIndexInit = true;
	}

	$: centerSelectedSpeech(selectedButton, speechStrip);
	$: resetTimeIndex, resetTimeIndexUpdate();

	let advance = settings.data.timerAutoAdvance.value as boolean;
	onDestroy(
		settings.subscribe(['timerAutoAdvance'], () => {
			advance = settings.data.timerAutoAdvance.value as boolean;
		})
	);
	$: if (advance && time <= 0 && state.name === 'running') {
		pause?.();
		state = { name: 'paused' };
		if (resetTimeIndex < speeches.length - 1) resetTimeIndex += 1;
	}
	let start: () => void;
	let previousDetection = get(speechDetected);
	onDestroy(
		speechDetected.subscribe((value) => {
			if (
				value > previousDetection &&
				settings.data.timerStartOnSpeech.value &&
				(!settings.data.timerExcludeCx.value ||
					!/cx|cross|prep/i.test(speeches[resetTimeIndex].name)) &&
				state.name === 'paused' &&
				time > 0
			)
				start?.();
			previousDetection = value;
		})
	);
	let lastPhrase = get(transcribedPhrase).id;
	onDestroy(
		transcribedPhrase.subscribe(({ id, text }) => {
			if (
				id > lastPhrase &&
				settings.data.timerStartOnPhrase.value &&
				state.name === 'paused' &&
				time > 0 &&
				(!settings.data.timerExcludeCx.value ||
					!/cx|cross|prep/i.test(speeches[resetTimeIndex].name)) &&
				matchesStartPhrase(text, String(settings.data.timerStartPhrases.value))
			)
				start?.();
			lastPhrase = id;
		})
	);
	let pause: () => void;
	let reset: () => void;
</script>

<div class="top">
	{#if speeches.length > 1}
		<div class="over">
			<div class="speechesScroll" bind:this={speechStrip}>
				<div class="speeches">
					{#each speeches as speech, index}
						{#if index == resetTimeIndex}
							<button
								class={`speech selected ${
									speech.secondary ? 'palette-accent-secondary' : 'palette-accent'
								}`}
								aria-pressed="true"
								bind:this={selectedButton}>{speech.name}</button
							>
						{:else}
							<button
								class={`speech ${speech.secondary ? 'palette-accent-secondary' : 'palette-accent'}`}
								aria-pressed="false"
								on:click={() => {
									resetTimeIndex = index;
								}}>{speech.name}</button
							>
						{/if}
					{/each}
				</div>
			</div>
			<Button
				icon={resetTimeIndex == speeches.length - 1 ? 'arrowLeft' : 'arrowRight'}
				ariaLabel={resetTimeIndex === speeches.length - 1
					? 'Return to first speech'
					: 'Next speech'}
				palette={speeches[(resetTimeIndex + 1) % speeches.length].secondary
					? 'accent-secondary'
					: 'accent'}
				on:click={() => {
					resetTimeIndex += 1;
					resetTimeIndex %= speeches.length;
				}}
			/>
		</div>
	{/if}

	<div class="timer">
		<Timer
			palette={speeches[resetTimeIndex].secondary ? 'accent-secondary' : 'accent'}
			bind:state
			bind:time
			bind:pause
			bind:start
			bind:reset
			resetTime={speeches[resetTimeIndex].time}
			label={`${speeches[resetTimeIndex].name} timer`}
		/>
	</div>
</div>

<style>
	div.top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-direction: column;
		width: 100%;
		gap: var(--padding);
	}
	div.over {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-direction: row;
		width: 100%;
	}
	div.timer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-direction: row;
		width: 100%;
	}

	div.speechesScroll {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-direction: row;
		width: 100%;
		overflow-x: scroll;
	}

	/* Hide scrollbar for Chrome, Safari and Opera */
	.speechesScroll::-webkit-scrollbar {
		display: none;
	}
	/* Hide scrollbar for IE, Edge and Firefox */
	.speechesScroll {
		-ms-overflow-style: none; /* IE and Edge */
		scrollbar-width: none; /* Firefox */
	}

	div.speeches {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-direction: row;
		width: 100%;
	}

	button.speech {
		border: none;
		background: none;
		display: block;
		width: 100%;
		text-align: left;
		border-radius: var(--border-radius);
		color: var(--this-text);
		padding: var(--padding);
		overflow-wrap: break-word;
		transition: background var(--transition-speed), transform var(--transition-speed) ease;
		font-weight: var(--font-weight);
	}

	@media (hover: hover) {
		button:hover {
			background-color: var(--this-background-indent);
		}
	}
	button:active {
		transition: none;
		background-color: var(--this-background-active);
	}
	button.selected {
		background-color: var(--this-background-active);
	}
</style>
