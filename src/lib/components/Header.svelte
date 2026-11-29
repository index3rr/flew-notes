<script lang="ts">
	import Button from './Button.svelte';
	export let column: string;
	export let addEmpty: () => void;
</script>

<div class="top">
	<div class="text">
		{column}
	</div>
	<div class="add">
		<Button
			tutorialHighlight={2}
			icon="add"
			ariaLabel={`Add argument in ${column}`}
			tooltip="add an unconnected argument"
			on:click={addEmpty}
		/>
	</div>
</div>

<style>
	.top {
		position: relative;
		width: var(--flow-column-width);
		height: calc(var(--button-size) + var(--padding) * 2);
		text-align: center;
		box-sizing: border-box;
		user-select: none;
		display: flex;
		justify-content: center;
		align-items: center;
		flex-direction: row;
	}
	.text {
		padding: var(--padding);
	}
	.add {
		position: absolute;
		right: 0;
	}
	:global(body.mobile) .top {
		justify-content: space-between;
	}
	:global(body.mobile) .text {
		flex: 1;
		min-width: 0;
		padding-inline: var(--padding-small);
		overflow-wrap: anywhere;
	}
	:global(body.mobile) .add {
		position: static;
	}
</style>
