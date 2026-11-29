<script lang="ts">
	import { onMount } from 'svelte';
	import { currentSpeech, speechClock, speechElapsed } from '$lib/models/timer';

	let remaining = 0;
	onMount(() => {
		const update = () => (remaining = Math.ceil((speechClock.resetTime - speechElapsed()) / 1000));
		update();
		const timer = setInterval(update, 200);
		return () => clearInterval(timer);
	});
</script>

{#if $currentSpeech}
	<span aria-label="Speech time" class:secondary={$currentSpeech.secondary}>
		{$currentSpeech.name}
		{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
	</span>
{/if}

<style>
	span {
		font-size: 0.85em;
		white-space: nowrap;
		color: var(--text-accent);
	}
	.secondary {
		color: var(--text-accent-secondary);
	}
</style>
