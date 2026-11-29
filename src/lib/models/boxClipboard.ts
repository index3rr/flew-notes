import { get, writable } from 'svelte/store';
import { nodes, frozen } from './store';
import { focusId } from './focus';
import { history } from './history';
import { doActionBundle } from './nodeAction';
import { buildPasteActions, newDeleteAction } from './nodeDecorateAction';
import { resolvePendingAction } from './nodePendingAction';
import { selectionRoots } from './panelDrag';
import { clearSelection, selectedBoxIds } from './selection';
import { serializeBoxSubtree, type BoxId, type SerializedBox } from './node';

const cutCells = writable<SerializedBox[]>([]);
export const cellClipboard = { subscribe: cutCells.subscribe };

export function cutCellsToClipboard(target: BoxId) {
	if (get(frozen)) return;
	resolvePendingAction(get(nodes));
	const tree = get(nodes);
	const selected = get(selectedBoxIds);
	const roots = selectionRoots(tree, selected.has(target) ? selected : [target]).filter(
		(id) => !tree[id]?.value.isExtension
	);
	if (!roots.length) return;
	const boxes = roots.map((id) => serializeBoxSubtree(tree, id));
	doActionBundle(
		roots.flatMap((id) => newDeleteAction(tree, id)),
		tree[target]!.value.flowId
	);
	cutCells.set(boxes);
	clearSelection();
}

export function pasteCells(target: BoxId, boxes: SerializedBox[]) {
	if (get(frozen)) return false;
	resolvePendingAction(get(nodes));
	const tree = get(nodes);
	const node = tree[target];
	if (!node || !boxes.length) return false;
	const flowId = node.value.flowId;
	const replace = !node.value.content && !node.value.isExtension;
	const parent = replace ? node.parent : target;
	const depth = (box: SerializedBox): number => 1 + Math.max(0, ...box.children.map(depth));
	if (
		node.level - Number(replace) + Math.max(...boxes.map(depth)) >
		tree[flowId]!.value.columns.length
	)
		return false;
	const index = replace
		? tree[parent]!.children.indexOf(target)
		: tree[node.children[0]]?.value.isExtension
		? 1
		: 0;
	const { actions, firstId } = buildPasteActions(parent, flowId, boxes, index);
	if (!firstId) return false;
	doActionBundle(replace ? [...newDeleteAction(tree, target), ...actions] : actions, flowId);
	focusId.set(firstId);
	history.setPrevAfterFocus(firstId);
	return true;
}
