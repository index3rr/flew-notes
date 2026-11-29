<script lang="ts">
	import AddTab from './AddTab.svelte';
	import Tab from './Tab.svelte';
	import type { DebateStyleFlow } from '$lib/models/debateStyle';
	import type { FlowId } from '$lib/models/node';
	import { frozen, nodes } from '$lib/models/store';
	import { highlightTutorial } from '$lib/models/tutorial';

	export let selectedFlowId: FlowId | null;
	export let clickTab: (id: FlowId) => void;
	export let addFlow: (style: DebateStyleFlow) => void;
	export let switchSpeakers: boolean;
</script>

<nav class="tabs" aria-label="Mobile flow pages" use:highlightTutorial={1}>
	{#each $nodes.root.children as id (id)}
		<div class="tab">
			<Tab flowId={id} selected={selectedFlowId === id} on:click={() => clickTab(id)} />
		</div>
	{/each}
	<AddTab {addFlow} bind:switchSpeakers disabled={$frozen} />
</nav>

<style>
	.tabs {
		min-width: 0;
		overflow-x: auto;
		display: flex;
		align-items: center;
		gap: var(--padding-small);
		padding-inline: var(--padding-small);
	}
	.tabs :global(.addTab) {
		flex: 0 0 auto;
	}
	.tabs :global(.addTab .buttons) {
		flex-direction: row;
		flex-wrap: nowrap;
		gap: min(var(--padding), 2vw);
	}
	.tabs :global(.addTab button.top),
	.tab :global(button) {
		padding: min(var(--padding), 2dvh) min(var(--padding), 2vw);
	}
	.tab {
		flex: 0 0 auto;
		max-width: 50%;
	}
	.tab :global(.top) {
		padding-bottom: 0;
	}
	.tab :global(button) {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
