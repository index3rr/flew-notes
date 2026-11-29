<script lang="ts">
	import { isMobile } from '$lib/models/viewport';
	import Button from './Button.svelte';
	import { popupIn, popupOut } from '../models/transition';
	import { closePopupInstance, type Popup } from '$lib/models/popup';
	export let popup: Popup;

	function closeSelf() {
		closePopupInstance(popup);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			closeSelf();
		}
	}
</script>

<svelte:window on:keydown={handleKeydown} />
<div class="top" class:mobile={$isMobile} in:popupIn|global out:popupOut|global>
	<div class="upper">
		<Button
			icon="delete"
			ariaLabel="Close popup"
			tooltip="close"
			shortcut={['escape']}
			palette="plain-secondary"
			on:click={closeSelf}
		/><span>{popup.title}</span>
	</div>
	{#each [popup] as entry (entry)}
		<svelte:component
			this={entry.component}
			closePopup={() => closePopupInstance(entry)}
			{...entry.props}
		/>
	{/each}
</div>

<style>
	.top {
		background: var(--background);
		display: block;
		position: absolute;
		border-radius: var(--border-radius);
		overflow: hidden;
	}
	.top.mobile {
		position: relative;
		width: 100%;
		height: 100%;
		border-radius: 0;
	}
	.top.mobile > :global(:not(.upper)) {
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		max-width: 100%;
		max-height: 100%;
		min-width: 0;
		overflow-x: hidden;
		overflow-y: auto;
		overflow-wrap: anywhere;
	}

	.upper {
		position: absolute;
		z-index: 3;
		background: var(--background);
		border-radius: var(--border-radius);
		display: flex;
		align-items: center;
		flex-direction: row;
		gap: var(--padding-small);
	}
	span {
		font-weight: var(--font-weight-bold);
	}
</style>
