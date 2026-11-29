<script lang="ts">
	import Box from './Box.svelte';
	import GroupReplyLines from './GroupReplyLines.svelte';
	import { writable } from 'svelte/store';
	import { dragSelect } from '$lib/models/dragSelection';
	import Header from './Header.svelte';
	import type { BoxId, FlowId, Node, Flow } from '../models/node';

	import { setContext } from 'svelte';
	import { focusId } from '$lib/models/focus';
	import { nodes } from '$lib/models/store';
	import { addNewEmpty } from '$lib/models/nodeDecorateAction';
	import { settings } from '$lib/models/settings';

	export let flowId: FlowId;
	setContext('boxElements', writable(new Map<BoxId, HTMLElement>()));
	setContext('groupReplyCurves', writable(new Map<BoxId, string[]>()));
	setContext('groupReplySpacing', writable(new Map<BoxId, number>()));
	let node: Node<Flow>;
	$: {
		// hold onto node when it's deleted
		const currentNode = $nodes[flowId];
		if (currentNode != null) {
			node = currentNode;
		}
	}
	$: flow = node.value;

	setContext('invert', () => {
		return flow.invert;
	});
	setContext('columnCount', () => {
		return flow.columns.length;
	});

	function addEmpty(column: number) {
		let id = addNewEmpty(flowId, column);
		$focusId = id;
	}

	function fixScroll(event: Event) {
		const el = event.currentTarget as HTMLDivElement;
		if (el.scrollLeft !== 0) {
			el.scrollLeft = 0;
		}
	}
</script>

<div class="top" class:invert={flow.invert} style={`--column-count: ${flow.columns.length};`}>
	<div class="viewer">
		<div
			class="content"
			use:dragSelect={flowId}
			class:customScrollbar={settings.data.customScrollbar.value}
			on:scroll={fixScroll}
		>
			<div class="boxes">
				<Box id={flowId} />
				<GroupReplyLines {flowId} />
			</div>
		</div>
		<div class="headers">
			{#each flow.columns as column, index}
				<div
					class={`header palette-${!!(index % 2) == flow.invert ? 'accent' : 'accent-secondary'}`}
				>
					<Header {column} on:focusFlow addEmpty={() => addEmpty(index)} />
				</div>
			{/each}
		</div>
		<div class="columns">
			{#each flow.columns as col, index}
				<div
					class={`column palette-${!!(index % 2) == flow.invert ? 'plain' : 'plain-secondary'}`}
				/>
			{/each}
		</div>
	</div>
</div>

<style>
	:global(body.mobile) .top {
		height: 100%;
		--flow-column-width: min(
			max(var(--column-width), calc(var(--button-size) + var(--padding) * 4)),
			max(var(--button-size), calc(100cqw - var(--padding) * 4))
		);
		--flow-header-height: max(2.4em, calc(var(--button-size) + var(--padding) * 2));
	}
	:global(body.mobile) .column {
		scroll-snap-align: start;
	}
	:global(body.mobile) .content {
		scroll-padding-top: var(--flow-header-height);
		padding-bottom: 60cqh;
	}
	.boxes {
		position: relative;
	}
	.top {
		--flow-column-width: var(--column-width);
		--flow-header-height: 2.4em;
		width: calc(var(--flow-column-width) * var(--column-count));
		overflow: hidden;
	}
	.top {
		--this-background: var(--background-secondary);
		--this-background-secondary: var(--background);
	}
	.top.invert {
		--this-background: var(--background);
		--this-background-secondary: var(--background-secondary);
	}
	.viewer {
		position: relative;
		width: max-content;
		margin: auto;
		height: var(--view-height);
		overflow: hidden;
		display: flex;
		flex-direction: row;
	}
	.headers {
		position: relative;
		display: flex;
		flex-direction: row;
		width: auto;
		z-index: 3;
		height: var(--flow-header-height);
		transform: translateX(-100%);
		background: var(--background);
	}
	.header {
		border-radius: var(--border-radius) var(--border-radius) 0 0;
		background: var(--this-background);
		color: var(--this-text);
	}

	.columns {
		position: relative;
		display: flex;
		flex-direction: row;
		width: max-content;
		height: var(--view-height);
		transform: translateX(-200%);
		pointer-events: none;
		z-index: -2;
	}
	.column {
		height: 100%;
		width: var(--flow-column-width);
		border-radius: var(--border-radius);
		background-color: var(--this-background);
	}

	.content {
		padding-bottom: calc(var(--view-height) * 0.6);
		padding-top: calc(var(--flow-header-height) + var(--padding));
		width: calc(var(--flow-column-width) * var(--column-count));
		height: var(--view-height);
		overflow-x: clip;
		overflow-y: auto;
		box-sizing: border-box;
	}
</style>
