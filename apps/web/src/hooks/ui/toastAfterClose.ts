import { toast } from 'sonner';

/** Toast after modal/dialog exit animation (~200ms) to avoid visual overlap. */
export function toastAfterClose(
    message: string,
    type: 'success' | 'error' | 'info' = 'success',
    delayMs = 220,
) {
    window.setTimeout(() => {
        if (type === 'success') toast.success(message, { duration: 1500 });
        else if (type === 'error') toast.error(message, { duration: 2500 });
        else toast.info(message, { duration: 1500 });
    }, delayMs);
}
