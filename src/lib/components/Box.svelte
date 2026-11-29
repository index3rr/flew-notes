<script lang="ts">
	import { isMobile } from '$lib/models/viewport';
	import {
		startBoxDrag,
		canDropBoxes,
		dropOnBox,
		selectionRoots,
		boxDropPosition
	} from '$lib/models/panelDrag';
	import { readEvidenceTransfer, copyBoxes } from '$lib/integrations/cardmirror/clipboard';
	import { validSerializedBoxes } from '$lib/models/node';
	import Text from './Text.svelte';
	import Icon from './Icon.svelte';
	import { getContext, onDestroy, onMount, tick } from 'svelte';
	import type { Writable } from 'svelte/store';
	import { activeMouse, nodes, pendingAction, editingBoxText } from '$lib/models/store';
	import {
		type BoxId,
		type FlowId,
		type Box,
		type Node,
		type Flow,
		getParentFlowId,
		checkIdBox,
		getAdjacentBox,
		getAdjacentAcrossFlows,
		getColumnName,
		getNode,
		newBoxId,
		serializeBoxSubtree,
		type CopiedBoxData
	} from '$lib/models/node';
	import { createKeyDownHandler, type KeyComboOptionsIndex } from '$lib/models/key';

	import { boxIn, boxOut, boxButtonIn, brIn, brOut } from '../models/transition';
	import { history } from '$lib/models/history';
	import { focusId } from '$lib/models/focus';
	import {
		addNewBox,
		addGroupReply,
		addGroupResponse,
		addNewExtension,
		deleteBox,
		newUpdateAction,
		toggleBoxFormat,
		buildPasteActions,
		newDeleteAction
	} from '$lib/models/nodeDecorateAction';
	import { doActionBundle } from '$lib/models/nodeAction';
	import { resolvePendingAction } from '$lib/models/nodePendingAction';
	import { settings } from '$lib/models/settings';
	import { folded } from '$lib/models/fold';
	import { groupReplyParents } from '$lib/models/groupReply';
	import {
		isSelectingWithPointer,
		releasePointerSelection,
		renderedBoxRange
	} from '$lib/models/dragSelection';
	import Tooltip from './Tooltip.svelte';
	import Fold from './Fold.svelte';
	import {
		selectionAnchorId,
		editingBoxId,
		selectedBoxIds,
		isShiftHeld,
		consumeAnchorCapture,
		clearSelection,
		groupReplyTargets
	} from '$lib/models/selection';

	export let id: BoxId | FlowId;
	export let parentIsEmpty = false;

	let consistentEnterBehaviour: boolean = settings.data['consistentEnterBehaviour']
		.value as boolean;
	let tabReturnsToParent: boolean = settings.data['tabReturnsToParent'].value as boolean;
	let shiftArrowThroughCells: boolean = settings.data['shiftArrowThroughCells'].value as boolean;
	let dottedLines: boolean = settings.data['dottedLines'].value as boolean;

	let node: Node<Box | Flow>;
	let box: Box | null;
	let extensionIconSize = 10;
	// TODO make updates more percise, don't update all boxes when one changes (do the same for focusId, basically ban stores from box)
	$: $nodes, updateNodeData();
	function updateNodeData() {
		// hold onto box and index value when it's deleted
		let newNode = $nodes[id];
		if (newNode != null) {
			node = newNode;
			if (node.value.tag == 'flow') {
				box = null;
			} else {
				box = node.value;

				requestAnimationFrame(() => updateTextHeight && updateTextHeight());
				// It's likely a good idea to wait until right before the next repaint to call autoheight
				// Also it creates more parity with dev
			}
		}
	}

	let lastValidIndex: number;
	function index() {
		let parentNode = $nodes[node.parent];
		if (parentNode == null) return lastValidIndex;
		let newIndex = (<BoxId[]>parentNode.children).indexOf(<BoxId>id);
		if (newIndex == -1) return lastValidIndex;
		lastValidIndex = newIndex;
		return lastValidIndex;
	}
	let isLastChild = false;
	$: {
		let parentNode = $nodes[node.parent];
		if (parentNode == null) {
			isLastChild = false;
		} else {
			isLastChild = index() === parentNode.children.length - 1;
		}
	}

	export let addSibling: (childIndex: number, direction: number) => boolean = () => false;
	export let deleteSelf: (childIndex: number) => void = () => undefined;
	export let focusSibling: (
		childIndex: number,
		direction: number,
		defaultToParent?: boolean
	) => void = () => undefined;
	export let focusSiblingStrict: (childIndex: number, direction: number) => boolean = () => false;
	export let focusParent: () => void = () => undefined;
	export let dispatchSelfFocus: (childId: BoxId | FlowId, isFocused: boolean) => void = () =>
		undefined;

	const boxElements = getContext<Writable<Map<BoxId, HTMLElement>>>('boxElements');
	const groupReplyCurves = getContext<Writable<Map<BoxId, string[]>>>('groupReplyCurves');
	const groupReplySpacing = getContext<Writable<Map<BoxId, number>>>('groupReplySpacing');
	$: curves = $groupReplyCurves.get(id as BoxId) ?? [];
	$: groupParent = $groupReplyParents.get(id as BoxId);
	$: groupSpace = $groupReplySpacing.get(id as BoxId) ?? 0;
	function registerBox(el: HTMLElement) {
		const boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		boxElements.update((elements) => elements.set(boxId, el));
		return {
			destroy: () =>
				boxElements.update((elements) => {
					elements.delete(boxId);
					return elements;
				})
		};
	}

	const getInvert: () => boolean = getContext('invert');
	let invert: boolean = getInvert();

	const getColumnCount: () => number = getContext('columnCount');
	let columnCount: number = getColumnCount();

	let textarea: any = undefined;
	let element: HTMLDivElement;

	let childFocus = false;
	let childFocusIds: Set<BoxId | FlowId> = new Set();
	function onChildFocus(childId: BoxId | FlowId, childIsFocused: boolean) {
		if (childIsFocused) {
			childFocusIds.add(childId);
		} else {
			childFocusIds.delete(childId);
		}
		childFocus = childFocusIds.size > 0;
	}

	$: boxIdForDrag = id as BoxId;
	let dropPosition: ReturnType<typeof boxDropPosition> | undefined;
	let mounted = false;
	let lastFocus = $focusId;
	// keeps the focused box a comfortable distance from the edges of the scroll container:
	// scrolls when the focused box has less than 50px of clearance from the edge,
	// and brings it to at least 200px from the edge
	function scrollIntoViewWithMargin() {
		// textarea here is a Text component instance, not a DOM element,
		// so query the real DOM textarea from the bound root element.
		// Scope to .content so we don't pick up descendant boxes' textareas
		// (descendants live in .children, not .content).
		if ($isMobile) {
			element?.querySelector(':scope > [data-box-id]')?.scrollIntoView({
				inline: 'nearest',
				block: 'nearest'
			});
			return;
		}
		const textareaEl = element?.querySelector<HTMLTextAreaElement>('.content textarea');
		if (textareaEl == null) return;
		// find the scrollable ancestor (the flow's content container)
		let container: HTMLElement | null = textareaEl.parentElement;
		while (container != null) {
			const style = getComputedStyle(container);
			if (style.overflowY === 'auto' || style.overflowY === 'scroll') break;
			container = container.parentElement;
		}
		if (container == null) return;
		const containerTop = container.getBoundingClientRect().top;
		const boxTop = textareaEl.getBoundingClientRect().top - containerTop;
		const boxBottom = textareaEl.getBoundingClientRect().bottom - containerTop;
		const triggerThreshold = 50; // trigger when the box has less than 50px of clearance
		const scrollPadding = 200; // scroll the box to at least 200px from the edge
		if (boxTop < triggerThreshold) {
			container.scrollTop += boxTop - scrollPadding;
		} else if (boxBottom > container.clientHeight - triggerThreshold) {
			container.scrollTop += boxBottom - (container.clientHeight - scrollPadding);
		}
	}
	function focusChange() {
		if ($focusId == id) {
			dispatchSelfFocus(id, true);
			if (node.level >= 1 && mounted) {
				// Only change focus if the element is mounted to avoid double call (one call made pre-mount) lag
				// focus the real DOM textarea with preventScroll so the browser's native scroll
				// doesn't fire, letting us control scrolling ourselves
				const textareaEl = element?.querySelector<HTMLTextAreaElement>('.content textarea');
				if (textareaEl) {
					textareaEl.focus({ preventScroll: true });
				}
				scrollIntoViewWithMargin();
				// fallback: correct the scroll after any native focus scroll happens
				requestAnimationFrame(() => scrollIntoViewWithMargin());
			}
		} else if (lastFocus == id) {
			dispatchSelfFocus(id, false);
		}
		lastFocus = $focusId;
	}
	onMount(() => {
		mounted = true;
		focusChange();
	});
	onDestroy(() => {
		dispatchSelfFocus(id, false);
	});
	$: $focusId, focusChange();
	$: $focusId, updateSelection();

	function updateSelection() {
		if (isSelectingWithPointer() || $focusId !== id) return;
		if ($focusId == null) {
			clearSelection();
			return;
		}
		const shift = isShiftHeld() || shiftClickPending;
		shiftClickPending = false;
		if (shift) {
			if ($selectionAnchorId == null) {
				const captured = consumeAnchorCapture();
				if (captured != null) $selectionAnchorId = captured;
			}
			const anchor = $selectionAnchorId;
			if (anchor != null) {
				const range = renderedBoxRange(anchor, $focusId as BoxId);
				if (range.length > 0) {
					$selectedBoxIds = new Set(range);
				}
			}
		} else {
			$selectedBoxIds = new Set();
			$selectionAnchorId = null;
		}
	}

	function handleBlur() {
		if ($focusId == id) {
			$focusId = null;
		}
	}
	function handleFocus() {
		if ($focusId != id) {
			$focusId = id;
		}
	}

	const keyComboOptionsIndex: KeyComboOptionsIndex = {
		'control shift': {
			x: {
				handle: () => {
					if (!box?.isExtension) formatSelf('crossed');
				}
			}
		},
		// Shift+8 is "*"; bind both because layouts report either key.
		'commandControl shift': {
			'8': {
				handle: () => {
					if (!box?.isExtension) formatSelf('starred');
				}
			},
			'*': {
				handle: () => {
					if (!box?.isExtension) formatSelf('starred');
				}
			}
		},
		commandControl: {
			Backspace: {
				handle: () => {
					blurSelf();
					deleteSelf(index());
					history.setPrevAfterFocus($focusId);
				}
			},
			b: {
				handle: () => {
					if (!box?.isExtension) formatSelf('bold');
				}
			},
			c: {
				handle: () => copySelfToClipboard(),
				require: noTextSelected
			},
			e: {
				handle: () => {
					if (!box?.isExtension && addExtentionChild()) focusGrandchildStrict(0, 0);
				}
			},
			x: {
				handle: () => {
					if (cutSelection()) return;
					const boxId = checkIdBox($nodes, id);
					if (boxId == null) return;
					if (copySelfToClipboard(boxId)) {
						blurSelf();
						deleteBox(boxId);
					}
				},
				require: noTextSelected
			}
		},
		'alt shift': {
			Enter: {
				handle: () => {
					// creates a new argument as a child of the current argument's parent's adjacent sibling
					// or in other words, create a new argument at the same level as a response to the next argument
					let node = $nodes[id];
					if (node == null) return;
					let parentId = checkIdBox($nodes, node.parent);
					if (parentId == null) return;

					// let parent = $nodes[parentId];
					// if (parent == null) return;
					// if (parent.parent == 'root') return;
					// let grandparent = $nodes[parent.parent];
					// if (grandparent == null) return;
					// let parentIndex = grandparent.children.findIndex((x) => x === parentId);
					// if (parentIndex == null) return;
					// let parentSiblingId = grandparent.children[parentIndex + 1];
					let parentSiblingId = getAdjacentBox($nodes, parentId, 'down');
					if (parentSiblingId == null) return;
					let parentSibling = $nodes[parentSiblingId];
					if (parentSibling == null) return;
					blurSelf();
					addNewBox(parentSiblingId, 0);
					let newChildId = parentSibling.children[0];
					$focusId = newChildId;
					history.setPrevAfterFocus($focusId);
				}
			}
		},
		alt: {
			Enter: {
				handle: () => {
					if (box?.isExtension) return;
					if (consistentEnterBehaviour) {
						if (addSibling(index(), 0)) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					} else {
						blurSelf();
						if (focusSiblingStrict(index(), -1)) return;
						if (addSibling(index(), 0)) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					}
				}
			}
		},
		shift: {
			Enter: {
				handle: () => {
					const targets = groupReplyTargets($nodes, $selectedBoxIds);
					if (
						groupParent &&
						(!targets || targets.every((target) => $groupReplyParents.get(target) === groupParent))
					) {
						focusGroupReply(addGroupResponse(id as BoxId), groupParent);
						return;
					}
					if (targets) {
						const reply = addGroupReply(targets);
						focusGroupReply(reply, targets[0]);
						return;
					}
					blurSelf();
					let childIndex = 0; // Add response to position 1 if an extension is in pos 0
					if (node.children[0] && $nodes[node.children[0]]?.value.isExtension) childIndex = 1;
					if (addChild(childIndex, 0)) {
						focusChild(childIndex, 0);
						history.setPrevAfterFocus($focusId);
					}
				}
			},
			Tab: {
				handle: () => {
					blurSelf();
					focusSibling(index(), -1);
				}
			}
		},
		none: {
			Enter: {
				handle: () => {
					if (consistentEnterBehaviour) {
						if (addSibling(index(), 1)) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					} else {
						blurSelf();
						if (focusSiblingStrict(index(), 1)) return;
						if (addSibling(index(), 1)) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					}
				}
			},
			Backspace: {
				handle: () => {
					blurSelf();
					deleteSelf(index());
					history.setPrevAfterFocus($focusId);
				},
				// only delete if content is empty or is an extension and there are no children
				require: () =>
					((content?.length ?? 1) == 0 || (box?.isExtension ?? false)) && node.children.length == 0
			},
			ArrowUp: {
				handle: () => {
					blurSelf();
					if (!focusAdjacent('up')) {
						if (node.level == 1) {
							focusParent();
						} else {
							focusSelf();
						}
					}
				}
			},
			ArrowDown: {
				handle: () => {
					blurSelf();
					focusAdjacent('down') || focusSelf();
				}
			},
			Tab: {
				handle: () => {
					blurSelf();
					focusSibling(index(), 1, tabReturnsToParent);
				}
			},
			ArrowLeft: {
				handle: () => {
					blurSelf;
					focusParent();
				}
			},
			ArrowRight: {
				handle: () => {
					if (groupParent) {
						const child = $nodes[groupParent]?.children[0];
						if (child) {
							$folded.delete(groupParent);
							$folded = $folded;
							$focusId = child;
						}
						return;
					}
					blurSelf();
					if (node.children.length > 0) {
						focusChild(0, 0);
					} else {
						focusSelf();
					}
				}
			}
		},
		control: {
			l: {
				handle: () => {
					if (!isFolded && node.children.length == 0) {
						return;
					}
					toggleFold();
				}
			}
		}
	};
	let handleKeydown = createKeyDownHandler(keyComboOptionsIndex, shiftArrowThroughCells);

	function focusGroupReply(reply: BoxId | null | undefined, parent: BoxId) {
		if (!reply || !$nodes[reply]) return;
		consumeAnchorCapture();
		clearSelection();
		$folded.delete(parent);
		$folded = $folded;
		$focusId = reply;
		history.setPrevAfterFocus(reply);
	}

	function formatSelf(format: Parameters<typeof toggleBoxFormat>[1]) {
		const boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		toggleBoxFormat(boxId, format);
		updateNodeData();
	}

	function addChild(childIndex: number, direction: number): boolean {
		let newChildIndex = childIndex + direction;
		// if not at end of column
		if (node.level < columnCount) {
			addNewBox(id, newChildIndex);
			// node = node;
			return true;
		} else {
			// stay focused
			focusSelf();
			return false;
		}
	}

	function addExtentionChild(): boolean {
		// Dont add extension if there already is one
		if (node.children.length >= 1 && $nodes[node.children[0]]?.value.isExtension) {
			return false;
		}
		// if not at end of column
		if (node.level < columnCount - 1) {
			addNewExtension(id);
			return true;
		} else {
			// stay focused
			focusSelf();
			return false;
		}
	}

	async function deleteChild(childIndex: number) {
		// if target isn't only child of first level
		if (node.children.length > 1 || node.level >= 1) {
			// delete self if empty
			if (box?.empty && node.children.length == 1) {
				deleteSelf(index());
				return;
			}

			let deleteId = node.children[childIndex];

			// unfocus target
			if ($focusId == deleteId) {
				$focusId = null;
			}
			await tick();

			const childIsExtension = $nodes[deleteId] ? $nodes[deleteId].value.isExtension : false;

			deleteBox(deleteId);
			// node = node;

			// Focus on parent when deleting an extension
			if (childIsExtension) {
				focusSelf();
				// focus on previous child of deleted
			} else if (node.children[childIndex - 1]) {
				focusChildSkipEmpty(childIndex - 1, 0);
				// focus on parent when empty
			} else if (node.children.length == 0) {
				// never focus an invisible empty placeholder box: focus the first real box of the flow instead
				if (box?.empty || box == null) {
					focusFirstBoxInFlow();
				} else {
					focusSelf();
				}
				// focus on first child if deleted first child
			} else if (childIndex == 0) {
				focusChildSkipEmpty(0, 0);
			}
			return true;
		} else {
			focusChildSkipEmpty(0, 0);
			return false;
		}
	}
	// same as focusChild but never lands on an empty placeholder box
	// (empty boxes are invisible and focusing them looks like focus went away)
	function focusChildSkipEmpty(childIndex: number, direction: number) {
		let newChildIndex = childIndex + direction;
		if (newChildIndex < 0 || newChildIndex >= node.children.length) {
			focusFirstBoxInFlow();
			return;
		}
		let child = $nodes[node.children[newChildIndex]];
		if (child == null) {
			focusFirstBoxInFlow();
			return;
		}
		if (child.value.tag == 'box' && child.value.empty) {
			// descend through empty boxes to the first real one
			let targetId: BoxId | FlowId = node.children[newChildIndex];
			let targetNode = $nodes[targetId];
			while (targetNode != null && targetNode.value.tag == 'box' && targetNode.value.empty) {
				if (targetNode.children.length > 0) {
					targetId = targetNode.children[0];
					targetNode = $nodes[targetId];
				} else {
					break;
				}
			}
			$focusId = targetId;
		} else {
			$focusId = node.children[newChildIndex];
		}
	}
	function focusChild(childIndex: number, direction: number, defaultToSelf?: boolean) {
		let newChildIndex = childIndex + direction;
		// focus on parent when childIndex is before children
		if (newChildIndex < 0) {
			focusSelf();
			return;
		}
		// if childIndex is beyond children
		if (newChildIndex >= node.children.length) {
			// If we rather focus self rather than a grandchild
			if (defaultToSelf) {
				focusSelf();
				return;
			}
			// if has grandchild
			let lastChild = $nodes[node.children[node.children.length - 1]];
			if (lastChild == null) return;
			if (lastChild.children.length > 0) {
				// focus on first grandchild that isn't empty
				let grandChildId = lastChild.children[0];
				$focusId = grandChildId;
			} else {
				// stay focused
				$focusId = id;
			}
		} else {
			// if is empty, skip
			let child = $nodes[node.children[newChildIndex]];
			if (child == null) return;
			if (child.value.empty && direction != 0) {
				focusChild(newChildIndex, direction, defaultToSelf);
			} else {
				// focus on child
				$focusId = node.children[newChildIndex];
			}
		}
		// node = node;
	}
	// only focus direct child
	function focusChildStrict(childIndex: number, direction: number): boolean {
		let newChildIndex = childIndex + direction;
		if (newChildIndex < 0 || newChildIndex >= node.children.length) {
			return false;
		}
		// if is empty, skip
		let child = $nodes[node.children[newChildIndex]];
		if (child == null) return false;
		if (child.value.empty && direction != 0) {
			return focusChildStrict(newChildIndex, direction);
		} else {
			// focus on child
			$focusId = node.children[newChildIndex];
			// node = node;
			return true;
		}
	}

	function focusGrandchildStrict(childIndex: number, grandchildIndex: number): boolean {
		if (childIndex < 0 || childIndex >= node.children.length) {
			return false;
		}
		// if is empty, skip
		let child = $nodes[node.children[childIndex]];
		if (!child) return false;

		if (grandchildIndex < 0 || grandchildIndex >= child.children.length) {
			return false;
		}

		$focusId = child.children[grandchildIndex];
		return true;
	}

	function focusAdjacent(direction: 'up' | 'down'): boolean {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return false;
		const currentColName = getColumnName($nodes, boxId);
		for (;;) {
			let adjacentBox = getAdjacentBox($nodes, boxId, direction);
			if (adjacentBox != null) {
				const adjColName = getColumnName($nodes, adjacentBox);
				if (adjColName !== currentColName) {
					adjacentBox = null;
				}
			}
			if (adjacentBox == null) {
				adjacentBox = getAdjacentAcrossFlows($nodes, boxId, direction);
				if (adjacentBox == null) return false;
			}
			if (getNode($nodes, adjacentBox).unwrap().value.empty) {
				boxId = adjacentBox;
				continue;
			} else {
				$focusId = adjacentBox;
				return true;
			}
		}
	}
	function focusSelf() {
		if (box?.empty) {
			focusParent();
		} else {
			$focusId = id;
		}
	}
	// focuses the first real (non-empty) box in the flow, used when deleting
	// a box created by the plus button on a column header so focus doesn't get lost
	function focusFirstBoxInFlow() {
		// walk up through empty ancestors to the flow root
		let currentId: BoxId | FlowId = id;
		let currentNode = $nodes[currentId];
		while (currentNode != null && currentNode.value.tag == 'box') {
			currentId = currentNode.parent as BoxId | FlowId;
			currentNode = $nodes[currentId];
		}
		const flowNode = $nodes[currentId];
		if (flowNode == null || flowNode.children.length == 0) return;
		// descend through empty boxes to the first real box
		let targetId: BoxId | FlowId = flowNode.children[0];
		let targetNode = $nodes[targetId];
		while (targetNode != null && targetNode.value.tag == 'box' && targetNode.value.empty) {
			if (targetNode.children.length > 0) {
				targetId = targetNode.children[0];
				targetNode = $nodes[targetId];
			} else {
				break;
			}
		}
		$focusId = targetId;
	}
	function blurSelf() {
		if ($focusId == id) {
			$focusId = null;
		}
	}
	let palette: string;
	let outsidePalette: string;
	$: {
		let isEvenLevel = node.level % 2 == 0;
		let invertColor = isEvenLevel !== invert;

		palette = invertColor ? 'accent-secondary' : 'accent';
		outsidePalette = invertColor ? 'accent' : 'accent-secondary';
	}
	function preventBlur(e: Event) {
		e.preventDefault();
	}

	$: box, syncNodesToContent();
	let content: string;
	function syncNodesToContent() {
		if (box == null) return;
		if (content != box.content) {
			content = box.content;
		}
	}

	function handlePaste(e: ClipboardEvent) {
		const text = e.clipboardData?.getData('text/plain');
		let data: CopiedBoxData | undefined;
		if (text) {
			try {
				const candidate = JSON.parse(text);
				if (
					candidate?.tag === 'flew-notes-boxes' &&
					candidate.version === 1 &&
					validSerializedBoxes(candidate.boxes)
				)
					data = candidate;
			} catch {
				/* A CardMirror or ordinary text paste need not contain JSON. */
			}
		}
		if (!data && e.clipboardData && !content?.trim()) {
			const rich = readEvidenceTransfer(e.clipboardData);
			if (validSerializedBoxes(rich)) data = { tag: 'flew-notes-boxes', version: 1, boxes: rich };
		}
		if (!data) return;

		const el = document.activeElement;
		if (el && el.tagName === 'TEXTAREA') {
			if ((el as HTMLTextAreaElement).selectionStart !== (el as HTMLTextAreaElement).selectionEnd) {
				return;
			}
		}

		e.preventDefault();

		const boxId = checkIdBox($nodes, id);
		if (boxId == null) return;

		resolvePendingAction($nodes);

		const flowId = getParentFlowId($nodes, boxId).unwrap();

		if ((content?.length ?? 0) === 0 && !box?.isExtension) {
			const deleteActions = newDeleteAction($nodes, boxId);
			const { actions: addActions, firstId } = buildPasteActions(
				node.parent as BoxId | FlowId,
				flowId,
				data.boxes,
				index()
			);
			doActionBundle([...deleteActions, ...addActions], flowId);
			if (firstId) {
				$focusId = firstId;
				history.setPrevAfterFocus($focusId);
			}
		} else {
			let startIndex = 0;
			if (node.children[0] && $nodes[node.children[0]]?.value.isExtension) {
				startIndex = 1;
			}

			const { actions, firstId } = buildPasteActions(boxId, flowId, data.boxes, startIndex);
			doActionBundle(actions, flowId);

			if (firstId) {
				$focusId = firstId;
				history.setPrevAfterFocus($focusId);
			}
		}
	}

	let editAlreadyPending = false;
	function editPreview(event: Event) {
		if (event.target instanceof HTMLTextAreaElement)
			editingBoxText.set({ id: boxIdForDrag, content: event.target.value });
	}
	function handleBeforeInput() {
		if (editAlreadyPending) return;
		editAlreadyPending = true;
		$pendingAction = {
			beforeFocusId: id,
			afterFocusId: id,
			ownerId: getParentFlowId($nodes, id).unwrap(),
			action: function () {
				if (box == null) return { tag: 'identity' };
				const boxId = checkIdBox($nodes, id);
				if (boxId == null) return { tag: 'identity' };
				editAlreadyPending = false;
				return newUpdateAction(boxId, { ...box, content });
			}
		};
	}

	function getIsFolded(folded: Map<BoxId, boolean>): boolean {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return false;
		return folded.get(boxId) ?? false;
	}

	$: isFolded = getIsFolded($folded);

	function noTextSelected() {
		const el = document.activeElement;
		if (el && el.tagName === 'TEXTAREA') {
			return (
				(el as HTMLTextAreaElement).selectionStart === (el as HTMLTextAreaElement).selectionEnd
			);
		}
		return true;
	}

	function copySelfToClipboard(boxId?: BoxId) {
		const selected = $selectedBoxIds;
		if (selected.size > 0) {
			const root = selectionRoots($nodes, selected);
			if (root.length === 0) return false;
			const data: CopiedBoxData = {
				tag: 'flew-notes-boxes',
				version: 1,
				boxes: root.map((bid) => serializeBoxSubtree($nodes, bid))
			};
			void copyBoxes(data.boxes, JSON.stringify(data));
			return true;
		}
		const id2 = boxId ?? checkIdBox($nodes, id);
		if (id2 == null) return false;
		const data: CopiedBoxData = {
			tag: 'flew-notes-boxes',
			version: 1,
			boxes: [serializeBoxSubtree($nodes, id2)]
		};
		void copyBoxes(data.boxes, JSON.stringify(data));
		return true;
	}

	function cutSelection(): boolean {
		const selected = $selectedBoxIds;
		if (selected.size <= 1) return false;

		const root = selectionRoots($nodes, selected);
		if (root.length === 0) return false;

		const data: CopiedBoxData = {
			tag: 'flew-notes-boxes',
			version: 1,
			boxes: root.map((bid) => serializeBoxSubtree($nodes, bid))
		};
		void copyBoxes(data.boxes, JSON.stringify(data));

		const flowId = getParentFlowId($nodes, root[0]).unwrap();
		const actions = [];
		for (const bid of root) {
			actions.push(...newDeleteAction($nodes, bid));
		}
		doActionBundle(actions, flowId);
		$focusId = null;
		return true;
	}

	function toggleFold() {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		let foldState = $folded.get(boxId) ?? false;
		$folded.set(boxId, !foldState);
		$folded = $folded;
	}

	function unfold() {
		let boxId = checkIdBox($nodes, id);
		if (boxId == null) return;
		$folded.delete(boxId);
		$folded = $folded;
	}

	let updateTextHeight: (() => void) | undefined = undefined;
	let shiftClickPending = false;
	let isSelected = false;
	$: isSelected = $selectedBoxIds.has(boxIdForDrag);
