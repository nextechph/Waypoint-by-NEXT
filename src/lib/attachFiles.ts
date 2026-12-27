import { useToastStore } from '../store/useToastStore';
import { useWorkStore } from '../store/useWorkStore';
import { uid } from '../utils';

export function attachFiles(cardId: string, files: FileList | null) {
  const { showToast } = useToastStore.getState();
  const boardId = useWorkStore.getState().boards.find(b =>
    b.columns.some(c => c.cards.some(card => card.id === cardId)) || b.inboxCards?.some(card => card.id === cardId)
  )?.id;
  for (const file of Array.from(files ?? [])) {
    if (file.size > 5 * 1024 * 1024) {
      showToast(`"${file.name}" exceeds the 5 MB limit`, 'error');
      continue;
    }
    const reader = new FileReader();
    const fail = () => showToast(`Could not attach "${file.name}". Try again.`, 'error');
    reader.onerror = reader.onabort = fail;
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result) return fail();
      const id = uid();
      try {
        useWorkStore.getState().addAttachment(cardId, {
          id, name: file.name, size: file.size, type: file.type || 'application/octet-stream',
          dataUrl: reader.result, addedAt: new Date().toISOString(),
        });
        if (!useWorkStore.getState().findCard(cardId, boardId)?.card.attachments?.some(a => a.id === id)) return fail();
        showToast(`Attached "${file.name}"`, 'success');
      } catch { fail(); }
    };
    try { reader.readAsDataURL(file); } catch { fail(); }
  }
}
