<script lang="ts">
	import { isMobile } from '$lib/models/viewport';
	import { frozen, nodes, sideDocText } from '$lib/models/store';
	import { currentArgument } from '$lib/models/argumentNavigation';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import { selectedBoxIds } from '$lib/models/selection';
	import { focusId, lastFocusIds, selectedFlowId } from '$lib/models/focus';
	import PanelHeader from './PanelHeader.svelte';
	import SideDoc from '$lib/components/SideDoc.svelte';

	$: argument = currentArgument($nodes, $selectedFlowId, $focusId, $lastFocusIds);

	function appendArguments() {
		if ($frozen) return;
		resolvePendingAction($nodes);
		const selected = $selectedBoxIds.size ? [...$selectedBoxIds] : argument ? [argument.id] : [];
		const text = selected
			.map((id) => $nodes[id]?.value.content)
			.filter(Boolean)
			.join('\n');
		if (text) sideDocText.update((notes) => [notes, text].filter(Boolean).join('\n'));
	}
</script>

<div class="notes-panel">
	<PanelHeader
		name="Notes"
		actions={$isMobile
			? [
					{
						label: 'Add selected argument text',
						disabled: $frozen || (!$selectedBoxIds.size && !argument),
						run: appendArguments
					}
			  ]
			: []}
	/>
	<SideDoc />
</div>

<style>
	.notes-panel {
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--padding-small);
		min-height: 0;
		overflow: hidden;
	}
</style>