</script>

<div
	class={`box top palette-${palette}`}
	class:childless={node.children.length == 0}
	class:groupAnchor={groupParent === id}
	style={`--group-space: ${groupSpace}px`}
	class:empty={box?.empty}
	class:focus={$focusId == id}
	class:selected={isSelected}
	class:childFocus
	class:activeMouse={$activeMouse}
	class:highlight={childFocus || $focusId == id}
	bind:this={element}
	in:boxIn={{ skip: box == null }}
	out:boxOut={{ skip: box == null }}
>
	{#if box?.empty}
		<div class="content" />
	{:else}
		<div
			class="content"
			data-box-id={box ? id : undefined}
			data-drop-position={dropPosition}
			draggable={box != null && $selectedBoxIds.has(boxIdForDrag)}
			on:dragstart={(event) => {
				if (event.target instanceof HTMLTextAreaElement && !$selectedBoxIds.has(boxIdForDrag)) {
					event.stopPropagation();
					return;
				}
				startBoxDrag(event, boxIdForDrag);
			}}
			on:dragover={(event) => {
				if (canDropBoxes(event)) {
					dropPosition = boxDropPosition(event);
					event.preventDefault();
					event.stopPropagation();
				}
			}}
			on:dragleave={(event) => {
				dropPosition = undefined;
			}}
			on:drop={(event) => {
				dropPosition = undefined;
				try {
					dropOnBox(event, boxIdForDrag);
				} catch {
					/* Ignore invalid external drags. */
				}
			}}
			class:root={box == null}
			style={`--this-background: none`}
			class:left={node.children.length > 0}
			class:right={index() == 0 && node.level > 1 && !parentIsEmpty}
			role="presentation"
			on:mousedown={(e) => {
				if (e.shiftKey) shiftClickPending = true;
			}}
		>
			<div class="barcontainer">
				<!-- svelte-ignore a11y-click-events-have-key-events -->
				<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
				<!-- we can ignore accesibility because you can use keyboard inside the cell for same function -->
				<div
					class="line above"
					class:left={node.children.length > 0}
					class:right={index() == 0 && node.level > 1 && !parentIsEmpty}
					class:dotted={dottedLines && index() > 0}
					in:brIn
					out:brOut
					on:click={() => {
						if (box?.isExtension) {
							// ignore if this is an extension box
							return;
						}
						let couldAdd = addSibling(index(), 0);
						if (couldAdd) {
							focusSibling(index(), 0);
							history.setPrevAfterFocus($focusId);
						}
					}}
					on:mousedown={preventBlur}
					role="separator"
				/>

				<div class="text" use:registerBox class:crossed={box?.crossed} class:bold={box?.bold}>
					{#if box?.cardMirror?.kind === 'tag' || box?.starred}<div class="cell-markers">
							{#if box.cardMirror?.kind === 'tag'}<span
									aria-label="CardMirror card"
									title="attached card">card</span
								>{/if}
							{#if box.starred}<span aria-label="Starred argument">starred</span>{/if}
						</div>{/if}
					{#if box != null}
						<Text
							on:keydown={(event) => {
								if (
									settings.data.clickToSelectBoxes.value &&
									isSelected &&
									event.key === 'Enter' &&
									!event.shiftKey
								) {
									event.preventDefault();
									$editingBoxId = boxIdForDrag;
									clearSelection();
									return;
								}
								if (
									['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Escape'].includes(
										event.key
									)
								)
									releasePointerSelection();
								handleKeydown(event);
							}}
							on:paste={handlePaste}
							on:blur={handleBlur}
							on:focus={handleFocus}
							bind:value={content}
							bold={box.bold ? true : false}
							multiline={box.cardMirror != null}
							bind:this={textarea}
							on:beforeinput={handleBeforeInput}
							on:input={editPreview}
							bind:autoHeight={updateTextHeight}
							bind:textHeight={extensionIconSize}
							placeholder={box.placeholder ?? (node.level == 1 && index() == 0 ? 'type here' : '')}
							readonly={(box?.isExtension ?? false) ||
								(Boolean(settings.data.clickToSelectBoxes.value) &&
									isSelected &&
									$editingBoxId !== boxIdForDrag)}
							draggable={($selectedBoxIds.size > 1 ||
								Boolean(settings.data.clickToSelectBoxes.value)) &&
								$selectedBoxIds.has(boxIdForDrag)}
						/>
					{/if}
				</div>
				{#if box?.isExtension}
					<div class="extensionIcon">
						<Icon name="arrowRightThroughCircle" size={extensionIconSize + 'px'} />
					</div>
				{/if}
				<!-- svelte-ignore a11y-click-events-have-key-events -->
				<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
				<!-- we can ignore accesibility because you can use keyboard inside the cell for same function -->
				<div
					class="line below"
					class:dotted={dottedLines && !isLastChild}
					in:brIn
					out:brOut
					on:click={() => {
						let couldAdd = addSibling(index(), 1);
						if (couldAdd) {
							focusSibling(index(), 1);
							history.setPrevAfterFocus($focusId);
						}
					}}
					on:mousedown={preventBlur}
					role="separator"
				>
					{#if curves.length}
						<svg class="groupReplies" aria-hidden="true">
							{#each curves as d}<path {d} />{/each}
						</svg>
					{/if}
				</div>
			</div>
			{#if !isFolded && !groupParent && node.children.length == 0 && node.level < columnCount}
				<button
					class={`add palette-${outsidePalette}`}
					on:click={() => {
						addChild(0, 0);
						focusChild(0, 0);
					}}
					on:mousedown={preventBlur}
					in:boxButtonIn
				>
					<Icon name="add" />
				</button>
			{/if}
			{#if isFolded}
				<button
					class={`unfoldButton foldParent palette-${outsidePalette}`}
					on:click={unfold}
					on:mousedown={preventBlur}
				>
					<Fold />
				</button>
			{/if}
		</div>
	{/if}

	<ul class="children" class:isFolded>
		{#each node.children as childId, _ (childId)}
			<svelte:self
				id={childId}
				addSibling={addChild}
				deleteSelf={deleteChild}
				focusSibling={focusChild}
				focusSiblingStrict={focusChildStrict}
				focusParent={focusSelf}
				dispatchSelfFocus={onChildFocus}
				parentIsEmpty={box?.empty ?? false}
				on:saveFocus
			/>
		{/each}
	</ul>
</div>

<style>
	.top {
		display: grid;
		grid-template-areas: 'a b';
		grid-template-rows: min-content;
		width: max-content;
		height: auto;
		overflow: visible;
		align-items: start;
	}

	.content {
		width: var(--flow-column-width);
		height: min-content;
		flex-direction: row;
		display: flex;
		grid-area: a;
		background: var(--this-background);
		transition: background var(--transition-speed);
		position: relative;
		border-radius: var(--border-radius-small);
		color: var(--this-text);
	}

	.content[data-drop-position='inside'] {
		background: var(--this-background-active);
	}
	.content[data-drop-position='before']::after,
	.content[data-drop-position='after']::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: var(--line-width);
		background: var(--this-color);
		border-radius: var(--border-radius-small);
		z-index: 3;
		pointer-events: none;
	}
	.content[data-drop-position='before']::after {
		top: 0;
	}
	.content[data-drop-position='after']::after {
		bottom: 0;
	}
	.empty > .content {
		pointer-events: none;
		height: 10px;
		opacity: 0;
	}
	.text {
		padding: var(--padding);
		position: relative;
		z-index: 2;
	}
	.cell-markers {
		display: flex;
		gap: var(--padding-small);
		margin-bottom: var(--padding-small);
		font-size: 0.7em;
		color: var(--this-text-weak);
	}
	.cell-markers span {
		border-radius: var(--border-radius-small);
		background: var(--this-background-indent);
		padding: 0 var(--padding-small);
	}

	.text.crossed {
		text-decoration: line-through;
		color: var(--this-text-weak);
	}
	.text.bold {
		font-weight: var(--font-weight-bold);
	}

	.extensionIcon {
		transform: translateY(calc(-100% - var(--padding)));
		position: absolute;
		width: 100%;
		z-index: 1;
	}

	.childFocus > .content,
	.selected > .content,
	.activeMouse .content:hover {
		background: var(--this-background-indent);
	}
	:is(.focus, .activeMouse.focus) > .content {
		background: var(--this-background-active);
	}
	.content.left {
		border-radius: var(--border-radius-small) 0 var(--border-radius-small)
			var(--border-radius-small);
	}
	.content.right {
		border-radius: 0 var(--border-radius-small) var(--border-radius-small)
			var(--border-radius-small);
	}
	.content.left.right {
		border-radius: 0 0 var(--border-radius-small) var(--border-radius-small);
	}
	.selected > .content {
		background: var(--this-background-active);
		border-radius: var(--selection-tl, var(--border-radius-small))
			var(--selection-tr, var(--border-radius-small))
			var(--selection-br, var(--border-radius-small))
			var(--selection-bl, var(--border-radius-small));
	}

	.childless .content {
		width: max-content;
	}
	.root.content {
		display: none;
	}
	.line {
		z-index: 1;
	}
	.line {
		content: '';
		display: block;
		color: var(--this-background-indent);
		background-color: currentColor;
		height: var(--line-width);
		margin-left: var(--padding);
		width: calc(var(--flow-column-width) - var(--padding) * 2);
		border-radius: var(--border-radius-small);
		margin-top: calc(-0.5 * var(--line-width));
		position: absolute;
		transition: width var(--transition-speed), margin var(--transition-speed),
			color var(--transition-speed);
	}
	svg.groupReplies {
		position: absolute;
		left: 0;
		top: 50%;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	.groupReplies path {
		fill: none;
		stroke: currentColor;
		stroke-width: var(--line-width);
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.line.below {
		margin-top: calc(-0.5 * var(--line-width));
	}
	.line.dotted {
		background: none;
		height: var(--line-width);
		border-radius: var(--border-radius-small);
		background-image: repeating-linear-gradient(
			to right,
			var(--this-background-indent) 0,
			var(--this-background-indent) 1.5px,
			transparent 1.5px,
			transparent 5px
		);
		background-repeat: repeat-x;
	}
	.line.left {
		width: calc(var(--flow-column-width) - var(--padding));
		border-radius: 3px 0 0 3px;
	}
	.line.right {
		width: calc(var(--flow-column-width) - var(--padding));
		margin-left: 0;
		border-radius: 0 3px 3px 0;
	}
	.line.left.right,
	.activeMouse .line:hover {
		width: calc(var(--flow-column-width));
		border-radius: 0;
		margin-left: 0;
	}
	.childFocus > .content > .barcontainer > .line,
	:is(.focus, .focus.activeMouse) > .content > .barcontainer > .line,
	.activeMouse .content:hover > .barcontainer > .line {
		z-index: 3;
		color: var(--this-color-fade);
		background-color: currentColor;
	}

	.barcontainer {
		width: var(--flow-column-width);
	}
	.children {
		grid-area: b;
		width: max-content;
		padding: 0;
		margin: 0;
	}
	.groupAnchor {
		position: relative;
	}
	.groupAnchor > .children {
		grid-area: auto;
		position: absolute;
		left: var(--flow-column-width);
		top: 0;
	}
	.box {
		margin-bottom: var(--group-space);
	}
	.children.isFolded {
		height: 0;
		overflow: hidden;
	}
	.add,
	.unfoldButton {
		opacity: 0;
		transition: background var(--transition-speed);
		border: none;
		display: block;
		position: absolute;
		transform: translateX(var(--flow-column-width));
		border-radius: var(--border-radius);
		padding: var(--padding);
		margin: var(--padding-small) var(--padding) 0 var(--padding);
		width: calc(var(--flow-column-width) - var(--padding) * 2);
		background-color: var(--this-background);
		box-sizing: border-box;
		height: calc(1em + var(--padding) * 2);
		color: var(--this-text);
	}

	.unfoldButton {
		opacity: 1;
		width: calc(var(--button-size) + var(--padding) * 2);
		height: calc(100% - var(--padding));
		margin: 0;
		margin-top: var(--padding-small);
		padding: 0 var(--padding);
		border-radius: 0 var(--border-radius) var(--border-radius) 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
	}
	.focus > .content > .add,
	.focus > .content > .unfoldButton,
	.activeMouse .add:hover,
	.activeMouse .unfoldButton:hover {
		opacity: 1;
	}

	.activeMouse .add:hover,
	.activeMouse .unfoldButton:hover {
		background-color: var(--this-background-indent);
	}
	.add:active,
	.activeMouse .add:active,
	.unfoldButton:active,
	.activeMouse .unfoldButton:active {
		background-color: var(--this-background-active);
	}
</style>
