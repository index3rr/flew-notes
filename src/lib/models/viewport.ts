import { readable } from 'svelte/store';

function mediaStore(query: string) {
	const media = matchMedia(query);
	return readable(media.matches, (set) => {
		const update = () => set(media.matches);
		media.addEventListener('change', update);
		update();
		return () => media.removeEventListener('change', update);
	});
}

export const isMobile = mediaStore('(max-width: 800px), (max-height: 500px) and (pointer: coarse)');
export const isCoarse = mediaStore('(pointer: coarse)');
