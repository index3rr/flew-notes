import type { PanelId } from './panels';
import { readable, writable } from 'svelte/store';

function mediaStore(query: string) {
	if (typeof matchMedia === 'undefined') return readable(false);
	const media = matchMedia(query);
	return readable(media.matches, (set) => {
		const update = () => set(media.matches);
		media.addEventListener('change', update);
		update();
		return () => media.removeEventListener('change', update);
	});
}

export const isMobile = mediaStore('(max-width: 800px), (max-height: 500px) and (pointer: coarse)');
export const canHover = mediaStore('(hover: hover)');
export const isCoarse = mediaStore('(pointer: coarse)');

export const mobilePanelsOpen = writable(false);
export const mobileActivePanel = writable<PanelId | null>(null);

export const keyboardInset = readable(0, (set) => {
	const viewport = window.visualViewport;
	if (!viewport) return;
	const update = () =>
		set(
			viewport.scale === 1
				? Math.max(0, document.documentElement.clientHeight - viewport.height - viewport.offsetTop)
				: 0
		);
	update();
	viewport.addEventListener('resize', update);
	viewport.addEventListener('scroll', update);
	window.addEventListener('resize', update);
	return () => {
		viewport.removeEventListener('resize', update);
		viewport.removeEventListener('scroll', update);
		window.removeEventListener('resize', update);
	};
});
