import { get } from 'svelte/store';
import { focusId } from './focus';
import { folded } from './fold';
import { groupReplyParents } from './groupReply';
import {
	getAdjacentBox,
	getAdjacentAcrossFlows,
	getColumnName,
	type BoxId,
	type FlowId,
	type Nodes
} from './node';
import { nodes } from './store';

export function focusParent(id: BoxId, tree = get(nodes)) {
	let parent = tree[id]?.parent;
	while (parent) {
		const node = tree[parent];
		if (node?.value.tag !== 'box' || !node.value.empty) break;
		parent = node.parent as BoxId | FlowId;
	}
	if (parent) focusId.set(parent);
}

export function focusChild(
	id: BoxId | FlowId,
	index: number,
	direction: number,
	defaultToParent = false,
	tree = get(nodes)
) {
	const node = tree[id];
	if (!node) return;
	let nextIndex = index + direction;
	while (direction && tree[node.children[nextIndex]]?.value.empty) nextIndex += direction;
	if (nextIndex < 0 || (defaultToParent && nextIndex >= node.children.length)) {
		if (node.value.tag === 'box' && node.value.empty) focusParent(id as BoxId, tree);
		else focusId.set(id);
		return;
	}
	if (nextIndex < node.children.length) {
		const child = node.children[nextIndex];
		if (tree[child]) focusId.set(child);
		return;
	}
	const last = tree[node.children[node.children.length - 1]];
	if (last) focusId.set(last.children[0] ?? id);
}

export function focusSibling(id: BoxId, direction: number, defaultToParent = false) {
	const tree = get(nodes);
	const parent = tree[id]?.parent;
	if (!parent) return;
	const index = tree[parent]?.children.indexOf(id) ?? -1;
	if (index >= 0) focusChild(parent, index, direction, defaultToParent, tree);
}

function focusAdjacent(tree: Nodes, id: BoxId, direction: 'up' | 'down'): boolean {
	const column = getColumnName(tree, id);
	let cursor = id;
	for (;;) {
		let adjacent = getAdjacentBox(tree, cursor, direction);
		if (adjacent && getColumnName(tree, adjacent) !== column) adjacent = null;
		adjacent ??= getAdjacentAcrossFlows(tree, cursor, direction);
		if (!adjacent) return false;
		if (!tree[adjacent]?.value.empty) {
			focusId.set(adjacent);
			return true;
		}
		cursor = adjacent;
	}
}

export function navigateBox(id: BoxId, direction: 'up' | 'down' | 'left' | 'right') {
	const tree = get(nodes);
	const node = tree[id];
	if (!node) return;
	switch (direction) {
		case 'left':
			focusParent(id, tree);
			break;
		case 'right': {
			const group = get(groupReplyParents).get(id);
			if (group) {
				const child = tree[group]?.children[0];
				if (child) {
					folded.update((values) => {
						values.delete(group);
						return values;
					});
					focusId.set(child);
				}
			} else if (node.children.length) {
				focusChild(id, 0, 0, false, tree);
			} else if (node.value.empty) focusParent(id, tree);
			else focusId.set(id);
			break;
		}
		default:
			if (focusAdjacent(tree, id, direction)) return;
			if ((direction === 'up' && node.level === 1) || node.value.empty) focusParent(id, tree);
			else focusId.set(id);
	}
}
