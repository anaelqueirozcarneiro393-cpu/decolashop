/**
 * Utilitário universal para cópia para a área de transferência compatível com:
 * - Desktop (Chrome, Safari, Firefox, Edge)
 * - Mobile (iOS Safari, Android Chrome)
 * - WebViews integradas (WhatsApp, Instagram, etc.)
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // 1. Tenta API moderna do Clipboard se disponível e em contexto seguro
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn('[Clipboard] navigator.clipboard falhou, tentando fallback:', err);
    }
  }

  // 2. Fallback robusto usando textarea temporário + execCommand('copy')
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      // Garante que o elemento fique invisível mas selecionável
      textarea.style.position = 'fixed';
      textarea.style.left = '-999999px';
      textarea.style.top = '-999999px';
      textarea.setAttribute('readonly', '');
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);

      // No iOS Safari, é necessário usar selectionRange
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);

      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (successful) return true;
    } catch (err) {
      console.error('[Clipboard] Fallback execCommand falhou:', err);
    }
  }

  return false;
}
