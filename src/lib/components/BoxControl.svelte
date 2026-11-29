<script lang="ts">
	import { navigateBox } from '$lib/models/boxNavigation';
	import { isCoarse, isMobile } from '$lib/models/viewport';
	import { editingBoxId } from '$lib/models/selection';
	import ButtonBar from './ButtonBar.svelte';
	import { afterUpdate, onDestroy, tick, type ComponentProps } from 'svelte';
	import { type FlowId, type BoxId, checkIdBox, type Box, type Node } from '../models/node';
	import type Button from './Button.svelte';
	import { settings } from '$lib/models/settings';
	import { history } from '$lib/models/history';
	import { focusId, lastFocusIds, selectedFlowId } from '$lib/models/focus';
	import { frozen, nodes, pendingAction } from '$lib/models/store';
	import {
		addNewBox,
		addGroupReply,
		addGroupResponse,
		addNewExtension,
		deleteBox,
		toggleBoxFormat
	} from '$lib/models/nodeDecorateAction';
	import {
		selectedBoxIds,
		groupReplyTargets,
		clearSelection,
		consumeAnchorCapture
	} from '$lib/models/selection';
	import { cutCellsToClipboard, cellClipboard, pasteCells } from '$lib/models/boxClipboard';
	import {
		finishTouchSelection,
		releasePointerSelection,
		touchSelecting
	} from '$lib/models/dragSelection';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import { folded } from '$lib/models/fold';
	import { groupReplyParents } from '$lib/models/groupReply';

	export let flowId: FlowId;

	let disabledReason = 'no cell selected';

	let targetId: BoxId | null = null;
	async function setValidTargetId() {
		// wait until its actually done updating
		await tick();
		if ($focusId == null) {
			targetId = null;
			return;
		}
		targetId = checkIdBox($nodes, $lastFocusIds[flowId]);
	}
	afterUpdate(function () {
		setValidTargetId();
	});

	function targetBox(): Node<Box> | null {
		if (targetId == null) return null;
		let target = $nodes[targetId];
		if (target == null) return null;
		return target;
	}

	async function deleteBoxAndFocus() {
		const id = targetId;
		if (!id || $frozen) return;
		const target = $nodes[id];
		if (target == null) return;
		const parent = $nodes[target.parent];
		if (parent == null) return;
		// Keep the desktop toolbar's existing deletion rule.
		if ($isMobile || target.children.length > 1 || parent.level >= 1) {
			// unfocus target
			$focusId = null;

			const targetIndex = parent.children.indexOf(id);
			await tick();
			if (!$nodes[id] || $frozen) return;

			deleteBox(id);
			if ($isMobile) {
				$focusId =
					parent.children[Math.min(targetIndex, parent.children.length - 1)] ?? target.parent;
			}
			// focus parent when empty
			else if (target.children.length <= 0) {
				$focusId = target.parent;
			}
			// focus last child when last child deleted
			else if (targetIndex >= parent.children.length) {
				$focusId = parent.children[parent.children.length - 1];
			}
			// focus next child of deleted
			else {
				$focusId = parent.children[targetIndex];
			}
			history.setPrevAfterFocus($focusId);
		}
	}

	function addChild() {
		const targets = groupReplyTargets($nodes, $selectedBoxIds);
		const groupParent = targetId && $groupReplyParents.get(targetId);
		if (
			targetId &&
			groupParent &&
			(!targets || targets.every((target) => $groupReplyParents.get(target) === groupParent))
		) {
			focusGroupReply(addGroupResponse(targetId), groupParent);
			return;
		}
		if (targets) {
			const reply = addGroupReply(targets);
			focusGroupReply(reply, targets[0]);
			return;
		}
		if (targetId == null) return;
		if ($selectedFlowId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let currentFlow = $nodes[$selectedFlowId];
		if (currentFlow == null) return;
		// if not at end of column

		let addIndex = 0;
		if (target.children[0] && $nodes[target.children[0] as BoxId]?.value.isExtension) {
			addIndex = 1; // Add new box at pos 1 if there is an extension in pos 0
		}
		if (target.level < currentFlow.value.columns.length) {
			addNewBox(targetId, addIndex);
			focusCreated(target.children[addIndex]);
		}
	}

	function focusGroupReply(reply: BoxId | null | undefined, parent: BoxId) {
		if (!reply || !$nodes[reply]) return;
		consumeAnchorCapture();
		if ($touchSelecting) finishTouchSelection();
		else clearSelection();
		$folded.delete(parent);
		$folded = $folded;
		$focusId = reply;
		history.setPrevAfterFocus(reply);
	}

	function addSibling(direction: number) {
		if (targetId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let parent = $nodes[target.parent];
		if (parent == null) return;

		let targetIndex = parent.children.indexOf(targetId);
		let newBoxIndex = targetIndex + direction;
		addNewBox(target.parent, newBoxIndex);
		focusCreated(parent.children[newBoxIndex]);
	}

	function focusCreated(id: BoxId | undefined) {
		if (!$isMobile || !id || $frozen) return;
		releasePointerSelection();
		if ($touchSelecting) finishTouchSelection();
		else clearSelection();
		$focusId = id;
		history.setPrevAfterFocus(id);
	}

	function extendArgument() {
		if (targetId == null) return;
		if ($selectedFlowId == null) return;
		let target = $nodes[targetId];
		if (target == null) return;
		let currentFlow = $nodes[$selectedFlowId];
		if (currentFlow == null) return;

		// Dont add extension if there already is one
		if (target.children.length >= 1 && $nodes[target.children[0]]?.value.isExtension) {
			return;
		}
		// if not at end of column
		if (target.level < currentFlow.value.columns.length - 1) {
			addNewExtension(targetId);
			const grandchildId = $nodes[target.children[0] as BoxId]?.children[0];
			$focusId = grandchildId ?? targetId;
			if ($isMobile && grandchildId) history.setPrevAfterFocus(grandchildId);
			return;
		}
	}

	function toggleFormat(format: Parameters<typeof toggleBoxFormat>[1]) {
		if (targetId == null) return;
		toggleBoxFormat(targetId, format);
	}
	function toggleFold() {
		if (targetId == null) return;
		if ($folded.get(targetId)) {
			$folded.delete(targetId);
		} else {
			$folded.set(targetId, true);
		}
		$folded = $folded;
	}
	function preventBlur(e: Event) {
		e.preventDefault();
	}

	let starredPanelEnabled = Number(settings.data.starredPanel.value) !== 0;
	onDestroy(
		settings.subscribe(['starredPanel'], () => {
			starredPanelEnabled = Number(settings.data.starredPanel.value) !== 0;
		})
	);
	let buttonGroups: { [key: string]: ComponentProps<Button>[] } = getButtonGroups();
	function getButtonGroups() {
		return {
			showUndoRedoButtons: [
				{
					icon: 'undo',
					disabled: !history.canUndo(flowId, $pendingAction),
					onclick: () => {
						history.undo(flowId, $pendingAction);
					},
					tooltip: 'undo',
					shortcut: ['commandControl', 'z'],
					disabledReason: 'nothing to undo'
				},
				{
					disabled: !history.canRedo(flowId, $pendingAction),
					icon: 'redo',
					onclick: () => {
						history.redo(flowId, $pendingAction);
					},
					tooltip: 'redo',
					shortcut: ['commandControl', 'shift', 'z'],
					disabledReason: 'nothing to redo'
				}
			],
			showBoxCreationButtons: [
				{
					icon: 'addRight',
					tutorialHighlight: 3,
					onclick: addChild,
					disabled: targetId == null,
					tooltip: groupReplyTargets($nodes, $selectedBoxIds)
						? 'respond to selected cells'
						: 'add response',
					shortcut: ['shift', 'return'],
					disabledReason
				},
				{
					icon: 'addUp',
					onclick: () => addSibling(0),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'add argument above',
					shortcut: ['option', 'return'],
					disabledReason: targetBox()?.value.isExtension
						? "can't add responses above extensions"
						: disabledReason
				},
				{
					icon: 'addDown',
					onclick: () => addSibling(1),
					disabled: targetId == null,
					tooltip: 'add argument below',
					shortcut: ['return'],
					disabledReason
				},
				{
					icon: 'trash',
					onclick: deleteBoxAndFocus,
					disabled: targetId == null,
					tooltip: 'delete selected',
					ariaLabel: 'Delete selected cell',
					shortcut: ['commandControl', 'backspace'],
					disabledReason
				}
			],
			showQuickExtensionButtons: [
				{
					icon: 'arrowRightThroughCircle',
					onclick: extendArgument,
					disabled:
						targetId == null ||
						(targetBox()?.children[0] &&
							$nodes[targetBox()?.children[0] as BoxId]?.value.isExtension) ||
						targetBox()?.value.isExtension,
					tooltip: 'extend selected',
					shortcut: ['commandControl', 'e'],
					disabledReason:
						targetBox()?.children[0] && $nodes[targetBox()?.children[0] as BoxId]?.value.isExtension
							? "can't extend an extended argument"
							: targetBox()?.value.isExtension
							? "can't extend an extension"
							: disabledReason
				}
			],
			showBoxFormatButtons: [
				...(starredPanelEnabled
					? [
							{
								icon: 'star',
								onclick: () => toggleFormat('starred'),
								disabled: targetId == null || targetBox()?.value.isExtension,
								tooltip: 'toggle starred argument',
								ariaLabel: 'Toggle starred argument',
								shortcut: ['commandControl', 'shift', '8'],
								toggled: targetBox()?.value?.starred,
								disabledReason: targetBox()?.value.isExtension
									? "can't star an extension"
									: disabledReason
							}
					  ]
					: []),
				{
					icon: 'cross',
					onclick: () => toggleFormat('crossed'),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'toggle crossed out',
					ariaLabel: 'Toggle crossed out',
					shortcut: ['control', 'shift', 'x'],
					toggled: targetBox()?.value?.crossed,
					disabledReason: targetBox()?.value.isExtension
						? "can't cross out an extension"
						: disabledReason
				},
				{
					icon: 'letterB',
					onclick: () => toggleFormat('bold'),
					disabled: targetId == null || targetBox()?.value.isExtension,
					tooltip: 'toggle bold',
					shortcut: ['commandControl', 'b'],
					toggled: targetBox()?.value?.bold,
					disabledReason: targetBox()?.value.isExtension
						? "can't bold an extension"
						: disabledReason
				},
				{
					icon: 'foldArrows',
					onclick: () => toggleFold(),
					disabled: targetId == null || targetBox()?.children?.length === 0,
					tooltip: 'toggle folded',
					shortcut: ['control', 'l'],
					toggled: targetId != null && $folded.get(targetId),
					disabledReason:
						targetBox()?.children?.length === 0 ? 'no children to fold' : disabledReason
				}
			],
			showNavigationButtons: [
				...(
					[
						['up', 'arrowUp', 'focus cell above'],
						['down', 'arrowDown', 'focus cell below'],
						['left', 'arrowLeft', 'focus parent cell'],
						['right', 'arrowRight', 'focus first response']
					] as const
				).map(([direction, icon, tooltip]) => ({
					icon,
					tooltip,
					disabled: targetId == null,
					disabledReason,
					onclick: () => {
						if (targetId) {
							releasePointerSelection();
							if ($isMobile && direction === 'right' && $folded.get(targetId)) {
								$folded.delete(targetId);
								$folded = $folded;
							}
							navigateBox(targetId, direction);
						}
					}
				})),
				{
					icon: 'keyboard',
					tooltip: 'hide keyboard',
					onclick: () => {
						$editingBoxId = null;
						resolvePendingAction($nodes);
						(document.activeElement as HTMLElement | null)?.blur();
					}
				}
			]
		};
	}
	function updateButtonGroups() {
		buttonGroups = getButtonGroups();
	}
	$: targetId,
		$nodes,
		$pendingAction,
		$folded,
		$selectedBoxIds,
		starredPanelEnabled,
		updateButtonGroups();

	let buttonGroupsShow: { [key: string]: boolean } = {};
	for (let key of Object.keys(buttonGroups)) {
		buttonGroupsShow[key] = settings.data[key].value as boolean;
	}
	onDestroy(
		settings.subscribe(Object.keys(buttonGroups), (key: string) => {
			buttonGroupsShow[key] = settings.data[key].value as boolean;
			buttonGroupsShow = buttonGroupsShow;
		})
	);

	let showButtons: ComponentProps<Button>[];
	function updateButtonLists() {
		showButtons = [];
		for (let key of Object.keys(buttonGroups)) {
			if (buttonGroupsShow[key] && (key !== 'showNavigationButtons' || $isCoarse)) {
				showButtons = [...showButtons, ...buttonGroups[key]];
			}
		}
	}
	$: touchButtons = $isCoarse
		? ([
				...($touchSelecting
					? [
							{
								icon: 'check',
								tooltip: 'done selecting',
								onclick: finishTouchSelection
							}
					  ]
					: []),
				{
					icon: 'cross',
					tooltip: 'cut cells',
					disabled: !targetId || $frozen || Boolean(targetBox()?.value.isExtension),
					onclick: () => {
						if (!targetId) return;
						cutCellsToClipboard(targetId);
						if ($touchSelecting) finishTouchSelection();
					}
				},
				{
					icon: 'copy',
					tooltip: 'paste cells',
					disabled: !targetId || $frozen || !$cellClipboard.length,
					onclick: () => {
						if (!targetId) return;
						if ($touchSelecting) finishTouchSelection();
						pasteCells(targetId, $cellClipboard);
					}
				}
		  ] satisfies ComponentProps<Button>[])
		: [];

	$: buttonGroups, buttonGroupsShow, $isCoarse, updateButtonLists();
</script>

<!-- svelte-ignore a11y-no-static-element-interactions -->
<!-- this isn't an actual interaction, its just preventing blur -->
<div class="top" on:mousedown={preventBlur}>
	<ButtonBar buttons={[...showButtons, ...touchButtons]} />
</div>

<style>
	.top {
		padding: var(--padding);
		display: flex;
		flex-direction: row;
		box-sizing: border-box;
		height: var(--title-height);
		width: auto;
		position: relative;
	}
</style>
