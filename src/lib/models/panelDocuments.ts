import type { SpeechDropFile } from './speechDropFile';
import { mobileActivePanel } from './viewport';

type Destination = 'autoflowPanel' | 'transcriptPanel';
const requests = new EventTarget();

export function openPanelDocument(panel: Destination, file: SpeechDropFile) {
	mobileActivePanel.set(panel);
	requests.dispatchEvent(new CustomEvent(panel, { detail: file }));
}

export function onPanelDocument(panel: Destination, handle: (file: SpeechDropFile) => void) {
	const listener = (event: Event) => handle((event as CustomEvent<SpeechDropFile>).detail);
	requests.addEventListener(panel, listener);
	return () => requests.removeEventListener(panel, listener);
}
